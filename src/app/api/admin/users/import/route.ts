import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { readSheet } from "read-excel-file/node";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { getArgentinaCurrentYear } from "@/lib/annual-automation";
import { getCurrentUser, isAdminRole, isValidUuid } from "@/lib/auth-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { MAX_IMPORT_ROWS, validateAndQuarantineXlsx } from "@/lib/security/excel-upload";
import { sendDirectOnboardingEmail } from "@/lib/mail";

export const runtime = "nodejs";

const BCRYPT_ROUNDS = 12;
const SETUP_TOKEN_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_BALANCE_DAYS = 365;

const rowSchema = z.object({
    email: z.string().trim().toLowerCase().email("Email inválido.").max(254),
    nombre: z.string().trim().min(1, "Nombre obligatorio.").max(80),
    apellido: z.string().trim().min(1, "Apellido obligatorio.").max(80),
    cargo: z.string().trim().min(1, "Cargo obligatorio.").max(100),
    diasCorridos: z.number().int().min(0).max(MAX_BALANCE_DAYS).nullable(),
    diasEspeciales: z.number().int().min(0).max(MAX_BALANCE_DAYS).nullable(),
    rol: z.enum(["EMPLOYEE", "ADMIN"]).optional(),
});

function sha256Hex(raw: string): string {
    return crypto.createHash("sha256").update(raw).digest("hex");
}

function normalizeHeader(value: unknown): string {
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "_");
}

function isAllowedEmailDomain(domain: string): boolean {
    const allowlistEnv = process.env.ALLOWED_EMAIL_DOMAINS;
    if (!allowlistEnv) return true;
    const allowed = allowlistEnv
        .split(",")
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
    return allowed.length === 0 || allowed.includes(domain.toLowerCase());
}

function verifySameOrigin(request: NextRequest): boolean {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (!origin || !host) {
        return process.env.NODE_ENV !== "production";
    }
    try {
        const originUrl = new URL(origin);
        if (originUrl.host === host) return true;
        if (process.env.APP_URL) {
            const appUrl = new URL(process.env.APP_URL);
            if (originUrl.host === appUrl.host) return true;
        }
        return false;
    } catch {
        return false;
    }
}

function parseExcelDate(raw: unknown): Date | null {
    if (raw === null || raw === undefined || raw === "") return null;
    if (raw instanceof Date) {
        return Number.isNaN(raw.getTime()) ? null : raw;
    }
    const str = String(raw).trim();
    if (!str) return null;

    // Formato ISO YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const d = new Date(`${str}T12:00:00.000Z`);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // Formato YYYY-MM
    if (/^\d{4}-\d{2}$/.test(str)) {
        const d = new Date(`${str}-01T12:00:00.000Z`);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // Formato DD/MM/YYYY (habitual en Excel en español)
    const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
        const day = dmy[1].padStart(2, "0");
        const month = dmy[2].padStart(2, "0");
        const year = dmy[3];
        const d = new Date(`${year}-${month}-${day}T12:00:00.000Z`);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    return null;
}

function parseOptionalInt(raw: unknown): { ok: true; value: number | null } | { ok: false } {
    if (raw === null || raw === undefined || String(raw).trim() === "") {
        return { ok: true, value: null };
    }
    const n = Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > MAX_BALANCE_DAYS) {
        return { ok: false };
    }
    return { ok: true, value: n };
}

function calculateSeniorityBalances(joinDate: Date): { corridos: number; habiles: number } {
    const today = new Date();
    let years = today.getFullYear() - joinDate.getFullYear();
    const m = today.getMonth() - joinDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < joinDate.getDate())) {
        years--;
    }
    years = Math.max(0, years);

    if (years >= 20) return { corridos: 35, habiles: 10 };
    if (years >= 10) return { corridos: 28, habiles: 10 };
    if (years >= 5) return { corridos: 21, habiles: 5 };
    return { corridos: 14, habiles: 5 };
}

interface RowIssue {
    row: number;
    email?: string;
    reason: string;
}

/**
 * Importación masiva de personal desde Excel (.xlsx).
 * Exclusivo para ADMIN (solo EMPLOYEE en su propia organización) y SUPER_ADMIN (organización seleccionada).
 */
export async function POST(request: NextRequest) {
    if (!verifySameOrigin(request)) {
        return NextResponse.json(
            { error: "Origen de solicitud no autorizado." },
            { status: 403, headers: { "Cache-Control": "no-store" } }
        );
    }

    const caller = await getCurrentUser();
    if (!caller) {
        return NextResponse.json(
            { error: "No autenticado." },
            { status: 401, headers: { "Cache-Control": "no-store" } }
        );
    }

    if (!isAdminRole(caller.role)) {
        console.warn("[SECURITY] Intento no autorizado de importación Excel", {
            userId: caller.id,
            role: caller.role,
            timestamp: new Date().toISOString(),
        });
        return NextResponse.json(
            { error: "No tienes permisos para importar personal." },
            { status: 403, headers: { "Cache-Control": "no-store" } }
        );
    }

    const rl = await checkRateLimit(`admin-import-users:${caller.id}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
        return NextResponse.json(
            { error: "Demasiadas importaciones en poco tiempo. Intenta nuevamente en unos minutos." },
            { status: 429, headers: { "Cache-Control": "no-store" } }
        );
    }

    let formData: FormData;
    try {
        formData = await request.formData();
    } catch {
        return NextResponse.json(
            { error: "Formato de solicitud inválido." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    // Anti-IDOR multi-tenant: ADMIN siempre queda restringido a SU organización
    let targetOrgId = caller.organizationId;
    if (caller.role === "SUPER_ADMIN") {
        const requestedOrgId = formData.get("organizationId");
        if (!isValidUuid(requestedOrgId)) {
            return NextResponse.json(
                { error: "Selecciona una organización destino válida." },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }
        targetOrgId = requestedOrgId;
    }

    const org = await prisma.organization.findUnique({
        where: { id: targetOrgId },
        select: { id: true, name: true },
    });
    if (!org) {
        return NextResponse.json(
            { error: "Organización destino no encontrada." },
            { status: 404, headers: { "Cache-Control": "no-store" } }
        );
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
        return NextResponse.json(
            { error: "Debes adjuntar un archivo Excel (.xlsx)." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    let validatedUpload;
    try {
        validatedUpload = await validateAndQuarantineXlsx(fileEntry);
    } catch (uploadError) {
        return NextResponse.json(
            {
                error:
                    uploadError instanceof Error
                        ? uploadError.message
                        : "Archivo Excel rechazado por validación de seguridad.",
            },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    }

    try {
        const rows = await readSheet(validatedUpload.quarantinePath);

        if (!rows || rows.length < 2) {
            return NextResponse.json(
                { error: "El archivo Excel no contiene filas de datos debajo del encabezado." },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }

        const headerRow = rows[0].map(normalizeHeader);
        const colIdx = (name: string) => headerRow.indexOf(name);

        const idxEmail = colIdx("email");
        const idxNombre = colIdx("nombre");
        const idxApellido = colIdx("apellido");
        const idxCargo = colIdx("cargo");
        const idxIngreso = colIdx("fecha_ingreso");
        const idxNacimiento = colIdx("fecha_nacimiento");
        const idxCorridos = colIdx("dias_corridos");
        const idxEspeciales = colIdx("dias_especiales");
        const idxRol = colIdx("rol");

        if (
            idxEmail === -1 ||
            idxNombre === -1 ||
            idxApellido === -1 ||
            idxCargo === -1 ||
            idxIngreso === -1
        ) {
            return NextResponse.json(
                {
                    error:
                        "Faltan columnas obligatorias en el Excel. Se requieren: email, nombre, apellido, cargo y fecha_ingreso. Descarga la plantilla de ejemplo.",
                },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }

        const dataRows = rows.slice(1);
        if (dataRows.length > MAX_IMPORT_ROWS) {
            return NextResponse.json(
                {
                    error: `El archivo supera el máximo permitido de ${MAX_IMPORT_ROWS} empleados por importación.`,
                },
                { status: 400, headers: { "Cache-Control": "no-store" } }
            );
        }

        const today = new Date();
        const minJoinDate = new Date(today.getFullYear() - 60, today.getMonth(), today.getDate());
        const minBirth = new Date(today.getFullYear() - 100, 0, 1);
        const maxBirth = new Date(today.getFullYear() - 16, today.getMonth(), today.getDate());

        interface PreparedUser {
            rowNumber: number;
            email: string;
            name: string;
            surname: string;
            position: string;
            joinDate: Date;
            birthday: Date | null;
            saldoCorridos: number;
            saldoHabiles: number;
            role: "EMPLOYEE" | "ADMIN";
        }

        const prepared: PreparedUser[] = [];
        const issues: RowIssue[] = [];
        const seenEmails = new Set<string>();

        for (let i = 0; i < dataRows.length; i++) {
            const row = dataRows[i];
            const rowNumber = i + 2;

            // Ignorar filas completamente vacías
            const isEmpty = row.every((cell) => cell === null || cell === undefined || String(cell).trim() === "");
            if (isEmpty) continue;

            const rawEmail = String(row[idxEmail] ?? "").trim().toLowerCase();
            const parsedCorridos = idxCorridos !== -1 ? parseOptionalInt(row[idxCorridos]) : { ok: true as const, value: null };
            const parsedEspeciales = idxEspeciales !== -1 ? parseOptionalInt(row[idxEspeciales]) : { ok: true as const, value: null };

            if (!parsedCorridos.ok || !parsedEspeciales.ok) {
                issues.push({
                    row: rowNumber,
                    email: rawEmail || undefined,
                    reason: `dias_corridos y dias_especiales deben ser enteros entre 0 y ${MAX_BALANCE_DAYS}.`,
                });
                continue;
            }

            const rawRole = idxRol !== -1 ? String(row[idxRol] ?? "").trim().toUpperCase() : "";
            const normalizedRoleInput =
                rawRole === "" || rawRole === "EMPLOYEE"
                    ? "EMPLOYEE"
                    : rawRole === "ADMIN"
                      ? "ADMIN"
                      : "INVALID";

            if (normalizedRoleInput === "INVALID") {
                issues.push({
                    row: rowNumber,
                    email: rawEmail || undefined,
                    reason: "Valor de columna rol inválido (solo EMPLOYEE o ADMIN).",
                });
                continue;
            }

            const parsed = rowSchema.safeParse({
                email: rawEmail,
                nombre: String(row[idxNombre] ?? ""),
                apellido: String(row[idxApellido] ?? ""),
                cargo: String(row[idxCargo] ?? ""),
                diasCorridos: parsedCorridos.value,
                diasEspeciales: parsedEspeciales.value,
                rol: normalizedRoleInput,
            });

            if (!parsed.success) {
                issues.push({
                    row: rowNumber,
                    email: rawEmail || undefined,
                    reason: parsed.error.issues[0]?.message || "Fila con datos inválidos.",
                });
                continue;
            }

            if (seenEmails.has(parsed.data.email)) {
                issues.push({
                    row: rowNumber,
                    email: parsed.data.email,
                    reason: "Correo duplicado dentro del mismo archivo Excel.",
                });
                continue;
            }
            seenEmails.add(parsed.data.email);

            // Principio de menor privilegio: ADMIN solo puede importar EMPLOYEE
            const assignedRole: "EMPLOYEE" | "ADMIN" =
                caller.role === "SUPER_ADMIN" && parsed.data.rol === "ADMIN" ? "ADMIN" : "EMPLOYEE";

            const domain = parsed.data.email.split("@")[1] || "";
            if (assignedRole === "EMPLOYEE" && !isAllowedEmailDomain(domain)) {
                issues.push({
                    row: rowNumber,
                    email: parsed.data.email,
                    reason: "Dominio de correo no permitido en ALLOWED_EMAIL_DOMAINS.",
                });
                continue;
            }

            const joinDate = parseExcelDate(row[idxIngreso]);
            if (!joinDate || joinDate > today || joinDate < minJoinDate) {
                issues.push({
                    row: rowNumber,
                    email: parsed.data.email,
                    reason: "fecha_ingreso inválida o fuera de rango (usa AAAA-MM-DD).",
                });
                continue;
            }

            let birthday: Date | null = null;
            if (idxNacimiento !== -1 && row[idxNacimiento] !== null && row[idxNacimiento] !== undefined && String(row[idxNacimiento]).trim() !== "") {
                const parsedBirth = parseExcelDate(row[idxNacimiento]);
                if (!parsedBirth || parsedBirth < minBirth || parsedBirth > maxBirth) {
                    issues.push({
                        row: rowNumber,
                        email: parsed.data.email,
                        reason: "fecha_nacimiento inválida o fuera de rango (usa AAAA-MM-DD).",
                    });
                    continue;
                }
                birthday = parsedBirth;
            }

            const suggested = calculateSeniorityBalances(joinDate);
            prepared.push({
                rowNumber,
                email: parsed.data.email,
                name: parsed.data.nombre,
                surname: parsed.data.apellido,
                position: parsed.data.cargo,
                joinDate,
                birthday,
                saldoCorridos: parsed.data.diasCorridos ?? suggested.corridos,
                saldoHabiles: parsed.data.diasEspeciales ?? suggested.habiles,
                role: assignedRole,
            });
        }

        // Consultar en lote correos ya registrados en PostgreSQL
        const existingUsers =
            prepared.length > 0
                ? await prisma.user.findMany({
                      where: { email: { in: prepared.map((p) => p.email) } },
                      select: { email: true },
                  })
                : [];
        const existingSet = new Set(existingUsers.map((u) => u.email.toLowerCase()));

        let createdCount = 0;
        let skippedCount = 0;
        let emailsSent = 0;
        let emailsFailed = 0;
        const devSetupLinks: { email: string; url: string }[] = [];
        const inviterName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;

        for (const item of prepared) {
            if (existingSet.has(item.email)) {
                skippedCount += 1;
                issues.push({
                    row: item.rowNumber,
                    email: item.email,
                    reason: "El correo ya existe en el sistema (omitido).",
                });
                continue;
            }

            const unguessableSecret = crypto.randomBytes(32).toString("hex");
            const hashedPassword = await bcrypt.hash(unguessableSecret, BCRYPT_ROUNDS);

            const rawSetupToken = crypto.randomBytes(32).toString("hex");
            const hashedSetupToken = sha256Hex(rawSetupToken);
            const setupTokenExpiry = new Date(Date.now() + SETUP_TOKEN_TTL_MS);

            try {
                await prisma.user.create({
                    data: {
                        email: item.email,
                        name: item.name,
                        surname: item.surname,
                        position: item.position,
                        join_date: item.joinDate,
                        birthday: item.birthday,
                        role: item.role,
                        isActive: true,
                        tokenVersion: 0,
                        password: hashedPassword,
                        resetToken: hashedSetupToken,
                        resetTokenExpiry: setupTokenExpiry,
                        organizationId: org.id,
                        saldo_dias_corridos: item.saldoCorridos,
                        saldo_dias_habiles: item.saldoHabiles,
                        lastBalanceRenewalYear: getArgentinaCurrentYear(),
                    },
                });
                createdCount += 1;
            } catch {
                skippedCount += 1;
                issues.push({
                    row: item.rowNumber,
                    email: item.email,
                    reason: "No se pudo insertar el usuario (posible duplicado concurrente).",
                });
                continue;
            }

            try {
                const res = await sendDirectOnboardingEmail({
                    email: item.email,
                    token: rawSetupToken,
                    role: item.role,
                    organizationName: org.name,
                    inviterName,
                });
                emailsSent += 1;
                if (process.env.NODE_ENV !== "production" && res.setupUrl) {
                    devSetupLinks.push({ email: item.email, url: res.setupUrl });
                }
            } catch {
                emailsFailed += 1;
            }
        }

        await recordAuditLog({
            action: "USERS_IMPORTED_EXCEL",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: org.id,
            targetType: "Organization",
            targetId: org.id,
            summary: `Importación masiva Excel en ${org.name}: ${createdCount} alta(s), ${skippedCount} omitido(s), ${issues.length} observación(es).`,
            metadata: {
                createdCount,
                skippedCount,
                errorCount: issues.length,
                scanEngine: validatedUpload.scanEngine,
            },
        });

        console.info("[SECURITY] Importación masiva de personal ejecutada", {
            actorId: caller.id,
            organizationId: org.id,
            quarantineId: validatedUpload.quarantineId,
            scanEngine: validatedUpload.scanEngine,
            createdCount,
            skippedCount,
            errorCount: issues.length,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");

        return NextResponse.json(
            {
                ok: true,
                organizationName: org.name,
                scanEngine: validatedUpload.scanEngine,
                createdCount,
                skippedCount,
                errorCount: issues.length,
                emailsSent,
                emailsFailed,
                issues: issues.slice(0, 50),
                ...(process.env.NODE_ENV !== "production" && devSetupLinks.length > 0
                    ? { devSetupLinks: devSetupLinks.slice(0, 10) }
                    : {}),
            },
            { status: 200, headers: { "Cache-Control": "no-store" } }
        );
    } catch (error) {
        console.error(
            "[SECURITY] Error procesando importación Excel:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return NextResponse.json(
            { error: "No se pudo procesar el archivo Excel. Verifica que respete el formato de la plantilla." },
            { status: 400, headers: { "Cache-Control": "no-store" } }
        );
    } finally {
        // Eliminar siempre el archivo temporal de cuarentena
        await validatedUpload.cleanup();
    }
}

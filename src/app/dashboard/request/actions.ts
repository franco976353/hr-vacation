"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-guards";
import { recordAuditLog } from "@/lib/audit";
import { notifyOrganizationAdmins } from "@/lib/notifications";
import { getEffectiveHolidays } from "@/lib/annual-automation";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
    validateAndSanitizeAttachment,
    type ValidatedAttachment,
} from "@/lib/security/attachment-upload";
import { sendNewVacationRequestEmailToAdmins } from "@/lib/mail";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
    calculateVacationDays,
    calculateSpecialDays,
    MAX_REQUEST_SPAN_DAYS,
} from "@/lib/holidays";

const ALLOWED_TYPES = new Set(["vacaciones", "especial"] as const);
const MAX_NOTE_LENGTH = 300;

export type VacationRequestResult = {
    error?: string;
};

function sanitizeNote(raw: unknown): string {
    if (typeof raw !== "string") return "";
    return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

function parseDateToNoonUtc(raw: string): { noon: Date; dayStart: Date; dayEnd: Date } | null {
    const ymdMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    if (ymdMatch) {
        const ymd = ymdMatch[1];
        const noon = new Date(`${ymd}T12:00:00.000Z`);
        const dayStart = new Date(`${ymd}T00:00:00.000Z`);
        const dayEnd = new Date(`${ymd}T23:59:59.999Z`);
        if (!Number.isNaN(noon.getTime())) {
            return { noon, dayStart, dayEnd };
        }
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, "0");
    const d = String(parsed.getUTCDate()).padStart(2, "0");
    const ymd = `${y}-${m}-${d}`;
    return {
        noon: new Date(`${ymd}T12:00:00.000Z`),
        dayStart: new Date(`${ymd}T00:00:00.000Z`),
        dayEnd: new Date(`${ymd}T23:59:59.999Z`),
    };
}

export async function submitVacationRequest(
    _prevState: VacationRequestResult,
    formData: FormData
): Promise<VacationRequestResult> {
    let authUser;
    try {
        authUser = await requireAuth();
    } catch {
        return { error: "Debes iniciar sesión para enviar una solicitud." };
    }

    const rl = await checkRateLimit(`submit-request:${authUser.id}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas solicitudes en poco tiempo. Intenta nuevamente en unos minutos." };
    }

    const startDateRaw = formData.get("startDate");
    const endDateRaw = formData.get("endDate");
    const typeRaw = formData.get("type");
    const employeeNote = sanitizeNote(formData.get("employeeNote"));

    if (
        typeof startDateRaw !== "string" ||
        typeof endDateRaw !== "string" ||
        typeof typeRaw !== "string" ||
        !startDateRaw ||
        !endDateRaw ||
        !ALLOWED_TYPES.has(typeRaw as "vacaciones" | "especial")
    ) {
        return { error: "Datos de solicitud inválidos." };
    }

    const requestType = typeRaw as "vacaciones" | "especial";

    if (employeeNote.length > MAX_NOTE_LENGTH) {
        return { error: `El motivo o comentario no puede superar ${MAX_NOTE_LENGTH} caracteres.` };
    }

    if (requestType === "especial" && employeeNote.length < 3) {
        return {
            error: "Por favor, indica brevemente el motivo de la licencia especial (ej. examen, turno médico).",
        };
    }

    const startParsed = parseDateToNoonUtc(startDateRaw);
    const endParsed = parseDateToNoonUtc(endDateRaw);

    if (!startParsed || !endParsed) {
        return { error: "Las fechas seleccionadas no son válidas." };
    }

    if (endParsed.noon < startParsed.noon) {
        return { error: "La fecha de fin no puede ser anterior a la fecha de inicio." };
    }

    const calendarDays = calculateVacationDays(startParsed.noon, endParsed.noon);
    if (calendarDays <= 0 || calendarDays > MAX_REQUEST_SPAN_DAYS) {
        return {
            error: `El rango debe ser de entre 1 y ${MAX_REQUEST_SPAN_DAYS} días corridos.`,
        };
    }

    // Validar y sanitizar adjunto (solo permitido en licencias especiales) antes de abrir transacción en BD
    let validatedAttachment: ValidatedAttachment | null = null;
    const rawAttachment = formData.get("attachment");
    if (
        requestType === "especial" &&
        rawAttachment instanceof File &&
        rawAttachment.size > 0
    ) {
        const check = await validateAndSanitizeAttachment(rawAttachment);
        if (!check.ok) {
            return { error: check.error };
        }
        validatedAttachment = check.attachment;
    }

    let daysUsedCorridos = 0;
    let daysUsedHabiles = 0;

    if (requestType === "vacaciones") {
        daysUsedCorridos = calendarDays;
    } else {
        const { dateKeys } = await getEffectiveHolidays({
            organizationId: authUser.organizationId,
            years: [startParsed.noon.getUTCFullYear(), endParsed.noon.getUTCFullYear()],
        });
        daysUsedHabiles = calculateSpecialDays(startParsed.noon, endParsed.noon, dateKeys);
        if (daysUsedHabiles <= 0) {
            return {
                error: "El período seleccionado no contiene días hábiles computables (excluyendo feriados y fines de semana).",
            };
        }
    }

    let notifyContext: {
        requestId: string;
        adminEmails: string[];
        employeeName: string;
        employeeEmail: string;
        employeePosition: string | null;
        organizationName: string;
    } | null = null;

    try {
        const result = await prisma.$transaction(async (tx) => {
            // 1. Bloquear superposición con otras solicitudes pendientes o aprobadas del mismo empleado
            const overlapping = await tx.vacationRequest.findFirst({
                where: {
                    userId: authUser.id,
                    status: { in: ["PENDING", "APPROVED"] },
                    startDate: { lte: endParsed.dayEnd },
                    endDate: { gte: startParsed.dayStart },
                },
                select: {
                    startDate: true,
                    endDate: true,
                    status: true,
                },
            });

            if (overlapping) {
                const fromStr = overlapping.startDate.toLocaleDateString("es-AR", { timeZone: "UTC" });
                const toStr = overlapping.endDate.toLocaleDateString("es-AR", { timeZone: "UTC" });
                const statusWord = overlapping.status === "APPROVED" ? "aprobada" : "pendiente";
                return {
                    ok: false as const,
                    error: `Ya tienes una solicitud ${statusWord} que se superpone con esas fechas (${fromStr} – ${toStr}).`,
                };
            }

            // 2. Descuento atómico y condicional (evita race conditions / saldos negativos)
            const updated = await tx.user.updateMany({
                where: {
                    id: authUser.id,
                    isActive: true,
                    saldo_dias_corridos: { gte: daysUsedCorridos },
                    saldo_dias_habiles: { gte: daysUsedHabiles },
                },
                data: {
                    saldo_dias_corridos: { decrement: daysUsedCorridos },
                    saldo_dias_habiles: { decrement: daysUsedHabiles },
                },
            });

            if (updated.count !== 1) {
                return { ok: false as const, error: "Saldo insuficiente para esta solicitud." };
            }

            const createdReq = await tx.vacationRequest.create({
                data: {
                    userId: authUser.id,
                    startDate: startParsed.noon,
                    endDate: endParsed.noon,
                    requestType,
                    daysUsedCorridos,
                    daysUsedHabiles,
                    employeeNote: employeeNote || null,
                    status: "PENDING",
                },
                select: { id: true },
            });

            if (validatedAttachment) {
                await tx.requestAttachment.create({
                    data: {
                        requestId: createdReq.id,
                        storageUuid: validatedAttachment.storageUuid,
                        originalName: validatedAttachment.originalName,
                        mimeType: validatedAttachment.mimeType,
                        sizeBytes: validatedAttachment.sizeBytes,
                        sha256Hash: validatedAttachment.sha256Hash,
                        scanEngine: validatedAttachment.scanEngine,
                        content: new Uint8Array(validatedAttachment.cleanBuffer),
                    },
                });
            }

            const employeeRecord = await tx.user.findUnique({
                where: { id: authUser.id },
                select: {
                    name: true,
                    surname: true,
                    email: true,
                    position: true,
                    organizationId: true,
                    organization: { select: { name: true } },
                },
            });

            let adminEmails: string[] = [];
            if (employeeRecord) {
                const orgAdmins = await tx.user.findMany({
                    where: {
                        organizationId: employeeRecord.organizationId,
                        role: "ADMIN",
                        isActive: true,
                    },
                    select: { email: true },
                });
                adminEmails = orgAdmins.map((a) => a.email);

                if (adminEmails.length === 0) {
                    const superAdmins = await tx.user.findMany({
                        where: {
                            role: "SUPER_ADMIN",
                            isActive: true,
                        },
                        select: { email: true },
                    });
                    adminEmails = superAdmins.map((s) => s.email);
                }
            }

            return {
                ok: true as const,
                notify: employeeRecord
                    ? {
                          requestId: createdReq.id,
                          adminEmails,
                          employeeName:
                              `${employeeRecord.name ?? ""} ${employeeRecord.surname ?? ""}`.trim() ||
                              employeeRecord.email,
                          employeeEmail: employeeRecord.email,
                          employeePosition: employeeRecord.position,
                          organizationName: employeeRecord.organization.name,
                      }
                    : null,
            };
        });

        if (!result.ok) {
            return { error: result.error };
        }

        notifyContext = result.notify;
    } catch (error) {
        console.error(
            "[SECURITY] Error en submitVacationRequest:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo procesar la solicitud. Intenta nuevamente." };
    }

    await recordAuditLog({
        action: "REQUEST_CREATED",
        actorId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationId: authUser.organizationId,
        targetType: "VacationRequest",
        targetId: notifyContext?.requestId ?? null,
        summary: `Nueva solicitud de ${requestType === "vacaciones" ? "vacaciones" : "licencia especial"} (${requestType === "vacaciones" ? `${daysUsedCorridos} corridos` : `${daysUsedHabiles} hábiles`})${validatedAttachment ? " con comprobante adjunto" : ""}.`,
        metadata: {
            requestType,
            daysUsedCorridos,
            daysUsedHabiles,
            hasAttachment: Boolean(validatedAttachment),
        },
    });

    if (notifyContext) {
        const periodStr = `${startParsed.noon.toLocaleDateString("es-AR", { timeZone: "UTC" })} al ${endParsed.noon.toLocaleDateString("es-AR", { timeZone: "UTC" })}`;
        const daysStr =
            requestType === "vacaciones"
                ? `${daysUsedCorridos} días corridos`
                : `${daysUsedHabiles} días hábiles`;
        await notifyOrganizationAdmins({
            organizationId: authUser.organizationId,
            excludeUserId: authUser.id,
            title: `Nueva solicitud de ${notifyContext.employeeName}`,
            body: `${requestType === "vacaciones" ? "Vacaciones" : "Licencia especial"}: ${periodStr} (${daysStr}).`,
            href: "/admin",
            tone: "warning",
        });
    }

    if (notifyContext && notifyContext.adminEmails.length > 0) {
        try {
            await sendNewVacationRequestEmailToAdmins({
                adminEmails: notifyContext.adminEmails,
                employeeName: notifyContext.employeeName,
                employeeEmail: notifyContext.employeeEmail,
                employeePosition: notifyContext.employeePosition,
                organizationName: notifyContext.organizationName,
                requestType,
                startDate: startParsed.noon,
                endDate: endParsed.noon,
                daysCount: requestType === "vacaciones" ? daysUsedCorridos : daysUsedHabiles,
                employeeNote: employeeNote || null,
            });
        } catch (mailError) {
            console.warn(
                "[SECURITY] Solicitud creada pero no se pudo enviar aviso SMTP a administradores:",
                mailError instanceof Error ? mailError.name : "UnknownMailError"
            );
        }
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
    revalidatePath("/admin");
    redirect("/dashboard");
}

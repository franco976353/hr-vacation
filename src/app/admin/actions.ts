"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireSuperAdmin, isValidUuid } from "@/lib/auth-guards";
import {
    buildInvitationUrl,
    buildPasswordSetupUrl,
    classifySmtpError,
    sendDirectOnboardingEmail,
    sendInvitationEmail,
} from "@/lib/mail";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
    calculateVacationDays,
    calculateSpecialDays,
    MAX_REQUEST_SPAN_DAYS,
} from "@/lib/holidays";
import { revalidatePath } from "next/cache";

const ALLOWED_STATUSES = new Set(["APPROVED", "REJECTED", "PENDING"] as const);
type AllowedStatus = "APPROVED" | "REJECTED" | "PENDING";

const MAX_BALANCE_DAYS = 365;
const INVITE_TTL_MS = 48 * 60 * 60 * 1000; // 48 horas

const createOrgSchema = z.object({
    name: z.string().trim().min(2, "Nombre mínimo de 2 caracteres.").max(80),
    domain: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, "Dominio inválido (ej: empresa.com.ar).")
        .max(120),
});

const inviteBaseSchema = z.object({
    email: z.string().trim().toLowerCase().email("Email inválido.").max(254),
    presetName: z.string().trim().max(80).optional().or(z.literal("")),
    presetSurname: z.string().trim().max(80).optional().or(z.literal("")),
    presetPosition: z.string().trim().max(100).optional().or(z.literal("")),
});

const adminVacationSchema = z.object({
    userId: z.string().uuid("Selecciona un empleado válido."),
    requestType: z.enum(["vacaciones", "especial"], {
        message: "Tipo de licencia inválido.",
    }),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de inicio inválida."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de fin inválida."),
    status: z.enum(["APPROVED", "PENDING"], {
        message: "Estado inicial inválido.",
    }),
});

const directUserSchema = z.object({
    email: z.string().trim().toLowerCase().email("Email corporativo inválido.").max(254),
    name: z.string().trim().min(1, "El nombre es obligatorio.").max(80),
    surname: z.string().trim().min(1, "El apellido es obligatorio.").max(80),
    position: z.string().trim().min(1, "El cargo/puesto es obligatorio.").max(100),
    joinDate: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, "Fecha de ingreso inválida."),
    birthday: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de nacimiento inválida.")
        .optional()
        .or(z.literal("")),
    saldoCorridos: z.coerce
        .number()
        .int("Los días corridos deben ser un número entero.")
        .min(0, "Mínimo 0 días corridos.")
        .max(MAX_BALANCE_DAYS, `Máximo ${MAX_BALANCE_DAYS} días corridos.`),
    saldoHabiles: z.coerce
        .number()
        .int("Los días especiales deben ser un número entero.")
        .min(0, "Mínimo 0 días especiales.")
        .max(MAX_BALANCE_DAYS, `Máximo ${MAX_BALANCE_DAYS} días especiales.`),
    role: z.enum(["EMPLOYEE", "ADMIN"]).optional(),
});

function sha256Hex(raw: string): string {
    return crypto.createHash("sha256").update(raw).digest("hex");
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

export interface ActionFeedback {
    success?: string;
    warning?: string;
    error?: string;
    devInviteUrl?: string;
}

/**
 * SOLO SUPER_ADMIN: Crear una nueva organización.
 */
export async function createOrganizationAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireSuperAdmin();
    } catch {
        return { error: "Solo un Super Administrador puede crear organizaciones." };
    }

    const parsed = createOrgSchema.safeParse({
        name: formData.get("name"),
        domain: formData.get("domain"),
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos inválidos." };
    }

    const { name, domain } = parsed.data;

    try {
        const existing = await prisma.organization.findUnique({
            where: { domain },
            select: { id: true },
        });
        if (existing) {
            return { error: "Ya existe una organización registrada con ese dominio." };
        }

        const org = await prisma.organization.create({
            data: { name, domain },
            select: { id: true, name: true, domain: true },
        });

        console.info("[SECURITY] Organización creada por SUPER_ADMIN", {
            actorId: caller.id,
            organizationId: org.id,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        return { success: `Organización "${org.name}" creada correctamente.` };
    } catch (error) {
        console.error(
            "[SECURITY] Error en createOrganizationAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo crear la organización." };
    }
}

/**
 * SOLO SUPER_ADMIN: Invitar a un nuevo ADMIN para una organización.
 */
export async function inviteAdminAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireSuperAdmin();
    } catch {
        return { error: "Solo un Super Administrador puede invitar administradores." };
    }

    const rl = await checkRateLimit(`invite-admin:${caller.id}`, 30, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Límite temporal de invitaciones alcanzado. Intenta en unos minutos." };
    }

    const organizationId = formData.get("organizationId");
    if (!isValidUuid(organizationId)) {
        return { error: "Selecciona una organización válida." };
    }

    const parsed = inviteBaseSchema.safeParse({
        email: formData.get("email"),
        presetName: formData.get("presetName") ?? "",
        presetSurname: formData.get("presetSurname") ?? "",
        presetPosition: formData.get("presetPosition") ?? "",
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos de invitación inválidos." };
    }

    const { email, presetName, presetSurname, presetPosition } = parsed.data;

    try {
        const org = await prisma.organization.findUnique({
            where: { id: organizationId },
            select: { id: true, name: true },
        });
        if (!org) {
            return { error: "Organización no encontrada." };
        }

        const existingUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
        });
        if (existingUser) {
            return { error: "Ya existe un usuario registrado con ese correo." };
        }

        const rawToken = crypto.randomBytes(32).toString("hex");
        const tokenHash = sha256Hex(rawToken);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

        await prisma.$transaction(async (tx) => {
            // Revocar invitaciones anteriores pendientes para el mismo email
            await tx.invitation.updateMany({
                where: {
                    email,
                    usedAt: null,
                    revokedAt: null,
                },
                data: { revokedAt: now },
            });

            await tx.invitation.create({
                data: {
                    email,
                    role: "ADMIN",
                    tokenHash,
                    organizationId: org.id,
                    invitedById: caller.id,
                    presetName: presetName || null,
                    presetSurname: presetSurname || null,
                    presetPosition: presetPosition || null,
                    expiresAt,
                },
            });
        });

        const inviteUrl = buildInvitationUrl(rawToken);
        const inviterName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;
        let warning: string | undefined;
        let emailDelivered = false;

        try {
            const mailRes = await sendInvitationEmail({
                email,
                token: rawToken,
                role: "ADMIN",
                organizationName: org.name,
                inviterName,
            });
            if (mailRes.isTest) {
                warning =
                    "Modo desarrollo (sin SMTP real configurado): el correo no se envía a bandejas externas. Comparte este enlace directo con el administrador.";
            } else {
                emailDelivered = true;
                warning =
                    "Importante: indícale al destinatario revisar su carpeta de Spam o Correo no deseado si no visualiza el mensaje en Recibidos.";
            }
        } catch (mailError) {
            console.warn(
                "[SECURITY] Invitación ADMIN creada sin envío SMTP:",
                mailError instanceof Error ? mailError.name : "UnknownMailError"
            );
            warning = `${classifySmtpError(mailError)} La invitación quedó activa: copia y envía manualmente este enlace único.`;
        }

        console.info("[SECURITY] Invitación de ADMIN emitida", {
            actorId: caller.id,
            organizationId: org.id,
            emailDelivered,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        return {
            success: emailDelivered
                ? `Invitación enviada a ${email}. Recuerda avisarle que revise también su bandeja de Spam o Correo no deseado.`
                : `Invitación de Administrador generada para ${email} (${org.name}).`,
            warning,
            devInviteUrl: inviteUrl,
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en inviteAdminAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo generar la invitación. Intenta nuevamente." };
    }
}

/**
 * ADMIN (en su propia organización) o SUPER_ADMIN: Dar de alta / invitar un EMPLOYEE.
 * Nunca permite otorgar rol ADMIN ni saltar de organización.
 */
export async function inviteEmployeeAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para dar de alta usuarios." };
    }

    const rl = await checkRateLimit(`invite-employee:${caller.id}`, 50, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Límite temporal de altas alcanzado. Intenta en unos minutos." };
    }

    // Anti-IDOR estricto: un ADMIN solo puede invitar a SU organización (ignora cualquier valor del cliente)
    let targetOrgId = caller.organizationId;
    if (caller.role === "SUPER_ADMIN") {
        const requestedOrgId = formData.get("organizationId");
        if (isValidUuid(requestedOrgId)) {
            targetOrgId = requestedOrgId;
        }
    }

    const parsed = inviteBaseSchema.safeParse({
        email: formData.get("email"),
        presetName: formData.get("presetName") ?? "",
        presetSurname: formData.get("presetSurname") ?? "",
        presetPosition: formData.get("presetPosition") ?? "",
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos inválidos." };
    }

    const { email, presetName, presetSurname, presetPosition } = parsed.data;
    const domain = email.split("@")[1] || "";

    if (!isAllowedEmailDomain(domain)) {
        return { error: "El dominio del correo no está incluido en ALLOWED_EMAIL_DOMAINS." };
    }

    try {
        const org = await prisma.organization.findUnique({
            where: { id: targetOrgId },
            select: { id: true, name: true },
        });
        if (!org) {
            return { error: "Organización no encontrada." };
        }

        const existingUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
        });
        if (existingUser) {
            return { error: "Ya existe un usuario registrado con ese correo." };
        }

        const rawToken = crypto.randomBytes(32).toString("hex");
        const tokenHash = sha256Hex(rawToken);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

        await prisma.$transaction(async (tx) => {
            await tx.invitation.updateMany({
                where: {
                    email,
                    organizationId: org.id,
                    usedAt: null,
                    revokedAt: null,
                },
                data: { revokedAt: now },
            });

            await tx.invitation.create({
                data: {
                    email,
                    role: "EMPLOYEE",
                    tokenHash,
                    organizationId: org.id,
                    invitedById: caller.id,
                    presetName: presetName || null,
                    presetSurname: presetSurname || null,
                    presetPosition: presetPosition || null,
                    expiresAt,
                },
            });
        });

        const inviteUrl = buildInvitationUrl(rawToken);
        const inviterName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;
        let warning: string | undefined;
        let emailDelivered = false;

        try {
            const mailRes = await sendInvitationEmail({
                email,
                token: rawToken,
                role: "EMPLOYEE",
                organizationName: org.name,
                inviterName,
            });
            if (mailRes.isTest) {
                warning =
                    "Modo desarrollo (sin SMTP real configurado): el correo no se envía a bandejas externas. Comparte este enlace directo con el colaborador.";
            } else {
                emailDelivered = true;
                warning =
                    "Importante: indícale al colaborador revisar su carpeta de Spam o Correo no deseado si no visualiza el mensaje en Recibidos.";
            }
        } catch (mailError) {
            console.warn(
                "[SECURITY] Invitación EMPLOYEE creada sin envío SMTP:",
                mailError instanceof Error ? mailError.name : "UnknownMailError"
            );
            warning = `${classifySmtpError(mailError)} La invitación quedó activa: copia y envía manualmente este enlace único.`;
        }

        console.info("[SECURITY] Invitación de EMPLOYEE emitida", {
            actorId: caller.id,
            organizationId: org.id,
            emailDelivered,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        return {
            success: emailDelivered
                ? `Invitación enviada a ${email}. Recuerda avisarle que revise también su bandeja de Spam o Correo no deseado.`
                : `Invitación generada para ${email} (${org.name}).`,
            warning,
            devInviteUrl: inviteUrl,
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en inviteEmployeeAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo generar la invitación. Intenta nuevamente." };
    }
}

/**
 * Revocar una invitación pendiente.
 * - SUPER_ADMIN: puede revocar cualquier invitación.
 * - ADMIN: solo invitaciones EMPLOYEE de su propia organización.
 */
export async function revokeInvitationAction(invitationId: string) {
    const caller = await requireAdmin();

    if (!isValidUuid(invitationId)) {
        throw new Error("Identificador de invitación inválido.");
    }

    const whereClause =
        caller.role === "SUPER_ADMIN"
            ? { id: invitationId, usedAt: null, revokedAt: null }
            : {
                  id: invitationId,
                  organizationId: caller.organizationId,
                  role: "EMPLOYEE",
                  usedAt: null,
                  revokedAt: null,
              };

    const updated = await prisma.invitation.updateMany({
        where: whereClause,
        data: { revokedAt: new Date() },
    });

    if (updated.count !== 1) {
        throw new Error("Invitación no encontrada o sin permisos para revocarla.");
    }

    console.info("[SECURITY] Invitación revocada", {
        actorId: caller.id,
        invitationId,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
}

/**
 * SOLO SUPER_ADMIN: Promover o quitar rol ADMIN a un usuario (con revocación inmediata de sesión).
 */
export async function toggleAdminRole(userId: string) {
    const caller = await requireSuperAdmin();

    if (!isValidUuid(userId)) {
        throw new Error("Identificador de usuario inválido.");
    }

    if (userId === caller.id) {
        throw new Error("No puedes modificar tu propio rol.");
    }

    const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            role: true,
            organizationId: true,
        },
    });

    if (!targetUser || targetUser.role === "SUPER_ADMIN") {
        throw new Error("Usuario no encontrado o no modificable.");
    }

    const newRole = targetUser.role === "ADMIN" ? "EMPLOYEE" : "ADMIN";

    await prisma.user.update({
        where: { id: targetUser.id },
        data: {
            role: newRole,
            tokenVersion: { increment: 1 }, // Invalida sesiones viejas inmediatamente
        },
    });

    console.info("[SECURITY] Cambio de rol ejecutado por SUPER_ADMIN", {
        actorId: caller.id,
        targetUserId: targetUser.id,
        organizationId: targetUser.organizationId,
        newRole,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
}

/**
 * Activar o desactivar un usuario con revocación inmediata de sesiones.
 * - SUPER_ADMIN: cualquier ADMIN o EMPLOYEE.
 * - ADMIN: solo EMPLOYEE de su propia organización.
 */
export async function toggleUserActiveAction(userId: string) {
    const caller = await requireAdmin();

    if (!isValidUuid(userId)) {
        throw new Error("Identificador de usuario inválido.");
    }

    if (userId === caller.id) {
        throw new Error("No puedes desactivar tu propia cuenta.");
    }

    const targetUser = await prisma.user.findFirst({
        where:
            caller.role === "SUPER_ADMIN"
                ? { id: userId, role: { not: "SUPER_ADMIN" } }
                : { id: userId, organizationId: caller.organizationId, role: "EMPLOYEE" },
        select: { id: true, isActive: true, organizationId: true },
    });

    if (!targetUser) {
        throw new Error("Usuario no encontrado o sin permisos para modificarlo.");
    }

    const nextActive = !targetUser.isActive;

    await prisma.user.update({
        where: { id: targetUser.id },
        data: {
            isActive: nextActive,
            tokenVersion: { increment: 1 }, // Invalida sesiones activas al desactivar
        },
    });

    console.info("[SECURITY] Estado activo de usuario actualizado", {
        actorId: caller.id,
        targetUserId: targetUser.id,
        organizationId: targetUser.organizationId,
        isActive: nextActive,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
}

export async function updateBalances(userId: string, corridos: number, habiles: number) {
    const caller = await requireAdmin();

    if (!isValidUuid(userId)) {
        throw new Error("Identificador de usuario inválido.");
    }

    if (
        !Number.isInteger(corridos) ||
        !Number.isInteger(habiles) ||
        corridos < 0 ||
        corridos > MAX_BALANCE_DAYS ||
        habiles < 0 ||
        habiles > MAX_BALANCE_DAYS
    ) {
        throw new Error(`Los saldos deben ser enteros entre 0 y ${MAX_BALANCE_DAYS}.`);
    }

    const updated = await prisma.user.updateMany({
        where:
            caller.role === "SUPER_ADMIN"
                ? { id: userId }
                : { id: userId, organizationId: caller.organizationId },
        data: {
            saldo_dias_corridos: corridos,
            saldo_dias_habiles: habiles,
        },
    });

    if (updated.count !== 1) {
        throw new Error("Usuario no encontrado.");
    }

    console.info("[SECURITY] Saldos actualizados por admin", {
        actorId: caller.id,
        targetUserId: userId,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");
}

export async function updateRequestStatus(requestId: string, status: AllowedStatus) {
    const caller = await requireAdmin();

    if (!isValidUuid(requestId)) {
        throw new Error("Identificador de solicitud inválido.");
    }

    if (typeof status !== "string" || !ALLOWED_STATUSES.has(status as AllowedStatus)) {
        throw new Error("Estado de solicitud inválido.");
    }

    await prisma.$transaction(async (tx) => {
        const request = await tx.vacationRequest.findFirst({
            where:
                caller.role === "SUPER_ADMIN"
                    ? { id: requestId }
                    : { id: requestId, user: { organizationId: caller.organizationId } },
            select: {
                id: true,
                userId: true,
                status: true,
                daysUsedCorridos: true,
                daysUsedHabiles: true,
                user: { select: { organizationId: true } },
            },
        });

        if (!request) {
            throw new Error("Solicitud no encontrada.");
        }

        if (request.status === status) {
            return;
        }

        const updatedReq = await tx.vacationRequest.updateMany({
            where: {
                id: request.id,
                status: request.status,
            },
            data: {
                status,
                approverId: caller.id,
            },
        });

        if (updatedReq.count !== 1) {
            throw new Error("La solicitud fue modificada concurrentemente. Recarga e intenta de nuevo.");
        }

        if (status === "REJECTED" && request.status !== "REJECTED") {
            await tx.user.updateMany({
                where: {
                    id: request.userId,
                    organizationId: request.user.organizationId,
                },
                data: {
                    saldo_dias_corridos: { increment: request.daysUsedCorridos },
                    saldo_dias_habiles: { increment: request.daysUsedHabiles },
                },
            });
        } else if (status !== "REJECTED" && request.status === "REJECTED") {
            const debited = await tx.user.updateMany({
                where: {
                    id: request.userId,
                    organizationId: request.user.organizationId,
                    saldo_dias_corridos: { gte: request.daysUsedCorridos },
                    saldo_dias_habiles: { gte: request.daysUsedHabiles },
                },
                data: {
                    saldo_dias_corridos: { decrement: request.daysUsedCorridos },
                    saldo_dias_habiles: { decrement: request.daysUsedHabiles },
                },
            });

            if (debited.count !== 1) {
                throw new Error("El empleado no tiene saldo suficiente para reactivar la solicitud.");
            }
        }
    });

    console.info("[SECURITY] Estado de solicitud actualizado", {
        actorId: caller.id,
        requestId,
        status,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
}

/**
 * SOLO ADMIN (su propia organización) o SUPER_ADMIN (global):
 * Cargar vacaciones o licencia especial directamente a un empleado.
 * Valida fechas, recalcula días en servidor y descuenta saldo atómicamente en transacción.
 */
export async function createAdminVacationRequestAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para cargar licencias." };
    }

    const rl = await checkRateLimit(`admin-create-req:${caller.id}`, 60, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas cargas en poco tiempo. Intenta nuevamente en unos minutos." };
    }

    const parsed = adminVacationSchema.safeParse({
        userId: formData.get("userId"),
        requestType: formData.get("requestType"),
        startDate: formData.get("startDate"),
        endDate: formData.get("endDate"),
        status: formData.get("status") ?? "APPROVED",
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos inválidos." };
    }

    const deductBalance = formData.get("deductBalance") === "true";
    const { userId, requestType, startDate: startStr, endDate: endStr, status } = parsed.data;

    // Parsear fechas en horario local consistente (mediodía UTC evita corrimiento por zona horaria)
    const startDate = new Date(`${startStr}T12:00:00.000Z`);
    const endDate = new Date(`${endStr}T12:00:00.000Z`);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return { error: "Las fechas ingresadas no son válidas." };
    }

    if (endDate < startDate) {
        return { error: "La fecha de fin no puede ser anterior a la fecha de inicio." };
    }

    const calendarDays = calculateVacationDays(startDate, endDate);
    if (calendarDays <= 0 || calendarDays > MAX_REQUEST_SPAN_DAYS) {
        return {
            error: `El rango debe ser de entre 1 y ${MAX_REQUEST_SPAN_DAYS} días corridos.`,
        };
    }

    let daysUsedCorridos = 0;
    let daysUsedHabiles = 0;

    if (requestType === "vacaciones") {
        daysUsedCorridos = calendarDays;
    } else {
        daysUsedHabiles = calculateSpecialDays(startDate, endDate);
        if (daysUsedHabiles <= 0) {
            return { error: "El período seleccionado no contiene días hábiles computables." };
        }
    }

    try {
        const txResult = await prisma.$transaction(async (tx) => {
            // Anti-IDOR multi-tenant: ADMIN solo puede cargar a empleados activos de SU organización
            const targetUser = await tx.user.findFirst({
                where:
                    caller.role === "SUPER_ADMIN"
                        ? { id: userId, isActive: true }
                        : { id: userId, organizationId: caller.organizationId, isActive: true },
                select: {
                    id: true,
                    name: true,
                    surname: true,
                    email: true,
                    organizationId: true,
                },
            });

            if (!targetUser) {
                return { ok: false as const, error: "Empleado no encontrado o inactivo en tu organización." };
            }

            if (deductBalance) {
                const updated = await tx.user.updateMany({
                    where: {
                        id: targetUser.id,
                        organizationId: targetUser.organizationId,
                        saldo_dias_corridos: { gte: daysUsedCorridos },
                        saldo_dias_habiles: { gte: daysUsedHabiles },
                    },
                    data: {
                        saldo_dias_corridos: { decrement: daysUsedCorridos },
                        saldo_dias_habiles: { decrement: daysUsedHabiles },
                    },
                });

                if (updated.count !== 1) {
                    return {
                        ok: false as const,
                        error: "Saldo insuficiente del empleado para descontar esta licencia.",
                    };
                }
            }

            const created = await tx.vacationRequest.create({
                data: {
                    userId: targetUser.id,
                    startDate,
                    endDate,
                    requestType,
                    daysUsedCorridos,
                    daysUsedHabiles,
                    status,
                    approverId: status === "APPROVED" ? caller.id : null,
                },
                select: { id: true },
            });

            return {
                ok: true as const,
                requestId: created.id,
                organizationId: targetUser.organizationId,
                employeeLabel: `${targetUser.name ?? ""} ${targetUser.surname ?? ""}`.trim() || targetUser.email,
            };
        });

        if (!txResult.ok) {
            return { error: txResult.error };
        }

        console.info("[SECURITY] Licencia cargada directamente por administrador", {
            actorId: caller.id,
            targetUserId: userId,
            requestId: txResult.requestId,
            organizationId: txResult.organizationId,
            requestType,
            status,
            deductBalance,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/history");

        const totalDays = requestType === "vacaciones" ? daysUsedCorridos : daysUsedHabiles;
        const unit = requestType === "vacaciones" ? "corridos" : "hábiles";
        return {
            success: `Licencia cargada para ${txResult.employeeLabel} (${totalDays} días ${unit}).`,
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en createAdminVacationRequestAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo cargar la licencia. Intenta nuevamente." };
    }
}

/**
 * SOLO ADMIN (solo EMPLOYEE en su propia organización) o SUPER_ADMIN (EMPLOYEE o ADMIN en cualquier organización):
 * Dar de alta directamente a un colaborador en el Directorio con datos laborales y saldos iniciales.
 * Nunca asigna contraseñas débiles/fijas: guarda hash aleatorio bcrypt(12) y envía enlace seguro de 48h (SHA-256)
 * para que el usuario cree su propia contraseña.
 */
export async function createDirectUserAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para dar de alta personal." };
    }

    const rl = await checkRateLimit(`admin-create-user:${caller.id}`, 40, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas altas en poco tiempo. Intenta nuevamente en unos minutos." };
    }

    const parsed = directUserSchema.safeParse({
        email: formData.get("email"),
        name: formData.get("name"),
        surname: formData.get("surname"),
        position: formData.get("position"),
        joinDate: formData.get("joinDate"),
        birthday: formData.get("birthday") ?? "",
        saldoCorridos: formData.get("saldoCorridos"),
        saldoHabiles: formData.get("saldoHabiles"),
        role: formData.get("role") || "EMPLOYEE",
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos del colaborador inválidos." };
    }

    const {
        email,
        name,
        surname,
        position,
        joinDate: joinDateRaw,
        birthday: birthdayRaw,
        saldoCorridos,
        saldoHabiles,
        role: requestedRole,
    } = parsed.data;

    // Anti-IDOR y principio de menor privilegio:
    // - ADMIN: siempre su propia organizationId y siempre rol EMPLOYEE.
    // - SUPER_ADMIN: puede elegir organización válida y rol EMPLOYEE o ADMIN (nunca SUPER_ADMIN).
    let targetOrgId = caller.organizationId;
    let assignedRole: "EMPLOYEE" | "ADMIN" = "EMPLOYEE";

    if (caller.role === "SUPER_ADMIN") {
        const requestedOrgId = formData.get("organizationId");
        if (!isValidUuid(requestedOrgId)) {
            return { error: "Selecciona una organización válida." };
        }
        targetOrgId = requestedOrgId;
        assignedRole = requestedRole === "ADMIN" ? "ADMIN" : "EMPLOYEE";
    }

    const domain = email.split("@")[1] || "";
    if (assignedRole === "EMPLOYEE" && !isAllowedEmailDomain(domain)) {
        return { error: "El dominio del correo no está permitido en ALLOWED_EMAIL_DOMAINS." };
    }

    const joinDate = new Date(
        joinDateRaw.length === 7 ? `${joinDateRaw}-01T12:00:00.000Z` : `${joinDateRaw}T12:00:00.000Z`
    );
    const today = new Date();
    const minJoinDate = new Date(today.getFullYear() - 60, today.getMonth(), today.getDate());
    if (Number.isNaN(joinDate.getTime()) || joinDate > today || joinDate < minJoinDate) {
        return { error: "La fecha de ingreso está fuera del rango permitido." };
    }

    let birthday: Date | null = null;
    if (birthdayRaw) {
        const parsedBirth = new Date(`${birthdayRaw}T12:00:00.000Z`);
        const minBirth = new Date(today.getFullYear() - 100, 0, 1);
        const maxBirth = new Date(today.getFullYear() - 16, today.getMonth(), today.getDate());
        if (
            Number.isNaN(parsedBirth.getTime()) ||
            parsedBirth < minBirth ||
            parsedBirth > maxBirth
        ) {
            return { error: "La fecha de nacimiento está fuera del rango válido." };
        }
        birthday = parsedBirth;
    }

    try {
        const [org, existingUser] = await Promise.all([
            prisma.organization.findUnique({
                where: { id: targetOrgId },
                select: { id: true, name: true },
            }),
            prisma.user.findUnique({
                where: { email },
                select: { id: true },
            }),
        ]);

        if (!org) {
            return { error: "Organización no encontrada." };
        }

        if (existingUser) {
            return { error: "Ya existe un usuario registrado con ese correo electrónico." };
        }

        // Generar contraseña aleatoria inaccesible + token de configuración de un solo uso (48h, hash SHA-256)
        const unguessableInitialSecret = crypto.randomBytes(32).toString("hex");
        const hashedPassword = await bcrypt.hash(unguessableInitialSecret, 12);

        const rawSetupToken = crypto.randomBytes(32).toString("hex");
        const hashedSetupToken = sha256Hex(rawSetupToken);
        const setupTokenExpiry = new Date(Date.now() + INVITE_TTL_MS);

        const createdUser = await prisma.user.create({
            data: {
                email,
                name,
                surname,
                position,
                join_date: joinDate,
                birthday,
                role: assignedRole,
                isActive: true,
                tokenVersion: 0,
                password: hashedPassword,
                resetToken: hashedSetupToken,
                resetTokenExpiry: setupTokenExpiry,
                organizationId: org.id,
                saldo_dias_corridos: saldoCorridos,
                saldo_dias_habiles: saldoHabiles,
            },
            select: { id: true },
        });

        const setupUrl = buildPasswordSetupUrl(rawSetupToken);
        let warning: string | undefined;

        try {
            const inviterName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;
            const mailRes = await sendDirectOnboardingEmail({
                email,
                token: rawSetupToken,
                role: assignedRole,
                organizationName: org.name,
                inviterName,
            });
            if (mailRes.isTest) {
                warning =
                    "Modo desarrollo (sin SMTP real): comparte manualmente este enlace para que configure su contraseña.";
            } else {
                warning =
                    "Importante: recuerda avisar al colaborador que revise también su bandeja de Spam o Correo no deseado.";
            }
        } catch (mailError) {
            console.warn(
                "[SECURITY] Usuario creado sin envío SMTP:",
                mailError instanceof Error ? mailError.name : "UnknownMailError"
            );
            warning = `${classifySmtpError(mailError)} Comparte este enlace único para que el colaborador cree su contraseña.`;
        }

        console.info("[SECURITY] Alta directa de personal ejecutada", {
            actorId: caller.id,
            targetUserId: createdUser.id,
            organizationId: org.id,
            assignedRole,
            timestamp: new Date().toISOString(),
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");

        return {
            success: `Personal dado de alta: ${name} ${surname} (${assignedRole} en ${org.name}).`,
            warning,
            devInviteUrl: setupUrl,
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en createDirectUserAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo dar de alta al colaborador. Intenta nuevamente." };
    }
}

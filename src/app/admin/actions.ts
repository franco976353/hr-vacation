"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireSuperAdmin, isValidUuid } from "@/lib/auth-guards";
import { recordAuditLog } from "@/lib/audit";
import { createNotificationsForUsers } from "@/lib/notifications";
import {
    getArgentinaCurrentYear,
    getEffectiveHolidays,
    runAnnualBalanceRenewal,
    syncArgentinaHolidaysForYear,
} from "@/lib/annual-automation";
import {
    buildInvitationUrl,
    buildPasswordSetupUrl,
    classifySmtpError,
    sendDirectOnboardingEmail,
    sendInvitationEmail,
    sendVacationStatusEmailToEmployee,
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

        await recordAuditLog({
            action: "ORGANIZATION_CREATED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: org.id,
            targetType: "Organization",
            targetId: org.id,
            summary: `Organización "${org.name}" (${org.domain}) creada.`,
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

        await recordAuditLog({
            action: "INVITATION_SENT",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: org.id,
            targetType: "Invitation",
            targetId: email,
            summary: `Invitación de ADMIN generada para ${email} (${org.name}).`,
            metadata: { role: "ADMIN", emailDelivered },
        });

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

        await recordAuditLog({
            action: "INVITATION_SENT",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: org.id,
            targetType: "Invitation",
            targetId: email,
            summary: `Invitación de EMPLOYEE generada para ${email} (${org.name}).`,
            metadata: { role: "EMPLOYEE", emailDelivered },
        });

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

    await recordAuditLog({
        action: "INVITATION_REVOKED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: caller.organizationId,
        targetType: "Invitation",
        targetId: invitationId,
        summary: "Invitación pendiente revocada manualmente.",
    });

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

    await recordAuditLog({
        action: "ROLE_CHANGED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: targetUser.organizationId,
        targetType: "User",
        targetId: targetUser.id,
        summary: `Rol actualizado a ${newRole} (sesiones previas revocadas).`,
        metadata: { newRole },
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

    await recordAuditLog({
        action: "USER_STATUS_CHANGED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: targetUser.organizationId,
        targetType: "User",
        targetId: targetUser.id,
        summary: `Cuenta de usuario ${nextActive ? "reactivada" : "desactivada"}.`,
        metadata: { isActive: nextActive },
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

    await recordAuditLog({
        action: "BALANCES_UPDATED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: caller.organizationId,
        targetType: "User",
        targetId: userId,
        summary: `Saldos editados manualmente: ${corridos} días corridos / ${habiles} días especiales.`,
        metadata: { corridos, habiles },
    });

    await createNotificationsForUsers({
        userIds: [userId],
        title: "Saldos de licencia actualizados",
        body: `Administración actualizó tus días disponibles a ${corridos} corridos y ${habiles} especiales.`,
        href: "/dashboard",
        tone: "info",
    });

    console.info("[SECURITY] Saldos actualizados por admin", {
        actorId: caller.id,
        targetUserId: userId,
        timestamp: new Date().toISOString(),
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");
}

function sanitizeFreeText(raw: unknown, maxLen = 300): string {
    if (typeof raw !== "string") return "";
    return raw
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .trim()
        .slice(0, maxLen);
}

export async function updateRequestStatus(
    requestId: string,
    status: AllowedStatus,
    rawRejectionReason?: string
) {
    const caller = await requireAdmin();

    if (!isValidUuid(requestId)) {
        throw new Error("Identificador de solicitud inválido.");
    }

    if (typeof status !== "string" || !ALLOWED_STATUSES.has(status as AllowedStatus)) {
        throw new Error("Estado de solicitud inválido.");
    }

    const cleanRejectionReason =
        status === "REJECTED" ? sanitizeFreeText(rawRejectionReason, 300) || null : null;

    const emailPayload = await prisma.$transaction(async (tx) => {
        const request = await tx.vacationRequest.findFirst({
            where:
                caller.role === "SUPER_ADMIN"
                    ? { id: requestId }
                    : { id: requestId, user: { organizationId: caller.organizationId } },
            select: {
                id: true,
                userId: true,
                status: true,
                requestType: true,
                startDate: true,
                endDate: true,
                daysUsedCorridos: true,
                daysUsedHabiles: true,
                employeeNote: true,
                user: {
                    select: {
                        email: true,
                        name: true,
                        surname: true,
                        organizationId: true,
                        organization: { select: { name: true } },
                    },
                },
            },
        });

        if (!request) {
            throw new Error("Solicitud no encontrada.");
        }

        if (request.status === "CANCELLED") {
            throw new Error("Esta solicitud fue cancelada por el colaborador y no puede modificarse.");
        }

        if (request.status === status) {
            return null;
        }

        // Si se reactiva una solicitud previamente REJECTED, validar que no choque con otra solicitud activa
        if (status !== "REJECTED" && request.status === "REJECTED") {
            const y = request.startDate.getUTCFullYear();
            const m = String(request.startDate.getUTCMonth() + 1).padStart(2, "0");
            const d = String(request.startDate.getUTCDate()).padStart(2, "0");
            const ey = request.endDate.getUTCFullYear();
            const em = String(request.endDate.getUTCMonth() + 1).padStart(2, "0");
            const ed = String(request.endDate.getUTCDate()).padStart(2, "0");

            const overlap = await tx.vacationRequest.findFirst({
                where: {
                    id: { not: request.id },
                    userId: request.userId,
                    status: { in: ["PENDING", "APPROVED"] },
                    startDate: { lte: new Date(`${ey}-${em}-${ed}T23:59:59.999Z`) },
                    endDate: { gte: new Date(`${y}-${m}-${d}T00:00:00.000Z`) },
                },
                select: { id: true },
            });

            if (overlap) {
                throw new Error(
                    "El colaborador ya tiene otra solicitud pendiente o aprobada en esas fechas."
                );
            }
        }

        const updatedReq = await tx.vacationRequest.updateMany({
            where: {
                id: request.id,
                status: request.status,
            },
            data: {
                status,
                approverId: caller.id,
                rejectionReason: cleanRejectionReason,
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

        return {
            employeeUserId: request.userId,
            employeeEmail: request.user.email,
            employeeName:
                `${request.user.name ?? ""} ${request.user.surname ?? ""}`.trim() ||
                request.user.email,
            organizationName: request.user.organization.name,
            requestType: request.requestType,
            startDate: request.startDate,
            endDate: request.endDate,
            daysCount:
                request.requestType === "vacaciones"
                    ? request.daysUsedCorridos
                    : request.daysUsedHabiles,
            employeeNote: request.employeeNote,
        };
    });

    await recordAuditLog({
        action: status === "APPROVED" ? "REQUEST_APPROVED" : "REQUEST_REJECTED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: caller.organizationId,
        targetType: "VacationRequest",
        targetId: requestId,
        summary:
            status === "APPROVED"
                ? `Solicitud aprobada${emailPayload ? ` para ${emailPayload.employeeName}` : ""}.`
                : `Solicitud rechazada${emailPayload ? ` para ${emailPayload.employeeName}` : ""}${cleanRejectionReason ? ` (${cleanRejectionReason})` : ""}.`,
        metadata: { status, hasRejectionReason: Boolean(cleanRejectionReason) },
    });

    console.info("[SECURITY] Estado de solicitud actualizado", {
        actorId: caller.id,
        requestId,
        status,
        timestamp: new Date().toISOString(),
    });

    if (emailPayload && (status === "APPROVED" || status === "REJECTED")) {
        const periodStr = `${emailPayload.startDate.toLocaleDateString("es-AR", { timeZone: "UTC" })} al ${emailPayload.endDate.toLocaleDateString("es-AR", { timeZone: "UTC" })}`;
        await createNotificationsForUsers({
            userIds: [emailPayload.employeeUserId],
            title:
                status === "APPROVED"
                    ? "Tu solicitud fue aprobada"
                    : "Tu solicitud fue rechazada",
            body:
                status === "APPROVED"
                    ? `Período autorizado: ${periodStr}. Haz clic para ver tu constancia oficial.`
                    : `Período ${periodStr} rechazado (días reintegrados).${cleanRejectionReason ? ` Motivo: ${cleanRejectionReason}` : ""}`,
            href:
                status === "APPROVED"
                    ? `/requests/${requestId}/constancia`
                    : "/dashboard/history",
            tone: status === "APPROVED" ? "success" : "danger",
        });

        const reviewerName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;
        try {
            await sendVacationStatusEmailToEmployee({
                requestId,
                employeeEmail: emailPayload.employeeEmail,
                employeeName: emailPayload.employeeName,
                organizationName: emailPayload.organizationName,
                requestType: emailPayload.requestType,
                startDate: emailPayload.startDate,
                endDate: emailPayload.endDate,
                daysCount: emailPayload.daysCount,
                status,
                reviewerName,
                rejectionReason: cleanRejectionReason,
                employeeNote: emailPayload.employeeNote,
            });
        } catch (mailError) {
            console.warn(
                "[SECURITY] Estado actualizado pero falló el correo al colaborador:",
                mailError instanceof Error ? mailError.name : "UnknownMailError"
            );
        }
    }

    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
}

export async function rejectVacationRequestWithReasonAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    const requestId = formData.get("requestId");
    const reason = formData.get("rejectionReason");

    if (typeof requestId !== "string" || !isValidUuid(requestId)) {
        return { error: "Identificador de solicitud inválido." };
    }

    try {
        await updateRequestStatus(
            requestId,
            "REJECTED",
            typeof reason === "string" ? reason : undefined
        );
        return { success: "Solicitud rechazada, saldo reintegrado y notificación enviada por correo." };
    } catch (error) {
        return {
            error:
                error instanceof Error
                    ? error.message
                    : "No se pudo rechazar la solicitud. Intenta nuevamente.",
        };
    }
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
    const employeeNote = sanitizeFreeText(formData.get("employeeNote"), 300) || null;
    const { userId, requestType, startDate: startStr, endDate: endStr, status } = parsed.data;

    // Parsear fechas en horario local consistente (mediodía UTC evita corrimiento por zona horaria)
    const startDate = new Date(`${startStr}T12:00:00.000Z`);
    const endDate = new Date(`${endStr}T12:00:00.000Z`);
    const startDayBound = new Date(`${startStr}T00:00:00.000Z`);
    const endDayBound = new Date(`${endStr}T23:59:59.999Z`);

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
        const { dateKeys } = await getEffectiveHolidays({
            organizationId: caller.role === "SUPER_ADMIN" ? null : caller.organizationId,
            years: [startDate.getUTCFullYear(), endDate.getUTCFullYear()],
        });
        daysUsedHabiles = calculateSpecialDays(startDate, endDate, dateKeys);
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
                    organization: { select: { name: true } },
                },
            });

            if (!targetUser) {
                return { ok: false as const, error: "Empleado no encontrado o inactivo en tu organización." };
            }

            // Anti-solapamiento: verificar que el colaborador no tenga ya una solicitud activa en esas fechas
            const overlapping = await tx.vacationRequest.findFirst({
                where: {
                    userId: targetUser.id,
                    status: { in: ["PENDING", "APPROVED"] },
                    startDate: { lte: endDayBound },
                    endDate: { gte: startDayBound },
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
                return {
                    ok: false as const,
                    error: `El colaborador ya tiene una solicitud ${overlapping.status === "APPROVED" ? "aprobada" : "pendiente"} superpuesta (${fromStr} – ${toStr}).`,
                };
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
                    employeeNote,
                    status,
                    approverId: status === "APPROVED" ? caller.id : null,
                },
                select: { id: true },
            });

            return {
                ok: true as const,
                requestId: created.id,
                organizationId: targetUser.organizationId,
                organizationName: targetUser.organization.name,
                employeeEmail: targetUser.email,
                employeeLabel: `${targetUser.name ?? ""} ${targetUser.surname ?? ""}`.trim() || targetUser.email,
            };
        });

        if (!txResult.ok) {
            return { error: txResult.error };
        }

        await recordAuditLog({
            action: "ADMIN_REQUEST_CREATED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: txResult.organizationId,
            targetType: "VacationRequest",
            targetId: txResult.requestId,
            summary: `Licencia cargada directamente a ${txResult.employeeLabel} (${requestType}, ${status}).`,
            metadata: { requestType, status, deductBalance, daysUsedCorridos, daysUsedHabiles },
        });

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

        const totalDays = requestType === "vacaciones" ? daysUsedCorridos : daysUsedHabiles;
        const periodStr = `${startDate.toLocaleDateString("es-AR", { timeZone: "UTC" })} al ${endDate.toLocaleDateString("es-AR", { timeZone: "UTC" })}`;

        await createNotificationsForUsers({
            userIds: [userId],
            title:
                status === "APPROVED"
                    ? "Licencia registrada y aprobada"
                    : "Licencia registrada por administración",
            body: `Período ${periodStr} (${totalDays} días).`,
            href:
                status === "APPROVED"
                    ? `/requests/${txResult.requestId}/constancia`
                    : "/dashboard/history",
            tone: status === "APPROVED" ? "success" : "info",
        });

        if (status === "APPROVED") {
            const reviewerName = `${caller.name ?? ""} ${caller.surname ?? ""}`.trim() || caller.email;
            try {
                await sendVacationStatusEmailToEmployee({
                    requestId: txResult.requestId,
                    employeeEmail: txResult.employeeEmail,
                    employeeName: txResult.employeeLabel,
                    organizationName: txResult.organizationName,
                    requestType,
                    startDate,
                    endDate,
                    daysCount: totalDays,
                    status: "APPROVED",
                    reviewerName,
                    employeeNote,
                });
            } catch (mailError) {
                console.warn(
                    "[SECURITY] Licencia cargada pero falló correo al empleado:",
                    mailError instanceof Error ? mailError.name : "UnknownMailError"
                );
            }
        }

        revalidatePath("/admin");
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/history");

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
                lastBalanceRenewalYear: getArgentinaCurrentYear(),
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

        await recordAuditLog({
            action: "USER_CREATED_DIRECT",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: org.id,
            targetType: "User",
            targetId: createdUser.id,
            summary: `Alta directa de ${name} ${surname} (${email}) con rol ${assignedRole} en ${org.name}.`,
            metadata: { assignedRole, saldoCorridos, saldoHabiles },
        });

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

export async function syncYearHolidaysAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para sincronizar feriados." };
    }

    const rl = await checkRateLimit(`sync-holidays:${caller.id}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas sincronizaciones seguidas. Intenta en unos minutos." };
    }

    const yearNum = Number(formData.get("year"));
    if (!Number.isInteger(yearNum) || yearNum < 2024 || yearNum > 2040) {
        return { error: "Selecciona un año válido entre 2024 y 2040." };
    }

    try {
        const res = await syncArgentinaHolidaysForYear(yearNum, {
            force: true,
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
        });
        revalidatePath("/admin");
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/request");
        return {
            success: `Feriados oficiales de Argentina ${res.year} actualizados (${res.count} fechas desde ${res.source}).`,
        };
    } catch {
        return { error: "No se pudieron sincronizar los feriados del año solicitado." };
    }
}

export async function addCustomHolidayAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para cargar feriados." };
    }

    const dateStr = String(formData.get("date") ?? "").trim();
    const description = sanitizeFreeText(formData.get("description"), 140);
    const scope = String(formData.get("scope") ?? "org");

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { error: "Selecciona una fecha válida." };
    }
    if (description.length < 3) {
        return { error: "Ingresa una descripción de al menos 3 caracteres." };
    }

    const parsedDate = new Date(`${dateStr}T12:00:00.000Z`);
    const year = parsedDate.getUTCFullYear();
    if (Number.isNaN(parsedDate.getTime()) || year < 2024 || year > 2040) {
        return { error: "La fecha ingresada está fuera del rango permitido (2024-2040)." };
    }

    // Anti-IDOR: un ADMIN solo puede crear días no laborables para SU organización.
    // Solo un SUPER_ADMIN puede crear un feriado global (organizationId = null) o elegir otra organización.
    let targetOrgId: string | null = caller.organizationId;
    if (caller.role === "SUPER_ADMIN") {
        if (scope === "global") {
            targetOrgId = null;
        } else if (isValidUuid(scope)) {
            targetOrgId = scope;
        }
    }

    try {
        const duplicate = await prisma.holiday.findFirst({
            where: {
                dateKey: dateStr,
                organizationId: targetOrgId,
            },
            select: { id: true },
        });
        if (duplicate) {
            return { error: "Ya existe un feriado o día no laborable registrado en esa fecha." };
        }

        const created = await prisma.holiday.create({
            data: {
                dateKey: dateStr,
                year,
                date: parsedDate,
                description,
                kind: targetOrgId ? "empresa" : "no_laborable",
                source: "manual",
                organizationId: targetOrgId,
            },
            select: { id: true },
        });

        await recordAuditLog({
            action: "HOLIDAY_CREATED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: targetOrgId ?? caller.organizationId,
            targetType: "Holiday",
            targetId: created.id,
            summary: `Día no laborable "${description}" (${dateStr}) agregado (${targetOrgId ? "organización" : "global"}).`,
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/request");
        return { success: `Feriado / día no laborable "${description}" registrado.` };
    } catch {
        return { error: "No se pudo guardar el feriado." };
    }
}

export async function deleteHolidayAction(holidayId: string) {
    const caller = await requireAdmin();
    if (!isValidUuid(holidayId)) {
        throw new Error("Identificador de feriado inválido.");
    }

    const holiday = await prisma.holiday.findUnique({
        where: { id: holidayId },
        select: {
            id: true,
            dateKey: true,
            description: true,
            organizationId: true,
        },
    });

    if (!holiday) {
        throw new Error("Feriado no encontrado.");
    }

    // Anti-IDOR: ADMIN solo puede eliminar días no laborables propios de su organización (nunca feriados nacionales ni de otra empresa)
    if (
        caller.role !== "SUPER_ADMIN" &&
        (!holiday.organizationId || holiday.organizationId !== caller.organizationId)
    ) {
        throw new Error("Solo puedes eliminar días no laborables propios de tu organización.");
    }

    await prisma.holiday.delete({ where: { id: holiday.id } });

    await recordAuditLog({
        action: "HOLIDAY_DELETED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: holiday.organizationId ?? caller.organizationId,
        targetType: "Holiday",
        targetId: holiday.id,
        summary: `Feriado "${holiday.description}" (${holiday.dateKey}) eliminado.`,
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/request");
}

export async function triggerAnnualRenewalAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para ejecutar la renovación anual." };
    }

    const rl = await checkRateLimit(`annual-renewal:${caller.id}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas ejecuciones en poco tiempo. Intenta en unos minutos." };
    }

    const targetYear = Number(formData.get("targetYear"));
    const forceRecalculate = formData.get("forceRecalculate") === "true";

    if (!Number.isInteger(targetYear) || targetYear < 2026 || targetYear > 2040) {
        return { error: "Selecciona un año de período válido (2026-2040)." };
    }

    // Anti-IDOR: ADMIN siempre opera sobre SU organización; SUPER_ADMIN puede elegir una organización o "ALL"
    let targetOrgId: string | undefined = caller.organizationId;
    if (caller.role === "SUPER_ADMIN") {
        const rawOrg = String(formData.get("organizationId") ?? "");
        if (rawOrg === "ALL") {
            targetOrgId = undefined;
        } else if (isValidUuid(rawOrg)) {
            targetOrgId = rawOrg;
        } else {
            return { error: "Selecciona una organización válida." };
        }
    }

    try {
        // Asegurar que los feriados del año objetivo también queden sincronizados
        await syncArgentinaHolidaysForYear(targetYear, {
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
        });

        const res = await runAnnualBalanceRenewal({
            targetYear,
            organizationId: targetOrgId,
            forceRecalculate,
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");

        if (res.updatedCount === 0) {
            return {
                success: `Todos los colaboradores seleccionados ya tenían acreditado el período ${targetYear}. (Marca "Forzar recálculo" si deseas sobrescribir los saldos actuales con el cálculo LCT ${targetYear}).`,
            };
        }

        return {
            success: `Período anual ${targetYear} acreditado con éxito para ${res.updatedCount} colaborador(es) según antigüedad LCT.`,
        };
    } catch {
        return { error: "Ocurrió un error al ejecutar la renovación anual." };
    }
}

export async function toggleOrgAutoRenewAction(organizationId: string, enabled: boolean) {
    const caller = await requireAdmin();

    if (!isValidUuid(organizationId)) {
        throw new Error("Organización inválida.");
    }

    if (caller.role !== "SUPER_ADMIN" && organizationId !== caller.organizationId) {
        throw new Error("No tienes permisos sobre otra organización.");
    }

    const updated = await prisma.organization.update({
        where: { id: organizationId },
        data: { autoRenewBalances: Boolean(enabled) },
        select: { id: true, name: true, autoRenewBalances: true },
    });

    await recordAuditLog({
        action: "ORG_AUTO_RENEW_TOGGLED",
        actorId: caller.id,
        actorEmail: caller.email,
        actorRole: caller.role,
        organizationId: updated.id,
        targetType: "Organization",
        targetId: updated.id,
        summary: `Renovación anual automática ${updated.autoRenewBalances ? "activada" : "pausada"} en ${updated.name}.`,
    });

    revalidatePath("/admin");
}

const updateUserProfileSchema = z.object({
    userId: z.string().uuid("Identificador de colaborador inválido."),
    name: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "Máximo 80 caracteres."),
    surname: z.string().trim().min(1, "El apellido es obligatorio.").max(80, "Máximo 80 caracteres."),
    position: z.string().trim().min(1, "El cargo o puesto es obligatorio.").max(100, "Máximo 100 caracteres."),
    joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha de ingreso válida."),
    birthday: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de nacimiento inválida.")
        .optional()
        .or(z.literal("")),
    organizationId: z.string().uuid().optional().or(z.literal("")),
});

/**
 * SOLO ADMIN (su propia organización, sobre colaboradores EMPLOYEE o su propio legajo)
 * o SUPER_ADMIN (alcance global, incluyendo reasignación de organización):
 * Actualiza los datos laborales del legajo sin exponer ni alterar credenciales ni roles.
 */
export async function updateUserProfileAction(
    _prevState: ActionFeedback,
    formData: FormData
): Promise<ActionFeedback> {
    let caller;
    try {
        caller = await requireAdmin();
    } catch {
        return { error: "No tienes permisos para editar legajos." };
    }

    const rl = await checkRateLimit(`update-user-profile:${caller.id}`, 40, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas modificaciones en poco tiempo. Intenta en unos minutos." };
    }

    const parsed = updateUserProfileSchema.safeParse({
        userId: formData.get("userId"),
        name: formData.get("name"),
        surname: formData.get("surname"),
        position: formData.get("position"),
        joinDate: formData.get("joinDate"),
        birthday: formData.get("birthday") ?? "",
        organizationId: formData.get("organizationId") ?? "",
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos del legajo inválidos." };
    }

    const { userId, name, surname, position, joinDate, birthday, organizationId } = parsed.data;

    const joinDt = new Date(`${joinDate}T12:00:00.000Z`);
    if (Number.isNaN(joinDt.getTime()) || joinDt.getUTCFullYear() < 1950 || joinDt.getUTCFullYear() > 2100) {
        return { error: "La fecha de ingreso está fuera del rango válido." };
    }

    let birthdayDt: Date | null = null;
    if (birthday) {
        birthdayDt = new Date(`${birthday}T12:00:00.000Z`);
        if (
            Number.isNaN(birthdayDt.getTime()) ||
            birthdayDt.getUTCFullYear() < 1930 ||
            birthdayDt.getTime() > Date.now()
        ) {
            return { error: "La fecha de nacimiento ingresada no es válida." };
        }
    }

    try {
        const targetUser = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                email: true,
                role: true,
                organizationId: true,
                organization: { select: { name: true } },
            },
        });

        if (!targetUser) {
            return { error: "Colaborador no encontrado." };
        }

        // Protección estricta Anti-IDOR + Separación de privilegios RBAC
        if (caller.role !== "SUPER_ADMIN") {
            if (targetUser.organizationId !== caller.organizationId) {
                await recordAuditLog({
                    action: "PROFILE_UPDATE_DENIED",
                    actorId: caller.id,
                    actorEmail: caller.email,
                    actorRole: caller.role,
                    organizationId: caller.organizationId,
                    targetType: "User",
                    targetId: targetUser.id,
                    summary: "Intento bloqueado de edición de legajo fuera de la organización del administrador.",
                });
                return { error: "No tienes permisos sobre colaboradores de otra organización." };
            }

            if (targetUser.role !== "EMPLOYEE" && targetUser.id !== caller.id) {
                return { error: "Solo un Super Administrador puede editar el legajo de otro administrador." };
            }
        }

        let nextOrgId = targetUser.organizationId;
        if (caller.role === "SUPER_ADMIN" && organizationId && organizationId !== targetUser.organizationId) {
            const orgExists = await prisma.organization.findUnique({
                where: { id: organizationId },
                select: { id: true },
            });
            if (!orgExists) {
                return { error: "La organización seleccionada no existe." };
            }
            nextOrgId = orgExists.id;
        }

        await prisma.user.update({
            where: { id: targetUser.id },
            data: {
                name,
                surname,
                position,
                join_date: joinDt,
                birthday: birthdayDt,
                organizationId: nextOrgId,
            },
        });

        await recordAuditLog({
            action: "USER_PROFILE_UPDATED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: nextOrgId,
            targetType: "User",
            targetId: targetUser.id,
            summary: `Legajo actualizado para ${name} ${surname} (${targetUser.email}) · Puesto: ${position}.`,
            metadata: {
                joinDate,
                hasBirthday: Boolean(birthdayDt),
                orgChanged: nextOrgId !== targetUser.organizationId,
            },
        });

        revalidatePath("/admin");
        revalidatePath("/dashboard");

        return {
            success: `Legajo de ${name} ${surname} actualizado correctamente.`,
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en updateUserProfileAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo actualizar el legajo. Intenta nuevamente." };
    }
}

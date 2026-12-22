"use server";

import { signIn } from "@/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import crypto from "crypto";
import { z } from "zod";
import { sendPasswordResetEmail } from "@/lib/mail";
import { requireAuth } from "@/lib/auth-guards";
import { recordAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/turnstile";

const BCRYPT_ROUNDS = 12;

const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .email("Ingresa un correo electrónico válido.")
    .max(254, "Correo electrónico demasiado largo.");

const passwordSchema = z
    .string()
    .min(12, "La contraseña debe tener al menos 12 caracteres.")
    .max(128, "La contraseña no puede superar 128 caracteres.")
    .regex(/[a-z]/, "La contraseña debe incluir al menos una letra minúscula.")
    .regex(/[A-Z]/, "La contraseña debe incluir al menos una letra mayúscula.")
    .regex(/\d/, "La contraseña debe incluir al menos un número.");

const acceptInviteSchema = z.object({
    token: z.string().trim().regex(/^[a-f0-9]{64}$/i, "Enlace de invitación inválido."),
    name: z.string().trim().min(1, "El nombre es obligatorio.").max(80),
    surname: z.string().trim().min(1, "El apellido es obligatorio.").max(80),
    password: passwordSchema,
});

function sha256Hex(raw: string): string {
    return crypto.createHash("sha256").update(raw).digest("hex");
}

export async function loginAction(formData: FormData) {
    const ip = await getClientIp();

    // Rate limiting por IP en login: máx 10 intentos por 15 minutos
    const ipLimit = await checkRateLimit(`login:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
        return {
            error: `Demasiados intentos. Intenta nuevamente en ${Math.ceil(ipLimit.retryAfterSec / 60)} minuto(s).`,
        };
    }

    const turnstile = await verifyTurnstileToken(formData.get("cf-turnstile-response"), ip);
    if (!turnstile.ok) {
        return { error: turnstile.error || "Verificación anti-bot fallida." };
    }

    const parsedEmail = emailSchema.safeParse(formData.get("email"));
    const rawPassword = formData.get("password");

    if (!parsedEmail.success || typeof rawPassword !== "string" || !rawPassword || rawPassword.length > 128) {
        return { error: "Credenciales inválidas." };
    }

    const email = parsedEmail.data;

    // Rate limiting adicional por cuenta (15 intentos / 15 min)
    const acctLimit = await checkRateLimit(`login:email:${sha256Hex(email)}`, 15, 15 * 60 * 1000);
    if (!acctLimit.allowed) {
        return {
            error: "Demasiados intentos para esta cuenta. Intenta más tarde.",
        };
    }

    // Verificar si la cuenta está bloqueada temporalmente (sin revelar si existe)
    const accountState = await prisma.user.findUnique({
        where: { email },
        select: { lockoutUntil: true },
    });
    if (accountState?.lockoutUntil && accountState.lockoutUntil > new Date()) {
        return {
            error: "Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta más tarde.",
        };
    }

    try {
        await signIn("credentials", {
            email,
            password: rawPassword,
            redirect: false,
        });
        return { success: true };
    } catch (error) {
        if (error instanceof AuthError) {
            switch (error.type) {
                case "CredentialsSignin":
                    return { error: "Credenciales inválidas." };
                default:
                    return { error: "Ocurrió un error al iniciar sesión." };
            }
        }
        throw error;
    }
}

/**
 * El autoregistro público está deshabilitado por diseño (solo acceso por invitación).
 */
export async function registerAction() {
    return {
        error: "El registro público está deshabilitado. Solicita una invitación a tu administrador.",
    };
}

export async function acceptInvitationAction(formData: FormData) {
    const ip = await getClientIp();

    const ipLimit = await checkRateLimit(`accept-invite:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
        return { error: "Demasiados intentos. Intenta nuevamente en unos minutos." };
    }

    const turnstile = await verifyTurnstileToken(formData.get("cf-turnstile-response"), ip);
    if (!turnstile.ok) {
        return { error: turnstile.error || "Verificación anti-bot fallida." };
    }

    const parsed = acceptInviteSchema.safeParse({
        token: formData.get("token"),
        name: formData.get("name"),
        surname: formData.get("surname"),
        password: formData.get("password"),
    });

    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || "Datos inválidos." };
    }

    const { token, name, surname, password } = parsed.data;
    const tokenHash = sha256Hex(token);
    const now = new Date();

    try {
        const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

        const result = await prisma.$transaction(async (tx) => {
            const invitation = await tx.invitation.findFirst({
                where: {
                    tokenHash,
                    usedAt: null,
                    revokedAt: null,
                    expiresAt: { gt: now },
                },
                select: {
                    id: true,
                    email: true,
                    role: true,
                    organizationId: true,
                    presetPosition: true,
                },
            });

            if (!invitation) {
                return { ok: false as const, error: "La invitación es inválida, fue revocada o ha expirado." };
            }

            // Defensa adicional: una invitación jamás puede otorgar SUPER_ADMIN
            const assignedRole = invitation.role === "ADMIN" ? "ADMIN" : "EMPLOYEE";

            const existingUser = await tx.user.findUnique({
                where: { email: invitation.email },
                select: { id: true },
            });
            if (existingUser) {
                return { ok: false as const, error: "Esta cuenta ya se encuentra activa. Inicia sesión." };
            }

            // Marcar atómicamente como usada (previene doble uso por race condition)
            const claimed = await tx.invitation.updateMany({
                where: {
                    id: invitation.id,
                    usedAt: null,
                    revokedAt: null,
                },
                data: { usedAt: now },
            });

            if (claimed.count !== 1) {
                return { ok: false as const, error: "Esta invitación ya fue utilizada." };
            }

            const createdUser = await tx.user.create({
                data: {
                    email: invitation.email,
                    name,
                    surname,
                    position: invitation.presetPosition,
                    password: hashedPassword,
                    role: assignedRole,
                    isActive: true,
                    tokenVersion: 0,
                    organizationId: invitation.organizationId,
                },
                select: { id: true, role: true, organizationId: true },
            });

            return { ok: true as const, user: createdUser };
        });

        if (!result.ok) {
            return { error: result.error };
        }

        console.info("[SECURITY] Invitación aceptada y cuenta activada", {
            userId: result.user.id,
            role: result.user.role,
            organizationId: result.user.organizationId,
            timestamp: new Date().toISOString(),
        });

        return { success: "Cuenta activada correctamente. Ya puedes iniciar sesión." };
    } catch (error) {
        console.error(
            "[SECURITY] Error en acceptInvitationAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo activar tu cuenta. Intenta nuevamente." };
    }
}

export async function forgotPasswordAction(formData: FormData) {
    const ip = await getClientIp();

    const ipLimit = await checkRateLimit(`forgot:ip:${ip}`, 5, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
        return { error: "Demasiadas solicitudes. Intenta nuevamente en unos minutos." };
    }

    const turnstile = await verifyTurnstileToken(formData.get("cf-turnstile-response"), ip);
    if (!turnstile.ok) {
        return { error: turnstile.error || "Verificación anti-bot fallida." };
    }

    const parsedEmail = emailSchema.safeParse(formData.get("email"));
    if (!parsedEmail.success) {
        return { error: "Se requiere un email válido." };
    }

    const email = parsedEmail.data;
    const genericSuccess =
        "Si el correo está en nuestro sistema, te enviaremos un enlace para restablecer la contraseña. Revisa tu bandeja de entrada y también la carpeta de Spam o Correo no deseado.";

    const emailLimit = await checkRateLimit(`forgot:email:${sha256Hex(email)}`, 3, 15 * 60 * 1000);
    if (!emailLimit.allowed) {
        return { success: genericSuccess };
    }

    try {
        const user = await prisma.user.findUnique({
            where: { email },
            select: { id: true, email: true, isActive: true },
        });
        if (!user || !user.isActive) {
            return { success: genericSuccess };
        }

        const rawToken = crypto.randomBytes(32).toString("hex");
        const hashedToken = sha256Hex(rawToken);
        const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hora

        await prisma.user.update({
            where: { id: user.id },
            data: {
                resetToken: hashedToken,
                resetTokenExpiry,
            },
        });

        await sendPasswordResetEmail(user.email, rawToken);

        return { success: genericSuccess };
    } catch (error) {
        console.error(
            "[SECURITY] Error en forgotPasswordAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "Hubo un problema al procesar la solicitud." };
    }
}

export async function resetPasswordAction(formData: FormData) {
    const ip = await getClientIp();

    const ipLimit = await checkRateLimit(`reset:ip:${ip}`, 10, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
        return { error: "Demasiados intentos. Intenta nuevamente más tarde." };
    }

    const turnstile = await verifyTurnstileToken(formData.get("cf-turnstile-response"), ip);
    if (!turnstile.ok) {
        return { error: turnstile.error || "Verificación anti-bot fallida." };
    }

    const rawToken = formData.get("token");
    const rawPassword = formData.get("password");

    if (typeof rawToken !== "string" || !/^[a-f0-9]{64}$/i.test(rawToken.trim())) {
        return { error: "El token es inválido o ha expirado." };
    }

    const parsedPassword = passwordSchema.safeParse(rawPassword);
    if (!parsedPassword.success) {
        return { error: parsedPassword.error.issues[0]?.message || "Contraseña inválida." };
    }

    try {
        const hashedToken = sha256Hex(rawToken.trim());

        const user = await prisma.user.findFirst({
            where: {
                resetToken: hashedToken,
                resetTokenExpiry: { gte: new Date() },
                isActive: true,
            },
            select: { id: true },
        });

        if (!user) {
            return { error: "El token es inválido o ha expirado." };
        }

        const hashedPassword = await bcrypt.hash(parsedPassword.data, BCRYPT_ROUNDS);

        // Revocación inmediata de todas las sesiones anteriores incrementando tokenVersion
        await prisma.user.update({
            where: { id: user.id },
            data: {
                password: hashedPassword,
                resetToken: null,
                resetTokenExpiry: null,
                failedLoginAttempts: 0,
                lockoutUntil: null,
                tokenVersion: { increment: 1 },
            },
        });

        await recordAuditLog({
            action: "PASSWORD_RESET",
            actorId: user.id,
            targetType: "User",
            targetId: user.id,
            summary: "Contraseña restablecida mediante enlace seguro y sesiones previas revocadas.",
            ipAddress: ip,
        });

        console.info("[SECURITY] Contraseña restablecida y sesiones previas revocadas", {
            userId: user.id,
            timestamp: new Date().toISOString(),
        });

        return { success: "Tu contraseña ha sido restablecida con éxito." };
    } catch (error) {
        console.error(
            "[SECURITY] Error en resetPasswordAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "Ocurrió un error al restablecer la contraseña." };
    }
}

export interface ChangePasswordFeedback {
    error?: string;
    success?: string;
}

export async function changeOwnPasswordAction(
    _prevState: ChangePasswordFeedback,
    formData: FormData
): Promise<ChangePasswordFeedback> {
    let caller;
    try {
        caller = await requireAuth();
    } catch {
        return { error: "Tu sesión expiró. Vuelve a iniciar sesión." };
    }

    const ip = await getClientIp();
    const rl = await checkRateLimit(`change-pwd:${caller.id}`, 8, 15 * 60 * 1000);
    if (!rl.allowed) {
        return {
            error: "Demasiados intentos de cambio de contraseña. Intenta nuevamente en unos minutos.",
        };
    }

    const currentPassword = formData.get("currentPassword");
    const newPassword = formData.get("newPassword");

    if (
        typeof currentPassword !== "string" ||
        !currentPassword ||
        currentPassword.length > 128 ||
        typeof newPassword !== "string"
    ) {
        return { error: "Completa tu contraseña actual y la nueva contraseña." };
    }

    const parsedNew = passwordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
        return { error: parsedNew.error.issues[0]?.message || "La nueva contraseña no es válida." };
    }

    if (currentPassword === parsedNew.data) {
        return { error: "La nueva contraseña debe ser diferente a la contraseña actual." };
    }

    try {
        const dbUser = await prisma.user.findUnique({
            where: { id: caller.id },
            select: {
                id: true,
                email: true,
                password: true,
                isActive: true,
                organizationId: true,
            },
        });

        if (!dbUser || !dbUser.isActive) {
            return { error: "Cuenta no disponible." };
        }

        const matches = await bcrypt.compare(currentPassword, dbUser.password);
        if (!matches) {
            await recordAuditLog({
                action: "PASSWORD_CHANGE_FAILED",
                actorId: caller.id,
                actorEmail: caller.email,
                actorRole: caller.role,
                organizationId: caller.organizationId,
                targetType: "User",
                targetId: caller.id,
                summary: "Intento fallido de cambio de contraseña en perfil (clave actual incorrecta).",
                ipAddress: ip,
            });
            return { error: "La contraseña actual ingresada es incorrecta." };
        }

        const hashedPassword = await bcrypt.hash(parsedNew.data, BCRYPT_ROUNDS);

        await prisma.user.update({
            where: { id: dbUser.id },
            data: {
                password: hashedPassword,
                resetToken: null,
                resetTokenExpiry: null,
                failedLoginAttempts: 0,
                lockoutUntil: null,
                tokenVersion: { increment: 1 },
            },
        });

        await recordAuditLog({
            action: "PASSWORD_CHANGED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: caller.organizationId,
            targetType: "User",
            targetId: caller.id,
            summary: "El usuario actualizó su contraseña desde su perfil y revocó sesiones en otros dispositivos.",
            ipAddress: ip,
        });

        // Renovar inmediatamente el JWT de la sesión actual con el nuevo tokenVersion
        try {
            await signIn("credentials", {
                email: dbUser.email,
                password: parsedNew.data,
                redirect: false,
            });
        } catch {
            // Si el re-sign falla silenciosamente en algún contexto, la clave ya fue actualizada
        }

        return {
            success: "Contraseña actualizada con éxito. Se cerraron las sesiones abiertas en otros dispositivos.",
        };
    } catch (error) {
        console.error(
            "[SECURITY] Error en changeOwnPasswordAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo actualizar la contraseña. Intenta nuevamente." };
    }
}

import nodemailer from "nodemailer";

let cachedEtherealAccount: { user: string; pass: string } | null = null;

function cleanEnvValue(val: string | undefined): string {
    return (val ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

export function getAppBaseUrl(): string {
    const rawUrl = cleanEnvValue(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL);

    if (process.env.NODE_ENV === "production") {
        if (rawUrl) {
            if (rawUrl.startsWith("https://")) {
                return rawUrl.replace(/\/+$/, "");
            }
            // Si en Vercel se cargó el dominio sin esquema (ej: hr-vacation.vercel.app), normalizar a https://
            if (!rawUrl.includes("://")) {
                return `https://${rawUrl.replace(/\/+$/, "")}`;
            }
        }
        if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
            return `https://${cleanEnvValue(process.env.VERCEL_PROJECT_PRODUCTION_URL).replace(/\/+$/, "")}`;
        }
        throw new Error(
            "Configuración insegura: APP_URL debe estar definida con https:// en producción."
        );
    }

    if (!rawUrl) return "http://localhost:3000";
    if (!rawUrl.includes("://")) return `http://${rawUrl.replace(/\/+$/, "")}`;
    return rawUrl.replace(/\/+$/, "");
}

export function buildInvitationUrl(token: string): string {
    return `${getAppBaseUrl()}/invite?token=${encodeURIComponent(token)}`;
}

export function buildPasswordSetupUrl(token: string): string {
    return `${getAppBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
}

export function isSmtpConfigured(): boolean {
    return Boolean(
        cleanEnvValue(process.env.EMAIL_SERVER_HOST) &&
            cleanEnvValue(process.env.EMAIL_SERVER_USER) &&
            cleanEnvValue(process.env.EMAIL_SERVER_PASSWORD)
    );
}

export function classifySmtpError(err: unknown): string {
    const code =
        typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code ?? "")
            : "";
    const responseCode =
        typeof err === "object" && err !== null && "responseCode" in err
            ? Number((err as { responseCode?: unknown }).responseCode ?? 0)
            : 0;
    const msg = err instanceof Error ? err.message : "";

    if (msg === "SMTP_NOT_CONFIGURED") {
        return "Variables SMTP no configuradas en este entorno.";
    }
    if (code === "EAUTH" || responseCode === 535 || responseCode === 534) {
        return "Autenticación SMTP rechazada (535): revisa EMAIL_SERVER_USER y EMAIL_SERVER_PASSWORD (en Gmail debes usar una Contraseña de Aplicación de 16 letras, no tu clave normal).";
    }
    if (code === "EENVELOPE" || responseCode === 550 || responseCode === 553) {
        return "El proveedor SMTP rechazó el remitente EMAIL_FROM (debe coincidir con tu cuenta o dominio verificado).";
    }
    if (
        code === "ESOCKET" ||
        code === "ECONNECTION" ||
        code === "ETIMEDOUT" ||
        code === "EDNS" ||
        code === "ENOTFOUND"
    ) {
        return "No se pudo conectar a EMAIL_SERVER_HOST / EMAIL_SERVER_PORT (verifica que el host no tenga https:// y que el puerto sea 587 o 465).";
    }
    return "El servidor SMTP rechazó el envío automático.";
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function createTransporter() {
    if (isSmtpConfigured()) {
        const host = cleanEnvValue(process.env.EMAIL_SERVER_HOST)
            .replace(/^(smtps?|https?):\/\//i, "")
            .replace(/\/+$/, "");
        const port = Number(cleanEnvValue(process.env.EMAIL_SERVER_PORT)) || 587;
        const user = cleanEnvValue(process.env.EMAIL_SERVER_USER);
        const rawPass = cleanEnvValue(process.env.EMAIL_SERVER_PASSWORD);
        // Google muestra las Contraseñas de Aplicación en bloques "xxxx xxxx xxxx xxxx"; quitar espacios evita fallos 535
        const pass = host.toLowerCase().includes("gmail.com")
            ? rawPass.replace(/\s+/g, "")
            : rawPass;

        return {
            transporter: nodemailer.createTransport({
                host,
                port,
                secure: port === 465,
                connectionTimeout: 10_000,
                greetingTimeout: 10_000,
                socketTimeout: 15_000,
                auth: {
                    user,
                    pass,
                },
            }),
            isTest: false,
        };
    }

    if (process.env.NODE_ENV !== "production") {
        // Cuenta de prueba Ethereal cacheada en memoria SOLO para desarrollo local
        if (!cachedEtherealAccount) {
            cachedEtherealAccount = await nodemailer.createTestAccount();
        }
        return {
            transporter: nodemailer.createTransport({
                host: "smtp.ethereal.email",
                port: 587,
                secure: false,
                connectionTimeout: 8_000,
                greetingTimeout: 8_000,
                auth: {
                    user: cachedEtherealAccount.user,
                    pass: cachedEtherealAccount.pass,
                },
            }),
            isTest: true,
        };
    }

    throw new Error("SMTP_NOT_CONFIGURED");
}

export async function sendPasswordResetEmail(email: string, token: string) {
    const { transporter, isTest } = await createTransporter();
    const resetUrl = buildPasswordSetupUrl(token);
    const fromAddress =
        cleanEnvValue(process.env.EMAIL_FROM) ||
        cleanEnvValue(process.env.EMAIL_SERVER_USER) ||
        '"HR Vacation" <noreply@hr-vacation.local>';

    const info = await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject: "Restablece tu contraseña",
        text: `Has solicitado restablecer tu contraseña en HR Vacation.\n\nUsa el siguiente enlace (válido por 1 hora): ${resetUrl}\n\nSi no solicitaste esto, ignora este correo.`,
        html: `
            <h1>Restablecimiento de Contraseña</h1>
            <p>Has solicitado restablecer tu contraseña en el sistema de HR Vacation.</p>
            <p>Haz clic en el siguiente enlace para crear una nueva contraseña (válido por 1 hora):</p>
            <a href="${resetUrl}">Restablecer contraseña</a>
            <p>Si no solicitaste esto, ignora este correo.</p>
        `,
    });

    if (isTest) {
        console.info("[DEV] Password reset preview URL:", nodemailer.getTestMessageUrl(info));
    }
}

export interface InvitationEmailParams {
    email: string;
    token: string;
    role: "ADMIN" | "EMPLOYEE";
    organizationName: string;
    inviterName: string;
}

export async function sendInvitationEmail({
    email,
    token,
    role,
    organizationName,
    inviterName,
}: InvitationEmailParams) {
    const inviteUrl = buildInvitationUrl(token);
    const { transporter, isTest } = await createTransporter();
    const fromAddress =
        cleanEnvValue(process.env.EMAIL_FROM) ||
        cleanEnvValue(process.env.EMAIL_SERVER_USER) ||
        '"HR Vacation" <noreply@hr-vacation.local>';

    const roleLabel = role === "ADMIN" ? "Administrador" : "Colaborador";
    const safeOrg = escapeHtml(organizationName);
    const safeInviter = escapeHtml(inviterName);
    const safeRole = escapeHtml(roleLabel);

    const info = await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject: `Invitación a HR Vacation (${organizationName})`,
        text: `${inviterName} te invitó a unirte a ${organizationName} en HR Vacation con el rol de ${roleLabel}.\n\nActiva tu cuenta y configura tu contraseña aquí (enlace válido por 48 horas): ${inviteUrl}\n\nSi no esperabas esta invitación, puedes ignorar este mensaje.`,
        html: `
            <h1>Has sido invitado a HR Vacation</h1>
            <p><strong>${safeInviter}</strong> te invitó a unirte a <strong>${safeOrg}</strong> con el rol de <strong>${safeRole}</strong>.</p>
            <p>Haz clic en el siguiente enlace para activar tu cuenta y crear tu contraseña (válido por 48 horas):</p>
            <p><a href="${inviteUrl}">Activar mi cuenta</a></p>
            <p>Si no esperabas esta invitación, ignora este correo.</p>
        `,
    });

    if (isTest) {
        console.info("[DEV] Invitation preview URL:", nodemailer.getTestMessageUrl(info));
    }

    return { inviteUrl, isTest };
}

export async function sendDirectOnboardingEmail({
    email,
    token,
    role,
    organizationName,
    inviterName,
}: InvitationEmailParams) {
    const setupUrl = buildPasswordSetupUrl(token);
    const { transporter, isTest } = await createTransporter();
    const fromAddress =
        cleanEnvValue(process.env.EMAIL_FROM) ||
        cleanEnvValue(process.env.EMAIL_SERVER_USER) ||
        '"HR Vacation" <noreply@hr-vacation.local>';

    const roleLabel = role === "ADMIN" ? "Administrador" : "Colaborador";
    const safeOrg = escapeHtml(organizationName);
    const safeInviter = escapeHtml(inviterName);
    const safeRole = escapeHtml(roleLabel);

    const info = await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject: `Tu cuenta en HR Vacation (${organizationName}) fue dada de alta`,
        text: `${inviterName} dio de alta tu cuenta en ${organizationName} con el rol de ${roleLabel}.\n\nConfigura tu contraseña de acceso aquí (enlace válido por 48 horas): ${setupUrl}\n\nSi no reconoces este mensaje, contacta a tu administrador.`,
        html: `
            <h1>¡Bienvenido a HR Vacation!</h1>
            <p><strong>${safeInviter}</strong> dio de alta tu cuenta en <strong>${safeOrg}</strong> con el rol de <strong>${safeRole}</strong>.</p>
            <p>Haz clic en el siguiente enlace para crear tu contraseña segura y acceder al sistema (válido por 48 horas):</p>
            <p><a href="${setupUrl}">Configurar mi contraseña</a></p>
            <p>Si no esperabas este correo, contacta a tu administrador.</p>
        `,
    });

    if (isTest) {
        console.info("[DEV] Direct onboarding setup URL:", nodemailer.getTestMessageUrl(info));
    }

    return { setupUrl, isTest };
}

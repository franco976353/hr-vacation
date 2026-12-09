import nodemailer from 'nodemailer';

function getAppBaseUrl(): string {
    const configuredUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;

    if (process.env.NODE_ENV === 'production') {
        if (!configuredUrl || !configuredUrl.startsWith('https://')) {
            throw new Error("Configuración insegura: APP_URL debe estar definida con https:// en producción.");
        }
        return configuredUrl.replace(/\/+$/, '');
    }

    return (configuredUrl || 'http://localhost:3000').replace(/\/+$/, '');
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
    if (process.env.EMAIL_SERVER_HOST && process.env.EMAIL_SERVER_USER && process.env.EMAIL_SERVER_PASSWORD) {
        const port = Number(process.env.EMAIL_SERVER_PORT) || 587;
        return {
            transporter: nodemailer.createTransport({
                host: process.env.EMAIL_SERVER_HOST,
                port,
                secure: port === 465,
                auth: {
                    user: process.env.EMAIL_SERVER_USER,
                    pass: process.env.EMAIL_SERVER_PASSWORD,
                },
            }),
            isTest: false,
        };
    }

    if (process.env.NODE_ENV !== 'production') {
        // Cuenta de prueba Ethereal permitida SOLO en desarrollo local
        const testAccount = await nodemailer.createTestAccount();
        return {
            transporter: nodemailer.createTransport({
                host: "smtp.ethereal.email",
                port: 587,
                secure: false,
                auth: {
                    user: testAccount.user,
                    pass: testAccount.pass,
                },
            }),
            isTest: true,
        };
    }

    throw new Error("Servicio SMTP no configurado en producción.");
}

export async function sendPasswordResetEmail(email: string, token: string) {
    const { transporter, isTest } = await createTransporter();
    const baseUrl = getAppBaseUrl();
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const fromAddress = process.env.EMAIL_FROM || '"HR Vacation" <noreply@hr-vacation.local>';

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
    const { transporter, isTest } = await createTransporter();
    const baseUrl = getAppBaseUrl();
    const inviteUrl = `${baseUrl}/invite?token=${encodeURIComponent(token)}`;
    const fromAddress = process.env.EMAIL_FROM || '"HR Vacation" <noreply@hr-vacation.local>';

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

    return { inviteUrl: process.env.NODE_ENV !== 'production' ? inviteUrl : undefined };
}

export async function sendDirectOnboardingEmail({
    email,
    token,
    role,
    organizationName,
    inviterName,
}: InvitationEmailParams) {
    const { transporter, isTest } = await createTransporter();
    const baseUrl = getAppBaseUrl();
    const setupUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const fromAddress = process.env.EMAIL_FROM || '"HR Vacation" <noreply@hr-vacation.local>';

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

    return { setupUrl: process.env.NODE_ENV !== 'production' ? setupUrl : undefined };
}

export interface TurnstileVerificationResult {
    ok: boolean;
    error?: string;
}

/**
 * Verifica el token de Cloudflare Turnstile en el servidor.
 * Si TURNSTILE_SECRET_KEY está configurada (o REQUIRE_TURNSTILE=true), exige validación exitosa.
 */
export async function verifyTurnstileToken(
    token: unknown,
    remoteIp?: string
): Promise<TurnstileVerificationResult> {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    const required = process.env.REQUIRE_TURNSTILE === "true";

    if (!secret) {
        if (required) {
            console.error("[SECURITY] REQUIRE_TURNSTILE=true pero falta TURNSTILE_SECRET_KEY");
            return { ok: false, error: "Verificación anti-bot no disponible." };
        }
        return { ok: true };
    }

    if (typeof token !== "string" || token.trim().length < 10) {
        return { ok: false, error: "Completa la verificación de seguridad anti-bot." };
    }

    try {
        const body = new URLSearchParams();
        body.append("secret", secret);
        body.append("response", token.trim());
        if (remoteIp && remoteIp !== "unknown") {
            body.append("remoteip", remoteIp);
        }

        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: body.toString(),
            cache: "no-store",
        });

        if (!response.ok) {
            return { ok: false, error: "No se pudo validar la verificación anti-bot." };
        }

        const data = (await response.json()) as { success?: boolean };
        if (!data.success) {
            return { ok: false, error: "Verificación anti-bot inválida o expirada. Intenta nuevamente." };
        }

        return { ok: true };
    } catch (error) {
        console.error(
            "[SECURITY] Error validando Turnstile:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { ok: false, error: "Error al verificar protección anti-bot." };
    }
}

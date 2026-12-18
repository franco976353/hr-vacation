"use client";

import { useRef, useState } from "react";
import { loginAction } from "@/actions/auth-actions";
import GlowButton from "@/components/ui/GlowButton";
import TurnstileWidget from "@/components/auth/TurnstileWidget";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";

export interface LoginFormTelemetryProps {
    showPassword?: boolean;
    onToggleShowPassword?: () => void;
    onEmailFocusChange?: (focused: boolean) => void;
    onEmailLengthChange?: (length: number) => void;
    onPasswordFocusChange?: (focused: boolean) => void;
    onPasswordTyping?: (length: number) => void;
    mobileHeaderSlot?: React.ReactNode;
}

export default function LoginForm({
    showPassword: controlledShowPassword,
    onToggleShowPassword,
    onEmailFocusChange,
    onEmailLengthChange,
    onPasswordFocusChange,
    onPasswordTyping,
    mobileHeaderSlot,
}: LoginFormTelemetryProps) {
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [internalShowPassword, setInternalShowPassword] = useState(false);
    const submittingRef = useRef(false);

    const isVisible =
        controlledShowPassword !== undefined ? controlledShowPassword : internalShowPassword;

    function handleTogglePassword() {
        if (onToggleShowPassword) {
            onToggleShowPassword();
        } else {
            setInternalShowPassword((prev) => !prev);
        }
    }

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();

        // Bloqueo síncrono inmediato contra doble clic rápido o múltiples pulsaciones de Enter
        if (submittingRef.current) return;
        submittingRef.current = true;

        setError("");
        setLoading(true);

        const formData = new FormData(e.currentTarget);

        try {
            const res = await loginAction(formData);
            if (res?.error) {
                setError(res.error);
                setLoading(false);
                submittingRef.current = false;
            } else {
                window.location.href = "/dashboard";
            }
        } catch {
            setError("Error inesperado de red o servidor.");
            setLoading(false);
            submittingRef.current = false;
        }
    }

    return (
        <div className="w-full glass-card rounded-3xl p-8 sm:p-9">
            {mobileHeaderSlot}

            <div className="mb-7">
                <h1 className="text-2xl sm:text-[1.65rem] font-semibold tracking-tight text-slate-900">
                    Bienvenido de nuevo
                </h1>
                <p className="text-slate-600 mt-1.5 text-sm">
                    Ingresa con tu correo electrónico corporativo para continuar.
                </p>
            </div>

            {error && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 mb-5 text-sm text-rose-800 bg-rose-50/90 border border-rose-200 rounded-xl backdrop-blur-sm"
                >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                </div>
            )}

            <form method="POST" onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                    <label
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                        htmlFor="email"
                    >
                        Correo corporativo
                    </label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        autoComplete="username"
                        spellCheck={false}
                        enterKeyHint="next"
                        placeholder="nombre@empresa.com"
                        required
                        onFocus={() => onEmailFocusChange?.(true)}
                        onBlur={() => onEmailFocusChange?.(false)}
                        onChange={(e) => onEmailLengthChange?.(e.target.value.length)}
                        className="w-full glass-input rounded-xl px-3.5 py-2.5 text-sm"
                    />
                </div>

                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <label
                            className="block text-sm font-medium text-slate-700"
                            htmlFor="password"
                        >
                            Contraseña
                        </label>
                        <Link
                            href="/forgot-password"
                            className="text-xs font-medium text-blue-700 hover:text-blue-900 transition"
                        >
                            ¿Olvidaste tu contraseña?
                        </Link>
                    </div>
                    <div className="relative">
                        <input
                            type={isVisible ? "text" : "password"}
                            id="password"
                            name="password"
                            autoComplete="current-password"
                            enterKeyHint="done"
                            placeholder={isVisible ? "Tu contraseña visible" : "••••••••••••"}
                            required
                            onFocus={() => onPasswordFocusChange?.(true)}
                            onBlur={() => onPasswordFocusChange?.(false)}
                            onInput={(e) =>
                                onPasswordTyping?.((e.target as HTMLInputElement).value.length)
                            }
                            className="w-full glass-input rounded-xl pl-3.5 pr-12 py-2.5 text-sm"
                        />
                        <button
                            type="button"
                            aria-pressed={isVisible}
                            aria-label={isVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
                            title={isVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
                            onMouseDown={(e) => {
                                // Evita que el input pierda foco al hacer clic en el botón del ojo
                                e.preventDefault();
                            }}
                            onClick={handleTogglePassword}
                            className={`absolute right-2 top-1/2 -translate-y-1/2 z-20 p-2 rounded-lg cursor-pointer transition ${
                                isVisible
                                    ? "text-blue-700 bg-blue-100 hover:bg-blue-200/80"
                                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/60"
                            }`}
                        >
                            {isVisible ? (
                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                                <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>

                <TurnstileWidget />

                <GlowButton
                    type="submit"
                    variant="primary"
                    className="w-full mt-2 py-3"
                    disabled={loading}
                    aria-busy={loading}
                >
                    {loading ? "Verificando acceso..." : "Iniciar sesión"}
                </GlowButton>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200/70 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Acceso exclusivo mediante invitación de tu administrador.</span>
            </div>
        </div>
    );
}

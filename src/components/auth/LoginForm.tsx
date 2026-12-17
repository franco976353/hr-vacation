"use client";

import { useRef, useState } from "react";
import { loginAction } from "@/actions/auth-actions";
import GlowButton from "@/components/ui/GlowButton";
import TurnstileWidget from "@/components/auth/TurnstileWidget";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Lock } from "lucide-react";

export default function LoginForm() {
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const submittingRef = useRef(false);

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
                // Mantener bloqueado mientras navega a /dashboard
                window.location.href = "/dashboard";
            }
        } catch {
            setError("Error inesperado de red o servidor.");
            setLoading(false);
            submittingRef.current = false;
        }
    }

    return (
        <div className="w-full rounded-2xl bg-white border border-slate-200/90 p-8 sm:p-9 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
            <div className="mb-7">
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                    Iniciar sesión
                </h2>
                <p className="text-slate-500 mt-1.5 text-sm">
                    Accede con tu correo electrónico corporativo.
                </p>
            </div>

            {error && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 mb-5 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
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
                        className="w-full bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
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
                            className="text-xs font-medium text-blue-700 hover:text-blue-800 transition"
                        >
                            ¿Olvidaste tu contraseña?
                        </Link>
                    </div>
                    <div className="relative">
                        <input
                            type={showPassword ? "text" : "password"}
                            id="password"
                            name="password"
                            autoComplete="current-password"
                            enterKeyHint="done"
                            placeholder="••••••••••••"
                            required
                            className="w-full bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                        />
                        <button
                            type="button"
                            aria-pressed={showPassword}
                            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 transition"
                        >
                            {showPassword ? (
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
                    className="w-full mt-2 py-2.5"
                    disabled={loading}
                    aria-busy={loading}
                >
                    {loading ? "Verificando acceso..." : "Iniciar sesión"}
                </GlowButton>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Acceso exclusivo mediante invitación de tu administrador.</span>
            </div>
        </div>
    );
}

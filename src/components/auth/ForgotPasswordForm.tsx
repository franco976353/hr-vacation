"use client";

import { useRef, useState } from "react";
import { forgotPasswordAction } from "@/actions/auth-actions";
import GlowButton from "@/components/ui/GlowButton";
import TurnstileWidget from "@/components/auth/TurnstileWidget";
import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";

export default function ForgotPasswordForm() {
    const [message, setMessage] = useState({ text: "", type: "" });
    const [loading, setLoading] = useState(false);
    const submittingRef = useRef(false);

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();

        if (submittingRef.current) return;
        submittingRef.current = true;

        setLoading(true);
        setMessage({ text: "", type: "" });

        const formData = new FormData(e.currentTarget);

        try {
            const res = await forgotPasswordAction(formData);
            if (res?.error) {
                setMessage({ text: res.error, type: "error" });
            } else if (res?.success) {
                setMessage({ text: res.success, type: "success" });
            }
        } catch {
            setMessage({ text: "Error inesperado.", type: "error" });
        } finally {
            setLoading(false);
            submittingRef.current = false;
        }
    }

    return (
        <div className="w-full rounded-2xl bg-white border border-slate-200 p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
            <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                    Recuperar contraseña
                </h1>
                <p className="text-slate-500 mt-1.5 text-sm">
                    Ingresa tu correo corporativo para recibir un enlace de restablecimiento.
                </p>
            </div>

            {message.text && (
                <div
                    role="alert"
                    className={`flex items-start gap-2.5 p-3.5 mb-5 text-sm rounded-xl border ${
                        message.type === "error"
                            ? "text-rose-800 bg-rose-50 border-rose-200"
                            : "text-emerald-800 bg-emerald-50 border-emerald-200"
                    }`}
                >
                    {message.type === "error" ? (
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{message.text}</span>
                </div>
            )}

            <form method="POST" onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5" htmlFor="email">
                        Correo corporativo
                    </label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        autoComplete="email"
                        spellCheck={false}
                        enterKeyHint="done"
                        placeholder="nombre@empresa.com"
                        required
                        className="w-full bg-white text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                    />
                </div>

                <TurnstileWidget />

                <GlowButton
                    type="submit"
                    variant="primary"
                    className="w-full mt-2 py-2.5"
                    disabled={loading}
                    aria-busy={loading}
                >
                    {loading ? "Enviando enlace..." : "Enviar enlace"}
                </GlowButton>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
                <Link href="/" className="text-blue-700 hover:text-blue-800 font-medium">
                    Volver a Iniciar Sesión
                </Link>
            </div>
        </div>
    );
}

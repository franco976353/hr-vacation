"use client";

import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

interface ErrorBoundaryPageProps {
    error: unknown;
    retry?: () => void;
    reset?: () => void;
}

export default function ErrorBoundaryPage({ error, retry, reset }: ErrorBoundaryPageProps) {
    // Seguridad por diseño (Regla 6 AppSec): nunca exponer mensajes internos ni stack traces al cliente.
    // Solo se muestra el código digest opaco generado por Next.js si existe para correlación en logs de servidor.
    const digest =
        error instanceof Error &&
        "digest" in error &&
        typeof (error as Error & { digest?: unknown }).digest === "string"
            ? (error as Error & { digest: string }).digest
            : null;

    const handleRetry = () => {
        if (typeof retry === "function") {
            retry();
        } else if (typeof reset === "function") {
            reset();
        } else {
            window.location.reload();
        }
    };

    return (
        <main className="min-h-screen bg-app-mesh text-slate-900 flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-md glass-card rounded-3xl p-8 text-center space-y-6">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                    <AlertTriangle className="w-7 h-7 text-amber-600" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
                        Incidencia temporal
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        No pudimos completar la operación
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                        Ocurrió un inconveniente inesperado al procesar la vista solicitada. Tus datos están seguros; puedes reintentar ahora mismo.
                    </p>
                    {digest && (
                        <p className="text-[11px] font-mono text-slate-400 pt-1">
                            Referencia de soporte: {digest}
                        </p>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={handleRetry}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-sm font-medium shadow-xs transition cursor-pointer"
                    >
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        Reintentar
                    </button>
                    <Link
                        href="/dashboard"
                        className="w-full sm:w-auto liquid-glass-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:text-slate-950"
                    >
                        <Home className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        Volver al panel
                    </Link>
                </div>
            </div>
        </main>
    );
}

"use client";

import "./globals.css";

interface GlobalErrorProps {
    error: unknown;
    retry?: () => void;
    reset?: () => void;
}

export default function GlobalError({ error, retry, reset }: GlobalErrorProps) {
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
        <html lang="es">
            <body className="min-h-screen bg-app-mesh text-slate-900 antialiased flex items-center justify-center p-4">
                <title>Incidencia temporal · HR Vacation</title>
                <main className="w-full max-w-md glass-card rounded-3xl p-8 text-center space-y-5">
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                        Gestor de vacaciones
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Servicio temporalmente interrumpido
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                        No se pudo cargar la aplicación en este instante. Por favor, vuelve a intentarlo en unos segundos.
                    </p>
                    {digest && (
                        <p className="text-[11px] font-mono text-slate-400">
                            Referencia: {digest}
                        </p>
                    )}
                    <div className="pt-2">
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition cursor-pointer"
                        >
                            Reintentar ahora
                        </button>
                    </div>
                </main>
            </body>
        </html>
    );
}

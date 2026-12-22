import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CalendarCheck2, FileSearch } from "lucide-react";

export const metadata: Metadata = {
    title: "Página no encontrada · HR Vacation",
    description: "El recurso o enlace solicitado no existe o ya no se encuentra disponible.",
};

export default function NotFound() {
    return (
        <main className="min-h-screen bg-app-mesh text-slate-900 flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-md glass-card rounded-3xl p-8 text-center space-y-6">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-700/15 to-cyan-700/15 border border-blue-200/80 flex items-center justify-center">
                    <FileSearch className="w-7 h-7 text-blue-700" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                        Código 404
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                        Página no encontrada
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed">
                        El enlace al que intentaste acceder no existe, expiró o fue movido dentro del portal corporativo.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                    <Link
                        href="/dashboard"
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-sm font-medium shadow-xs transition"
                    >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        Ir a mi panel
                    </Link>
                    <Link
                        href="/"
                        className="w-full sm:w-auto liquid-glass-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:text-slate-950"
                    >
                        <CalendarCheck2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        Inicio de sesión
                    </Link>
                </div>
            </div>
        </main>
    );
}

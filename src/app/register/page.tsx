import Link from "next/link";
import { Metadata } from "next";
import { Lock } from "lucide-react";

export const metadata: Metadata = {
    title: "Acceso por Invitación · HR Vacation",
};

export default function RegisterPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
                <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-5">
                    <Lock className="w-5 h-5 text-slate-700" aria-hidden="true" />
                </div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 mb-2">
                    Acceso solo por invitación
                </h1>
                <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                    El registro público está deshabilitado por política de seguridad corporativa. Para activar tu cuenta, utiliza el enlace enviado por el administrador de tu organización.
                </p>
                <Link
                    href="/"
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition"
                >
                    Ir a Iniciar Sesión
                </Link>
            </div>
        </div>
    );
}

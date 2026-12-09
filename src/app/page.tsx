import LoginForm from "@/components/auth/LoginForm";
import { CalendarCheck2, ShieldCheck, Users } from "lucide-react";

export default function Home() {
    return (
        <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 text-slate-900">
            {/* Panel Corporativo Izquierdo */}
            <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-slate-950 text-white p-12 xl:p-16 relative overflow-hidden">
                <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-[0.07]"
                    style={{
                        backgroundImage:
                            "radial-gradient(#94a3b8 1px, transparent 1px)",
                        backgroundSize: "24px 24px",
                    }}
                />

                <div className="relative z-10 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shadow-sm">
                        <CalendarCheck2 className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-base font-semibold tracking-tight text-white">
                        HR Vacation
                    </span>
                </div>

                <div className="relative z-10 max-w-lg my-auto">
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-400 mb-4">
                        Gestión de Capital Humano
                    </p>
                    <h1 className="text-4xl xl:text-5xl font-semibold tracking-tight text-white leading-[1.12] mb-6">
                        Planificación de vacaciones clara, ordenada y segura.
                    </h1>
                    <p className="text-base text-slate-400 leading-relaxed mb-10">
                        Centraliza solicitudes, saldos de días y calendarios de equipo en una plataforma corporativa diseñada para Recursos Humanos.
                    </p>

                    <div className="space-y-4 border-t border-slate-800 pt-8">
                        <div className="flex items-start gap-3">
                            <Users className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-sm font-medium text-slate-100">
                                    Visibilidad de equipos por organización
                                </p>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Calendario unificado de ausencias con aislamiento estricto por empresa.
                                </p>
                            </div>
                        </div>
                        <div className="flex items-start gap-3">
                            <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-sm font-medium text-slate-100">
                                    Acceso corporativo controlado por invitación
                                </p>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Control de permisos por rol y trazabilidad completa en cada aprobación.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                <footer className="relative z-10 text-xs text-slate-500">
                    &copy; {new Date().getFullYear()} HR Vacation · Software Interno Corporativo.
                </footer>
            </aside>

            {/* Panel de Autenticación Derecho */}
            <main className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-12 bg-slate-50">
                <div className="flex items-center gap-2.5 lg:hidden">
                    <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
                        <CalendarCheck2 className="w-4 h-4 text-white" />
                    </div>
                    <span className="text-sm font-semibold tracking-tight text-slate-900">
                        HR Vacation
                    </span>
                </div>

                <div className="w-full max-w-md mx-auto my-auto py-8">
                    <LoginForm />
                </div>

                <p className="text-center text-xs text-slate-400 lg:hidden">
                    &copy; {new Date().getFullYear()} HR Vacation · Software Interno
                </p>
            </main>
        </div>
    );
}

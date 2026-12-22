import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import {
    ensureAutomatedAnnualMaintenance,
    getEffectiveHolidays,
} from "@/lib/annual-automation";
import LiquidGlassNav from "@/components/ui/LiquidGlassNav";
import NotificationBellServer from "@/components/ui/NotificationBellServer";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarCheck2 } from "lucide-react";
import RequestVacationClient from "./RequestVacationClient";

export default async function RequestVacationPage() {
    const currentUser = await getCurrentUser();
    if (!currentUser) redirect("/api/auth/clear-stale-session");

    const maint = await ensureAutomatedAnnualMaintenance();
    const { holidays, dateKeys } = await getEffectiveHolidays({
        organizationId: currentUser.organizationId,
        years: [maint.currentYear, maint.nextYear, maint.nextYear + 1],
    });

    return (
        <div className="min-h-screen bg-app-mesh text-slate-900">
            <header className="sticky top-0 z-30 glass-nav">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-6">
                        <Link href="/dashboard" className="flex items-center gap-2.5 group">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-700 to-cyan-700 flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105">
                                <CalendarCheck2 className="w-4 h-4 text-white" aria-hidden="true" />
                            </div>
                            <span className="font-semibold tracking-tight text-slate-900 text-sm sm:text-base">
                                HR Vacation
                            </span>
                        </Link>
                        <LiquidGlassNav
                            showAdmin={isAdminRole(currentUser.role)}
                            isSuperAdmin={isSuperAdminRole(currentUser.role)}
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <NotificationBellServer userId={currentUser.id} />
                        <Link
                            href="/dashboard"
                            className="liquid-glass-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Volver al panel</span>
                        </Link>
                    </div>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        Solicitar licencia o vacaciones
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Selecciona el rango de fechas en el calendario, completa el motivo y adjunta comprobante si corresponde.
                    </p>
                </div>

                <RequestVacationClient holidays={holidays} holidayDateKeys={dateKeys} />
            </main>
        </div>
    );
}

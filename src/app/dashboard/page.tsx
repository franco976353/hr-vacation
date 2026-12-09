import { signOut } from "@/auth";
import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import TeamCalendar from "@/components/ui/TeamCalendar";
import MyDataModal from "@/components/ui/MyDataModal";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
    CalendarCheck2,
    CalendarPlus,
    History,
    LogOut,
    Shield,
    Sun,
    Briefcase,
} from "lucide-react";

export default async function DashboardPage() {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
        redirect("/");
    }

    const userStats = await prisma.user.findUnique({
        where: { id: currentUser.id },
        select: {
            name: true,
            surname: true,
            role: true,
            saldo_dias_corridos: true,
            saldo_dias_habiles: true,
            position: true,
            join_date: true,
            birthday: true,
            organizationId: true,
            organization: {
                select: { name: true },
            },
        },
    });

    if (!userStats?.join_date || !userStats?.position || !userStats?.organizationId) {
        redirect("/onboarding");
    }

    const isSuperAdmin = isSuperAdminRole(userStats.role);

    const teamRequestsRaw = await prisma.vacationRequest.findMany({
        where: {
            ...(isSuperAdmin
                ? {}
                : {
                      user: {
                          organizationId: userStats.organizationId,
                      },
                  }),
            status: { in: ["APPROVED", "PENDING"] },
        },
        select: {
            id: true,
            startDate: true,
            endDate: true,
            status: true,
            requestType: true,
            user: {
                select: {
                    name: true,
                    surname: true,
                    position: true,
                    organization: {
                        select: { name: true },
                    },
                },
            },
        },
    });

    const teamRequests = teamRequestsRaw.map((req) => ({
        ...req,
        startDate: req.startDate.toISOString(),
        endDate: req.endDate.toISOString(),
    }));

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            {/* Barra de navegación corporativa */}
            <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-6">
                        <Link href="/dashboard" className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
                                <CalendarCheck2 className="w-4 h-4 text-white" aria-hidden="true" />
                            </div>
                            <span className="font-semibold tracking-tight text-slate-900 text-sm sm:text-base">
                                HR Vacation
                            </span>
                        </Link>

                        <nav aria-label="Principal" className="hidden md:flex items-center gap-1">
                            <Link
                                href="/dashboard"
                                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-100 text-slate-900"
                            >
                                Resumen
                            </Link>
                            <Link
                                href="/dashboard/request"
                                className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 transition"
                            >
                                Nueva solicitud
                            </Link>
                            <Link
                                href="/dashboard/history"
                                className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 transition"
                            >
                                Historial
                            </Link>
                            {isAdminRole(userStats.role) && (
                                <Link
                                    href="/admin"
                                    className="px-3 py-1.5 rounded-lg text-sm font-medium text-blue-700 hover:bg-blue-50 transition inline-flex items-center gap-1.5"
                                >
                                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                                    {isSuperAdmin ? "Super Admin" : "Administración"}
                                </Link>
                            )}
                        </nav>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3">
                        <div className="hidden sm:flex flex-col items-end">
                            <span className="text-xs font-semibold text-slate-900 leading-tight">
                                {userStats.name} {userStats.surname}
                            </span>
                            <span className="text-[11px] text-slate-500 leading-tight">
                                {userStats.organization.name}
                            </span>
                        </div>
                        <MyDataModal
                            userStats={{
                                name: userStats.name,
                                surname: userStats.surname,
                                position: userStats.position,
                                join_date: userStats.join_date,
                                birthday: userStats.birthday,
                            }}
                            email={currentUser.email}
                            organizationName={userStats.organization.name}
                        />
                        <form
                            action={async () => {
                                "use server";
                                await signOut({ redirectTo: "/" });
                            }}
                        >
                            <button
                                type="submit"
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition"
                            >
                                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Salir</span>
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                {/* Encabezado de bienvenida + acciones rápidas */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                            {userStats.position || "Colaborador"} · {userStats.organization.name}
                        </p>
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 mt-1">
                            Hola, {userStats.name || currentUser.name}
                        </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                            href="/dashboard/request"
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium shadow-xs transition"
                        >
                            <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                            Nueva solicitud
                        </Link>
                        <Link
                            href="/dashboard/history"
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-sm font-medium transition"
                        >
                            <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
                            Historial
                        </Link>
                        {isAdminRole(userStats.role) && (
                            <Link
                                href="/admin"
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition md:hidden"
                            >
                                <Shield className="w-4 h-4" aria-hidden="true" />
                                {isSuperAdmin ? "Super Admin" : "Panel Admin"}
                            </Link>
                        )}
                    </div>
                </div>

                {/* Grid principal */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Columna lateral: Saldos */}
                    <aside className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4">
                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Días Corridos
                                </span>
                                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center">
                                    <Sun className="w-4 h-4 text-blue-700" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                                    {userStats.saldo_dias_corridos ?? 0}
                                </span>
                                <span className="text-xs text-slate-500">disponibles</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                                Vacaciones anuales computadas por días calendario.
                            </p>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Días Especiales
                                </span>
                                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
                                    <Briefcase className="w-4 h-4 text-slate-700" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                                    {userStats.saldo_dias_habiles ?? 0}
                                </span>
                                <span className="text-xs text-slate-500">disponibles</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                                Licencias por estudio, médico o motivos especiales (días hábiles).
                            </p>
                        </div>
                    </aside>

                    {/* Calendario de Equipo */}
                    <main className="lg:col-span-8 xl:col-span-9">
                        <TeamCalendar requests={teamRequests} isSuperAdmin={isSuperAdmin} />
                    </main>
                </div>
            </div>
        </div>
    );
}

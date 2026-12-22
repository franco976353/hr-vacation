import { signOut } from "@/auth";
import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import TeamCalendar from "@/components/ui/TeamCalendar";
import TeamPulsePanel, {
    type TeamPulseAbsentItem,
    type TeamPulseCelebrationItem,
    type TeamPulseUpcomingItem,
} from "@/components/ui/TeamPulsePanel";
import MyDataModal from "@/components/ui/MyDataModal";
import LiquidGlassNav from "@/components/ui/LiquidGlassNav";
import NotificationBellServer from "@/components/ui/NotificationBellServer";
import {
    ensureAutomatedAnnualMaintenance,
    getEffectiveHolidays,
} from "@/lib/annual-automation";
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

function getArgentinaTodayYmd(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function addDaysToYmd(ymd: string, days: number): string {
    const [y, m, d] = ymd.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    return dt.toISOString().slice(0, 10);
}

export default async function DashboardPage() {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
        redirect("/api/auth/clear-stale-session");
    }

    const maint = await ensureAutomatedAnnualMaintenance();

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

    const [{ holidays }, teamRequestsRaw, teamPeers] = await Promise.all([
        getEffectiveHolidays({
            organizationId: userStats.organizationId,
            years: [maint.currentYear, maint.nextYear],
        }),
        prisma.vacationRequest.findMany({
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
            orderBy: { startDate: "asc" },
        }),
        prisma.user.findMany({
            where: {
                isActive: true,
                ...(isSuperAdmin ? {} : { organizationId: userStats.organizationId }),
            },
            select: {
                id: true,
                name: true,
                surname: true,
                birthday: true,
                join_date: true,
            },
            orderBy: { name: "asc" },
        }),
    ]);

    const teamRequests = teamRequestsRaw.map((req) => ({
        ...req,
        startDate: req.startDate.toISOString(),
        endDate: req.endDate.toISOString(),
    }));

    // Computar "Ausentes hoy", "Próximas salidas (14 días)" y "Celebraciones del mes" (sin exponer año de nacimiento)
    const todayYmd = getArgentinaTodayYmd();
    const next14Ymd = addDaysToYmd(todayYmd, 14);
    const [curYearNum, curMonthNum, curDayNum] = todayYmd.split("-").map(Number);

    const currentMonthName = new Intl.DateTimeFormat("es-AR", {
        month: "long",
        timeZone: "UTC",
    }).format(new Date(Date.UTC(curYearNum, curMonthNum - 1, 15, 12, 0, 0)));

    const absentToday: TeamPulseAbsentItem[] = [];
    const upcomingLeaves: TeamPulseUpcomingItem[] = [];

    for (const req of teamRequestsRaw) {
        if (req.status !== "APPROVED") continue;
        const startYmd = req.startDate.toISOString().slice(0, 10);
        const endYmd = req.endDate.toISOString().slice(0, 10);
        const fullName = `${req.user.name ?? ""} ${req.user.surname ?? ""}`.trim() || "Colaborador";

        if (startYmd <= todayYmd && endYmd >= todayYmd) {
            absentToday.push({
                id: req.id,
                name: fullName,
                position: req.user.position,
                organizationName: req.user.organization.name,
                endDateLabel: req.endDate.toLocaleDateString("es-AR", {
                    day: "2-digit",
                    month: "2-digit",
                    timeZone: "UTC",
                }),
            });
        } else if (startYmd > todayYmd && startYmd <= next14Ymd) {
            upcomingLeaves.push({
                id: req.id,
                name: fullName,
                startDateLabel: req.startDate.toLocaleDateString("es-AR", {
                    day: "2-digit",
                    month: "2-digit",
                    timeZone: "UTC",
                }),
                endDateLabel: req.endDate.toLocaleDateString("es-AR", {
                    day: "2-digit",
                    month: "2-digit",
                    timeZone: "UTC",
                }),
            });
        }
    }

    const celebrationsRaw: Array<TeamPulseCelebrationItem & { sortDay: number }> = [];
    for (const peer of teamPeers) {
        const peerName = `${peer.name ?? ""} ${peer.surname ?? ""}`.trim();
        if (!peerName) continue;

        if (peer.birthday) {
            const bMonth = peer.birthday.getUTCMonth() + 1;
            const bDay = peer.birthday.getUTCDate();
            if (bMonth === curMonthNum) {
                celebrationsRaw.push({
                    id: `bday-${peer.id}`,
                    name: peerName,
                    dayMonthLabel: `${String(bDay).padStart(2, "0")}/${String(bMonth).padStart(2, "0")}`,
                    kind: "birthday",
                    isToday: bDay === curDayNum,
                    sortDay: bDay,
                });
            }
        }

        if (peer.join_date) {
            const jYear = peer.join_date.getUTCFullYear();
            const jMonth = peer.join_date.getUTCMonth() + 1;
            const jDay = peer.join_date.getUTCDate();
            const yearsCount = curYearNum - jYear;
            if (jMonth === curMonthNum && yearsCount >= 1) {
                celebrationsRaw.push({
                    id: `anniv-${peer.id}`,
                    name: peerName,
                    dayMonthLabel: `${String(jDay).padStart(2, "0")}/${String(jMonth).padStart(2, "0")}`,
                    kind: "anniversary",
                    yearsCount,
                    isToday: jDay === curDayNum,
                    sortDay: jDay,
                });
            }
        }
    }

    const celebrations: TeamPulseCelebrationItem[] = celebrationsRaw.sort((a, b) => {
        if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
        return a.sortDay - b.sortDay;
    });

    return (
        <div className="min-h-screen bg-app-mesh text-slate-900">
            {/* Barra de navegación corporativa Glassmorphism */}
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
                            showAdmin={isAdminRole(userStats.role)}
                            isSuperAdmin={isSuperAdmin}
                        />
                    </div>

                    <div className="flex items-center gap-2 sm:gap-2.5">
                        <div className="hidden sm:flex flex-col items-end mr-1">
                            <span className="text-xs font-semibold text-slate-900 leading-tight">
                                {userStats.name} {userStats.surname}
                            </span>
                            <span className="text-[11px] text-slate-500 leading-tight">
                                {userStats.organization.name}
                            </span>
                        </div>
                        <NotificationBellServer userId={currentUser.id} />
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
                                className="liquid-glass-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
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
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-sm font-medium shadow-sm hover:shadow-md transition"
                        >
                            <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                            Nueva solicitud
                        </Link>
                        <Link
                            href="/dashboard/history"
                            className="liquid-glass-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-slate-700 hover:text-slate-950 text-sm font-medium"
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
                    {/* Columna lateral: Saldos + Pulso del Equipo y Celebraciones */}
                    <aside className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4">
                        <div className="glass-card glass-card-interactive rounded-3xl p-6">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Días Corridos
                                </span>
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500/15 to-cyan-500/15 border border-blue-300/40 flex items-center justify-center">
                                    <Sun className="w-4 h-4 text-blue-700" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                                    {userStats.saldo_dias_corridos ?? 0}
                                </span>
                                <span className="text-xs text-slate-500">disponibles</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-200/70">
                                Vacaciones anuales computadas por días calendario.
                            </p>
                        </div>

                        <div className="glass-card glass-card-interactive rounded-3xl p-6">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Días Especiales
                                </span>
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 border border-indigo-300/40 flex items-center justify-center">
                                    <Briefcase className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">
                                    {userStats.saldo_dias_habiles ?? 0}
                                </span>
                                <span className="text-xs text-slate-500">disponibles</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-200/70">
                                Licencias por estudio, médico o motivos especiales (días hábiles).
                            </p>
                        </div>

                        <TeamPulsePanel
                            absentToday={absentToday}
                            upcomingLeaves={upcomingLeaves}
                            celebrations={celebrations}
                            currentMonthName={currentMonthName}
                            showOrg={isSuperAdmin}
                        />
                    </aside>

                    {/* Calendario de Equipo */}
                    <main className="lg:col-span-8 xl:col-span-9">
                        <TeamCalendar
                            requests={teamRequests}
                            holidays={holidays}
                            isSuperAdmin={isSuperAdmin}
                        />
                    </main>
                </div>
            </div>
        </div>
    );
}

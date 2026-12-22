"use client";

import { useMemo, useState } from "react";
import {
    AlertTriangle,
    BarChart3,
    Building2,
    CalendarClock,
    CheckCircle2,
    TrendingUp,
    UserCheck,
} from "lucide-react";
import type { SafeAdminRequest, SafeAdminUser, SafeOrganization } from "./AdminDashboardClient";

const MONTH_LABELS = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
];

function getTodayYmd(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function addDaysYmd(ymd: string, days: number): string {
    const [y, m, d] = ymd.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    return dt.toISOString().slice(0, 10);
}

export default function AnalyticsTab({
    users,
    requests,
    organizations,
    currentYear,
    isSuperAdmin,
}: {
    users: SafeAdminUser[];
    requests: SafeAdminRequest[];
    organizations: SafeOrganization[];
    currentYear: number;
    isSuperAdmin: boolean;
}) {
    const [orgFilter, setOrgFilter] = useState<string>("ALL");
    const [chartYear, setChartYear] = useState<number>(currentYear);

    const todayYmd = useMemo(() => getTodayYmd(), []);
    const next7Ymd = useMemo(() => addDaysYmd(todayYmd, 7), [todayYmd]);

    const scopedUsers = useMemo(
        () =>
            users.filter(
                (u) =>
                    u.isActive &&
                    (!isSuperAdmin || orgFilter === "ALL" || u.organizationId === orgFilter)
            ),
        [users, isSuperAdmin, orgFilter]
    );

    const scopedRequests = useMemo(
        () =>
            requests.filter(
                (r) => !isSuperAdmin || orgFilter === "ALL" || r.user.organizationId === orgFilter
            ),
        [requests, isSuperAdmin, orgFilter]
    );

    const absentToday = useMemo(() => {
        return scopedRequests.filter((r) => {
            if (r.status !== "APPROVED") return false;
            const s = r.startDate.slice(0, 10);
            const e = r.endDate.slice(0, 10);
            return s <= todayYmd && e >= todayYmd;
        });
    }, [scopedRequests, todayYmd]);

    const upcoming7Days = useMemo(() => {
        return scopedRequests.filter((r) => {
            if (r.status !== "APPROVED" && r.status !== "PENDING") return false;
            const s = r.startDate.slice(0, 10);
            return s > todayYmd && s <= next7Ymd;
        });
    }, [scopedRequests, todayYmd, next7Ymd]);

    const balanceStats = useMemo(() => {
        let corridos = 0;
        let habiles = 0;
        for (const u of scopedUsers) {
            corridos += u.saldo_dias_corridos;
            habiles += u.saldo_dias_habiles;
        }
        const avgCorridos =
            scopedUsers.length > 0 ? (corridos / scopedUsers.length).toFixed(1) : "0";
        return { corridos, habiles, avgCorridos };
    }, [scopedUsers]);

    const decisionStats = useMemo(() => {
        let approved = 0;
        let rejected = 0;
        let pending = 0;
        for (const r of scopedRequests) {
            if (r.status === "APPROVED") approved++;
            else if (r.status === "REJECTED") rejected++;
            else if (r.status === "PENDING") pending++;
        }
        const decided = approved + rejected;
        const approvalRate = decided > 0 ? Math.round((approved / decided) * 100) : 100;
        return { approved, rejected, pending, approvalRate };
    }, [scopedRequests]);

    // Estacionalidad mensual (días calendario de ausencia por mes en `chartYear`)
    const monthlySeries = useMemo(() => {
        const vacByMonth = Array<number>(12).fill(0);
        const espByMonth = Array<number>(12).fill(0);

        for (const r of scopedRequests) {
            if (r.status !== "APPROVED" && r.status !== "PENDING") continue;
            const start = new Date(r.startDate);
            const end = new Date(r.endDate);
            const cur = new Date(
                Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 12, 0, 0)
            );
            const limit = new Date(
                Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(), 12, 0, 0)
            );

            for (let guard = 0; guard < 120 && cur <= limit; guard++) {
                if (cur.getUTCFullYear() === chartYear) {
                    const m = cur.getUTCMonth();
                    if (r.requestType === "vacaciones") vacByMonth[m] += 1;
                    else espByMonth[m] += 1;
                }
                cur.setUTCDate(cur.getUTCDate() + 1);
            }
        }

        const totals = vacByMonth.map((v, i) => v + espByMonth[i]);
        const maxVal = Math.max(1, ...totals);
        let peakIdx = 0;
        for (let i = 1; i < 12; i++) {
            if (totals[i] > totals[peakIdx]) peakIdx = i;
        }

        return {
            months: MONTH_LABELS.map((label, idx) => ({
                label,
                vacaciones: vacByMonth[idx],
                especiales: espByMonth[idx],
                total: totals[idx],
                heightPct: Math.round((totals[idx] / maxVal) * 100),
            })),
            peakLabel: totals[peakIdx] > 0 ? MONTH_LABELS[peakIdx] : "Sin datos",
            totalYearDays: totals.reduce((a, b) => a + b, 0),
        };
    }, [scopedRequests, chartYear]);

    const highBalanceUsers = useMemo(() => {
        return [...scopedUsers]
            .filter((u) => u.saldo_dias_corridos >= 14)
            .sort((a, b) => b.saldo_dias_corridos - a.saldo_dias_corridos)
            .slice(0, 8);
    }, [scopedUsers]);

    const orgBreakdown = useMemo(() => {
        if (!isSuperAdmin) return [];
        return organizations.map((org) => {
            const orgUsers = users.filter((u) => u.isActive && u.organizationId === org.id);
            const orgReqs = requests.filter((r) => r.user.organizationId === org.id);
            const orgAbsent = orgReqs.filter(
                (r) =>
                    r.status === "APPROVED" &&
                    r.startDate.slice(0, 10) <= todayYmd &&
                    r.endDate.slice(0, 10) >= todayYmd
            ).length;
            const orgPending = orgReqs.filter((r) => r.status === "PENDING").length;
            const unusedDays = orgUsers.reduce((acc, u) => acc + u.saldo_dias_corridos, 0);
            return {
                id: org.id,
                name: org.name,
                headcount: orgUsers.length,
                absentToday: orgAbsent,
                pendingRequests: orgPending,
                unusedDays,
            };
        });
    }, [isSuperAdmin, organizations, users, requests, todayYmd]);

    const absencePct =
        scopedUsers.length > 0
            ? Math.round((absentToday.length / scopedUsers.length) * 100)
            : 0;

    return (
        <div className="space-y-6">
            {/* Barra superior de filtros ejecutivos */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        Analítica Ejecutiva de Capital Humano
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Disponibilidad operativa en tiempo real, pasivo vacacional y estacionalidad anual.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {isSuperAdmin && (
                        <select
                            value={orgFilter}
                            onChange={(e) => setOrgFilter(e.target.value)}
                            aria-label="Filtrar métricas por organización"
                            className="glass-input rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                        >
                            <option value="ALL">Todas las organizaciones</option>
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>
                                    {org.name}
                                </option>
                            ))}
                        </select>
                    )}

                    <select
                        value={chartYear}
                        onChange={(e) => setChartYear(Number(e.target.value))}
                        aria-label="Año del gráfico de estacionalidad"
                        className="glass-input rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                    >
                        <option value={currentYear - 1}>Año {currentYear - 1}</option>
                        <option value={currentYear}>Año {currentYear} (Actual)</option>
                        <option value={currentYear + 1}>Año {currentYear + 1}</option>
                    </select>
                </div>
            </div>

            {/* 4 KPIs Ejecutivos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass-card glass-card-interactive rounded-3xl p-5">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Ausentes hoy
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-300/50 flex items-center justify-center">
                            <UserCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-semibold text-slate-900 tabular-nums">
                            {absentToday.length}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                            de {scopedUsers.length} activos ({absencePct}%)
                        </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2.5 pt-2.5 border-t border-slate-200/70 truncate">
                        {absentToday.length > 0
                            ? absentToday
                                  .map((a) => `${a.user.name ?? ""} ${a.user.surname ?? ""}`.trim())
                                  .join(", ")
                            : "Dotación 100% disponible hoy"}
                    </p>
                </div>

                <div className="glass-card glass-card-interactive rounded-3xl p-5">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Salidas próx. 7 días
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-300/50 flex items-center justify-center">
                            <CalendarClock className="w-4 h-4 text-cyan-700" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-semibold text-slate-900 tabular-nums">
                            {upcoming7Days.length}
                        </span>
                        <span className="text-xs text-slate-500">programada(s)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2.5 pt-2.5 border-t border-slate-200/70">
                        Licencias que inician durante la próxima semana.
                    </p>
                </div>

                <div className="glass-card glass-card-interactive rounded-3xl p-5">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Pasivo vacacional
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-300/50 flex items-center justify-center">
                            <TrendingUp className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-semibold text-slate-900 tabular-nums">
                            {balanceStats.corridos}
                        </span>
                        <span className="text-xs text-slate-500">días corridos pend.</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2.5 pt-2.5 border-t border-slate-200/70 tabular-nums">
                        Promedio: {balanceStats.avgCorridos} días/colab. · +{balanceStats.habiles} esp.
                    </p>
                </div>

                <div className="glass-card glass-card-interactive rounded-3xl p-5">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Tasa de aprobación
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-300/50 flex items-center justify-center">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-semibold text-slate-900 tabular-nums">
                            {decisionStats.approvalRate}%
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                            ({decisionStats.approved} aprob. / {decisionStats.rejected} rech.)
                        </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2.5 pt-2.5 border-t border-slate-200/70 tabular-nums">
                        {decisionStats.pending > 0
                            ? `${decisionStats.pending} solicitud(es) esperando revisión`
                            : "Sin solicitudes pendientes de firma"}
                    </p>
                </div>
            </div>

            {/* Gráfico de Estacionalidad + Ranking de Saldos sin Usar */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <section className="lg:col-span-7 glass-card rounded-3xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200/70">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                                Estacionalidad de Ausencias ({chartYear})
                            </h3>
                            <p className="text-xs text-slate-500">
                                Días-persona programados por mes · Total anual:{" "}
                                <strong className="text-slate-800 tabular-nums">
                                    {monthlySeries.totalYearDays}
                                </strong>{" "}
                                · Mes pico:{" "}
                                <strong className="text-blue-700">{monthlySeries.peakLabel}</strong>
                            </p>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                                Vacaciones
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-cyan-400" aria-hidden="true" />
                                Especiales
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-end h-52 pt-6 px-1">
                        {monthlySeries.months.map((m) => {
                            const vacShare =
                                m.total > 0 ? Math.round((m.vacaciones / m.total) * 100) : 0;
                            const espShare = m.total > 0 ? 100 - vacShare : 0;

                            return (
                                <div
                                    key={m.label}
                                    className="flex flex-col items-center justify-end h-full gap-1.5 group"
                                >
                                    <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                        {m.total > 0 ? m.total : ""}
                                    </span>

                                    <div className="w-full max-w-[1.9rem] h-36 bg-slate-100/90 rounded-t-xl rounded-b-md flex flex-col justify-end overflow-hidden border border-slate-200/70">
                                        {m.total > 0 && (
                                            <div
                                                style={{ height: `${Math.max(10, m.heightPct)}%` }}
                                                title={`${m.label} ${chartYear}: ${m.vacaciones} vac. / ${m.especiales} esp.`}
                                                className="w-full flex flex-col justify-end transition-all duration-300"
                                            >
                                                {espShare > 0 && (
                                                    <div
                                                        style={{ height: `${espShare}%` }}
                                                        className="w-full bg-cyan-400"
                                                    />
                                                )}
                                                {vacShare > 0 && (
                                                    <div
                                                        style={{ height: `${vacShare}%` }}
                                                        className="w-full bg-gradient-to-t from-blue-700 to-blue-500"
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <span className="text-[11px] font-medium text-slate-600">
                                        {m.label}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </section>

                <section className="lg:col-span-5 glass-card rounded-3xl p-6">
                    <div className="pb-4 mb-4 border-b border-slate-200/70">
                        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
                            Alerta de Saldos Acumulados (≥ 14 días)
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Colaboradores con mayor saldo pendiente de planificar.
                        </p>
                    </div>

                    <div className="space-y-3">
                        {highBalanceUsers.map((u) => {
                            const pct = Math.min(100, Math.round((u.saldo_dias_corridos / 35) * 100));
                            return (
                                <div key={u.id} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs gap-2">
                                        <span className="font-medium text-slate-800 truncate">
                                            {u.name} {u.surname}
                                            {isSuperAdmin && orgFilter === "ALL" && (
                                                <span className="text-slate-400 font-normal">
                                                    {" "}
                                                    · {u.organizationName}
                                                </span>
                                            )}
                                        </span>
                                        <span className="font-semibold text-blue-800 tabular-nums shrink-0">
                                            {u.saldo_dias_corridos} días
                                        </span>
                                    </div>
                                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
                                        <div
                                            style={{ width: `${pct}%` }}
                                            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500"
                                        />
                                    </div>
                                </div>
                            );
                        })}

                        {highBalanceUsers.length === 0 && (
                            <p className="text-xs text-slate-500 py-6 text-center">
                                Ningún colaborador supera los 14 días acumulados sin usar.
                            </p>
                        )}
                    </div>
                </section>
            </div>

            {/* Comparativa Multi-Empresa (Exclusivo SUPER_ADMIN) */}
            {isSuperAdmin && orgFilter === "ALL" && orgBreakdown.length > 0 && (
                <section className="glass-card rounded-3xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200/80 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900">
                            Comparativa Global por Organización
                        </h3>
                    </div>
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label="Comparativa por organización"
                        className="table-wrapper"
                    >
                        <table className="text-left">
                            <thead className="bg-slate-50/90 text-slate-500 text-xs uppercase tracking-wider">
                                <tr>
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Organización
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-center border-b border-slate-200">
                                        Dotación Activa
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-center border-b border-slate-200">
                                        Ausentes Hoy
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-center border-b border-slate-200">
                                        Solicitudes Pendientes
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-center border-b border-slate-200">
                                        Pasivo Vacacional
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {orgBreakdown.map((o) => (
                                    <tr key={o.id} className="hover:bg-slate-50/70">
                                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                                            {o.name}
                                        </td>
                                        <td className="px-5 py-3.5 text-center tabular-nums text-slate-700">
                                            {o.headcount}
                                        </td>
                                        <td className="px-5 py-3.5 text-center tabular-nums font-medium text-blue-800">
                                            {o.absentToday}
                                        </td>
                                        <td className="px-5 py-3.5 text-center tabular-nums">
                                            {o.pendingRequests > 0 ? (
                                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                                                    {o.pendingRequests}
                                                </span>
                                            ) : (
                                                <span className="text-slate-400">0</span>
                                            )}
                                        </td>
                                        <td className="px-5 py-3.5 text-center tabular-nums font-semibold text-slate-800">
                                            {o.unusedDays} días
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </div>
    );
}

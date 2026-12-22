"use client";

import { useActionState, useMemo, useState } from "react";
import {
    AlertCircle,
    CalendarHeart,
    CheckCircle2,
    Plus,
    RefreshCw,
    Sparkles,
    Trash2,
} from "lucide-react";
import { calculateAnnualLctBalances } from "@/lib/holidays";
import type { HolidayRecordDTO } from "@/lib/annual-automation";
import type { SafeAdminUser, SafeOrganization } from "./AdminDashboardClient";
import {
    addCustomHolidayAction,
    deleteHolidayAction,
    syncYearHolidaysAction,
    toggleOrgAutoRenewAction,
    triggerAnnualRenewalAction,
    type ActionFeedback,
} from "./actions";

const initialFeedback: ActionFeedback = {};

interface HolidaysAndRenewalTabProps {
    holidays: HolidayRecordDTO[];
    users: SafeAdminUser[];
    organizations: SafeOrganization[];
    currentYear: number;
    isSuperAdmin: boolean;
    callerOrganizationId: string;
}

export default function HolidaysAndRenewalTab({
    holidays,
    users,
    organizations,
    currentYear,
    isSuperAdmin,
    callerOrganizationId,
}: HolidaysAndRenewalTabProps) {
    const [renewalYear, setRenewalYear] = useState<number>(currentYear + 1);
    const [holidaysYear, setHolidaysYear] = useState<number>(currentYear);
    const [selectedOrgForRenewal, setSelectedOrgForRenewal] = useState<string>(
        isSuperAdmin ? "ALL" : callerOrganizationId
    );
    const [forceRecalculate, setForceRecalculate] = useState(false);

    const [syncState, syncFormAction, syncPending] = useActionState(
        syncYearHolidaysAction,
        initialFeedback
    );
    const [customState, customFormAction, customPending] = useActionState(
        addCustomHolidayAction,
        initialFeedback
    );
    const [renewState, renewFormAction, renewPending] = useActionState(
        triggerAnnualRenewalAction,
        initialFeedback
    );

    const yearOptions = useMemo(() => {
        const list: number[] = [];
        for (let y = currentYear; y <= currentYear + 3; y++) {
            list.push(y);
        }
        return list;
    }, [currentYear]);

    const holidaysForYear = useMemo(
        () => holidays.filter((h) => h.year === holidaysYear),
        [holidays, holidaysYear]
    );

    const previewUsers = useMemo(() => {
        const active = users.filter((u) => {
            if (!u.isActive) return false;
            if (isSuperAdmin && selectedOrgForRenewal !== "ALL") {
                return u.organizationId === selectedOrgForRenewal;
            }
            return true;
        });

        return active.map((u) => {
            const joinDt = u.join_date ? new Date(u.join_date) : null;
            const calc = calculateAnnualLctBalances(joinDt, renewalYear);
            const alreadyRenewed =
                typeof u.lastBalanceRenewalYear === "number" &&
                u.lastBalanceRenewalYear >= renewalYear;
            return {
                ...u,
                nextCorridos: calc.corridos,
                nextHabiles: calc.habiles,
                seniorityYears: calc.seniorityYears,
                alreadyRenewed,
            };
        });
    }, [users, isSuperAdmin, selectedOrgForRenewal, renewalYear]);

    return (
        <div className="space-y-8">
            {/* BLOQUE 1: RENOVACIÓN ANUAL AUTOMÁTICA + VISTA PREVIA LCT */}
            <section className="glass-card rounded-3xl p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70">
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600/15 to-cyan-600/15 border border-blue-300/60 flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5 text-blue-700" aria-hidden="true" />
                        </div>
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Renovación Anual de Saldos por Antigüedad (LCT)
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Cada 1 de enero el sistema acredita automáticamente los días del nuevo año (14 / 21 / 28 / 35 corridos + especiales según antigüedad al 31/12). También puedes previsualizar o acreditar un período manualmente aquí.
                            </p>
                        </div>
                    </div>

                    {/* Estado automático por organización */}
                    <div className="flex flex-wrap items-center gap-2">
                        {organizations.map((org) => (
                            <form
                                key={org.id}
                                action={toggleOrgAutoRenewAction.bind(
                                    null,
                                    org.id,
                                    !org.autoRenewBalances
                                )}
                            >
                                <button
                                    type="submit"
                                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                                        org.autoRenewBalances
                                            ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                            : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                                    }`}
                                >
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            org.autoRenewBalances ? "bg-emerald-600" : "bg-slate-400"
                                        }`}
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {isSuperAdmin ? `${org.name}: ` : "Renovación automática 1/Ene: "}
                                        <strong>
                                            {org.autoRenewBalances ? "Activa" : "Pausada"}
                                        </strong>
                                    </span>
                                </button>
                            </form>
                        ))}
                    </div>
                </div>

                {renewState.error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                    >
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{renewState.error}</span>
                    </div>
                )}

                {renewState.success && (
                    <div
                        role="status"
                        className="flex items-start gap-2 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl"
                    >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{renewState.success}</span>
                    </div>
                )}

                <form
                    action={renewFormAction}
                    className="flex flex-col sm:flex-row sm:items-end flex-wrap gap-3"
                >
                    <div>
                        <label
                            htmlFor="renewal-target-year"
                            className="block text-xs font-medium text-slate-700 mb-1"
                        >
                            Año / Período a simular o acreditar
                        </label>
                        <select
                            id="renewal-target-year"
                            name="targetYear"
                            value={renewalYear}
                            onChange={(e) => setRenewalYear(Number(e.target.value))}
                            className="glass-input rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                        >
                            {yearOptions.map((y) => (
                                <option key={y} value={y}>
                                    Período {y} {y === currentYear ? "(Actual)" : ""}
                                </option>
                            ))}
                        </select>
                    </div>

                    {isSuperAdmin && (
                        <div>
                            <label
                                htmlFor="renewal-organization"
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Organización
                            </label>
                            <select
                                id="renewal-organization"
                                name="organizationId"
                                value={selectedOrgForRenewal}
                                onChange={(e) => setSelectedOrgForRenewal(e.target.value)}
                                className="glass-input rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                            >
                                <option value="ALL">Todas las organizaciones</option>
                                {organizations.map((org) => (
                                    <option key={org.id} value={org.id}>
                                        {org.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 py-2 px-1 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={forceRecalculate}
                            onChange={(e) => setForceRecalculate(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <input
                            type="hidden"
                            name="forceRecalculate"
                            value={forceRecalculate ? "true" : "false"}
                        />
                        <span>Forzar recálculo aunque ya figure acreditado {renewalYear}</span>
                    </label>

                    <button
                        type="submit"
                        disabled={renewPending || previewUsers.length === 0}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-xs font-medium shadow-xs transition cursor-pointer disabled:opacity-50"
                    >
                        {renewPending
                            ? "Aplicando renovación..."
                            : `Acreditar período ${renewalYear}`}
                    </button>
                </form>

                {/* Tabla de vista previa LCT */}
                <div className="rounded-2xl border border-slate-200/80 overflow-hidden bg-white/75">
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label={`Vista previa de renovación anual ${renewalYear}`}
                        className="table-wrapper max-h-72"
                    >
                        <table className="text-left">
                            <thead className="bg-slate-50/95 text-slate-500 text-[11px] uppercase tracking-wider">
                                <tr>
                                    <th scope="col" className="px-4 py-2.5 font-semibold border-b border-slate-200">
                                        Colaborador
                                    </th>
                                    <th scope="col" className="px-4 py-2.5 font-semibold border-b border-slate-200">
                                        Antigüedad al 31/12/{renewalYear}
                                    </th>
                                    <th scope="col" className="px-4 py-2.5 font-semibold text-center border-b border-slate-200">
                                        Saldo actual
                                    </th>
                                    <th scope="col" className="px-4 py-2.5 font-semibold text-center border-b border-slate-200">
                                        Corresponde en {renewalYear}
                                    </th>
                                    <th scope="col" className="px-4 py-2.5 font-semibold border-b border-slate-200">
                                        Estado período {renewalYear}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {previewUsers.map((u) => (
                                    <tr key={u.id} className="hover:bg-slate-50/70">
                                        <td className="px-4 py-2.5">
                                            <span className="font-medium text-slate-900">
                                                {u.name} {u.surname}
                                            </span>
                                            {isSuperAdmin && (
                                                <span className="text-slate-500"> · {u.organizationName}</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5 text-slate-600 tabular-nums">
                                            {u.seniorityYears} año(s)
                                        </td>
                                        <td className="px-4 py-2.5 text-center tabular-nums text-slate-600">
                                            {u.saldo_dias_corridos}C / {u.saldo_dias_habiles}E
                                        </td>
                                        <td className="px-4 py-2.5 text-center tabular-nums font-semibold text-blue-800">
                                            {u.nextCorridos} corridos / {u.nextHabiles} esp.
                                        </td>
                                        <td className="px-4 py-2.5">
                                            {u.alreadyRenewed ? (
                                                <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                                                    Acreditado ({u.lastBalanceRenewalYear})
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                                                    Pendiente para {renewalYear}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                                {previewUsers.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                                            No hay colaboradores activos para previsualizar.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>

            {/* BLOQUE 2: FERIADOS OFICIALES ARGENTINA + DÍAS NO LABORABLES EMPRESA */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <section className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center">
                            <Plus className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                        </div>
                        <div>
                            <h3 className="text-base font-semibold text-slate-900">
                                Agregar día no laborable
                            </h3>
                            <p className="text-xs text-slate-500">
                                Suma asuetos corporativos o feriados puente adicionales.
                            </p>
                        </div>
                    </div>

                    {customState.error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{customState.error}</span>
                        </div>
                    )}
                    {customState.success && (
                        <div
                            role="status"
                            className="flex items-start gap-2 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl"
                        >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{customState.success}</span>
                        </div>
                    )}

                    <form action={customFormAction} className="space-y-3">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Fecha
                            </label>
                            <input
                                type="date"
                                name="date"
                                required
                                className="w-full glass-input rounded-xl px-3.5 py-2 text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Descripción
                            </label>
                            <input
                                type="text"
                                name="description"
                                required
                                maxLength={140}
                                placeholder="Ej: Día del gremio / Asueto fin de año"
                                className="w-full glass-input rounded-xl px-3.5 py-2 text-sm"
                            />
                        </div>
                        {isSuperAdmin && (
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Alcance
                                </label>
                                <select
                                    name="scope"
                                    defaultValue="global"
                                    className="w-full glass-input rounded-xl px-3.5 py-2 text-sm cursor-pointer"
                                >
                                    <option value="global">Global (todas las organizaciones)</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            Solo {org.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <button
                            type="submit"
                            disabled={customPending}
                            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition cursor-pointer disabled:opacity-50"
                        >
                            {customPending ? "Guardando..." : "Guardar día no laborable"}
                        </button>
                    </form>
                </section>

                <section className="lg:col-span-7 glass-card rounded-3xl overflow-hidden">
                    <div className="p-5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <CalendarHeart className="w-5 h-5 text-indigo-700" aria-hidden="true" />
                            <div>
                                <h3 className="text-base font-semibold text-slate-900">
                                    Calendario de Feriados {holidaysYear}
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Sincronizado automáticamente con API oficial de Argentina + cálculo anual.
                                </p>
                            </div>
                        </div>

                        <form action={syncFormAction} className="flex items-center gap-2">
                            <select
                                id="holidays-filter-year"
                                name="year"
                                value={holidaysYear}
                                onChange={(e) => setHolidaysYear(Number(e.target.value))}
                                aria-label="Año del calendario de feriados"
                                className="glass-input rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            >
                                {yearOptions.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="submit"
                                disabled={syncPending}
                                className="liquid-glass-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw
                                    className={`w-3.5 h-3.5 text-indigo-700 ${syncPending ? "animate-spin" : ""}`}
                                    aria-hidden="true"
                                />
                                <span>{syncPending ? "Sincronizando..." : "Resincronizar API"}</span>
                            </button>
                        </form>
                    </div>

                    {(syncState.error || syncState.success) && (
                        <div
                            role={syncState.error ? "alert" : "status"}
                            className={`mx-5 mt-4 p-3 rounded-xl text-xs border flex items-start gap-2 ${
                                syncState.error
                                    ? "bg-rose-50 text-rose-800 border-rose-200"
                                    : "bg-emerald-50 text-emerald-800 border-emerald-200"
                            }`}
                        >
                            {syncState.error ? (
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                            ) : (
                                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                            )}
                            <span>{syncState.error || syncState.success}</span>
                        </div>
                    )}

                    <div
                        tabIndex={0}
                        role="region"
                        aria-label={`Feriados registrados del año ${holidaysYear}`}
                        className="table-wrapper max-h-96"
                    >
                        <table className="text-left">
                            <thead className="bg-slate-50/90 text-slate-500 text-xs uppercase tracking-wider">
                                <tr>
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Fecha
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Motivo / Feriado
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Tipo / Origen
                                    </th>
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Acción
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {holidaysForYear.map((h) => {
                                    const canDelete =
                                        isSuperAdmin ||
                                        (h.organizationId && h.organizationId === callerOrganizationId);

                                    return (
                                        <tr key={h.id} className="hover:bg-slate-50/70">
                                            <td className="px-5 py-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                                {new Date(`${h.dateKey}T12:00:00.000Z`).toLocaleDateString(
                                                    "es-AR",
                                                    { timeZone: "UTC" }
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-slate-800 font-medium">
                                                {h.description}
                                                {h.organizationName && (
                                                    <span className="ml-1.5 text-[11px] text-blue-700">
                                                        ({h.organizationName})
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-3 whitespace-nowrap">
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 capitalize">
                                                    {h.kind.replace("_", " ")} · {h.source}
                                                </span>
                                            </td>
                                            <td className="px-5 py-3 whitespace-nowrap">
                                                {canDelete && h.source === "manual" ? (
                                                    <form action={deleteHolidayAction.bind(null, h.id)}>
                                                        <button
                                                            type="submit"
                                                            className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-900 font-medium cursor-pointer"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                                            Quitar
                                                        </button>
                                                    </form>
                                                ) : (
                                                    <span className="text-slate-400">Oficial</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {holidaysForYear.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-5 py-10 text-center text-slate-500">
                                            Aún no se sincronizaron feriados para {holidaysYear}. Pulsa &quot;Resincronizar API&quot; para cargarlos ahora.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </div>
    );
}

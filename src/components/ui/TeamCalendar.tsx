"use client";

import { useState } from "react";
import {
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    format,
    isSameMonth,
    isToday,
    addMonths,
    subMonths,
    isWithinInterval,
    startOfDay,
    endOfDay,
} from "date-fns";
import { es } from "date-fns/locale";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";

type RequestType = {
    id: string;
    startDate: Date | string;
    endDate: Date | string;
    status: string;
    requestType: string;
    user: {
        name: string | null;
        surname: string | null;
        position: string | null;
        organization: {
            name: string;
        };
    };
};

export default function TeamCalendar({
    requests,
    isSuperAdmin = false,
}: {
    requests: RequestType[];
    isSuperAdmin?: boolean;
}) {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDay, setSelectedDay] = useState<{ date: Date; events: RequestType[] } | null>(
        null
    );
    const [orgFilter, setOrgFilter] = useState("ALL");

    const organizationNames = isSuperAdmin
        ? Array.from(new Set(requests.map((r) => r.user.organization.name))).sort()
        : [];

    const visibleRequests =
        isSuperAdmin && orgFilter !== "ALL"
            ? requests.filter((r) => r.user.organization.name === orgFilter)
            : requests;

    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const days = eachDayOfInterval({ start: startDate, end: endDate });
    const weekDays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

    return (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            {/* Cabecera del calendario */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-5 border-b border-slate-100">
                <div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 capitalize">
                        {format(currentDate, "MMMM yyyy", { locale: es })}
                    </h2>
                    <div className="flex items-center gap-4 mt-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
                            Aprobada
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                            Pendiente
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    {isSuperAdmin && organizationNames.length > 0 && (
                        <select
                            value={orgFilter}
                            onChange={(e) => setOrgFilter(e.target.value)}
                            aria-label="Filtrar por organización"
                            className="bg-white text-slate-700 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium focus:outline-none focus:border-blue-600 transition cursor-pointer"
                        >
                            <option value="ALL">Todas las organizaciones</option>
                            {organizationNames.map((orgName) => (
                                <option key={orgName} value={orgName}>
                                    {orgName}
                                </option>
                            ))}
                        </select>
                    )}

                    <button
                        type="button"
                        onClick={() => setCurrentDate(new Date())}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition"
                    >
                        Hoy
                    </button>

                    <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                        <button
                            type="button"
                            onClick={() => setCurrentDate(subMonths(currentDate, 1))}
                            aria-label="Mes anterior"
                            className="p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition border-r border-slate-200"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setCurrentDate(addMonths(currentDate, 1))}
                            aria-label="Mes siguiente"
                            className="p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Encabezados de días */}
            <div className="grid grid-cols-7 gap-1.5 mb-2">
                {weekDays.map((day) => (
                    <div
                        key={day}
                        className="text-center text-[11px] font-semibold text-slate-500 uppercase tracking-wider py-1"
                    >
                        {day}
                    </div>
                ))}
            </div>

            {/* Grilla mensual */}
            <div className="grid grid-cols-7 gap-1.5">
                {days.map((day, idx) => {
                    const isCurrentMonth = isSameMonth(day, monthStart);
                    const isDayToday = isToday(day);

                    const dayEvents = visibleRequests.filter((req) => {
                        const reqStart = startOfDay(new Date(req.startDate));
                        const reqEnd = endOfDay(new Date(req.endDate));
                        return isWithinInterval(day, { start: reqStart, end: reqEnd });
                    });

                    const clickable = dayEvents.length > 0;

                    return (
                        <button
                            type="button"
                            key={idx}
                            disabled={!clickable}
                            onClick={() => clickable && setSelectedDay({ date: day, events: dayEvents })}
                            className={`text-left min-h-[76px] md:min-h-[92px] p-2 rounded-xl border transition flex flex-col justify-start ${
                                !isCurrentMonth
                                    ? "bg-slate-50/70 border-slate-100 text-slate-400"
                                    : "bg-white border-slate-200/80 text-slate-900"
                            } ${
                                isDayToday ? "ring-1 ring-blue-600 border-blue-600 bg-blue-50/20" : ""
                            } ${
                                clickable
                                    ? "hover:border-slate-400 hover:bg-slate-50/80 cursor-pointer"
                                    : "cursor-default"
                            }`}
                        >
                            <div className="flex items-center justify-between w-full mb-1.5">
                                <span
                                    className={`text-xs font-semibold tabular-nums w-6 h-6 inline-flex items-center justify-center rounded-md ${
                                        isDayToday
                                            ? "bg-blue-700 text-white"
                                            : isCurrentMonth
                                              ? "text-slate-700"
                                              : "text-slate-400"
                                    }`}
                                >
                                    {format(day, "d")}
                                </span>
                                {dayEvents.length > 0 && (
                                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums">
                                        {dayEvents.length}
                                    </span>
                                )}
                            </div>

                            <div className="space-y-1 w-full overflow-hidden">
                                {dayEvents.slice(0, 2).map((event) => {
                                    const isApproved = event.status === "APPROVED";
                                    return (
                                        <div
                                            key={event.id}
                                            title={`${event.user.name ?? ""} ${event.user.surname ?? ""}`}
                                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium truncate border ${
                                                isApproved
                                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                                    : "bg-amber-50 border-amber-200 text-amber-800"
                                            }`}
                                        >
                                            {event.user.name}
                                        </div>
                                    );
                                })}
                                {dayEvents.length > 2 && (
                                    <div className="text-[10px] text-slate-500 font-medium pl-1">
                                        +{dayEvents.length - 2} más
                                    </div>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>

            {/* Modal nativo accesible de detalle del día */}
            <ModalDialog
                open={!!selectedDay}
                onClose={() => setSelectedDay(null)}
                title={
                    selectedDay
                        ? format(selectedDay.date, "EEEE d 'de' MMMM", { locale: es })
                        : "Detalle"
                }
                subtitle={
                    selectedDay
                        ? `${selectedDay.events.length} ${selectedDay.events.length === 1 ? "licencia programada" : "licencias programadas"}`
                        : undefined
                }
            >
                {selectedDay && (
                    <div className="space-y-3">
                        {selectedDay.events.map((event) => {
                            const isApproved = event.status === "APPROVED";
                            return (
                                <div
                                    key={event.id}
                                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70"
                                >
                                    <div className="flex items-start justify-between gap-3 mb-2">
                                        <div>
                                            <h2 className="text-sm font-semibold text-slate-900">
                                                {event.user.name} {event.user.surname}
                                            </h2>
                                            <p className="text-xs text-slate-500">
                                                {event.user.position || "Colaborador"}
                                                {isSuperAdmin ? ` · ${event.user.organization.name}` : ""}
                                            </p>
                                        </div>
                                        <span
                                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                                isApproved
                                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                                    : "bg-amber-50 text-amber-800 border-amber-200"
                                            }`}
                                        >
                                            {isApproved ? (
                                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                            ) : (
                                                <Clock className="w-3 h-3" aria-hidden="true" />
                                            )}
                                            {isApproved ? "Aprobada" : "Pendiente"}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 pt-2 border-t border-slate-200/70">
                                        <span>
                                            <strong className="font-medium text-slate-800">Tipo:</strong>{" "}
                                            {event.requestType === "vacaciones"
                                                ? "Vacaciones anuales"
                                                : "Licencia especial"}
                                        </span>
                                        <span className="tabular-nums">
                                            <strong className="font-medium text-slate-800">Período:</strong>{" "}
                                            {format(new Date(event.startDate), "dd/MM/yyyy")} –{" "}
                                            {format(new Date(event.endDate), "dd/MM/yyyy")}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </ModalDialog>
        </section>
    );
}

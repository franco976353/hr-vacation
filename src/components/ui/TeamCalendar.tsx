"use client";

import { useMemo, useState } from "react";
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
import { CalendarHeart, CheckCircle2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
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

type CalendarHoliday = {
    id: string;
    dateKey: string;
    description: string;
    kind: string;
    organizationName?: string | null;
};

export default function TeamCalendar({
    requests,
    holidays = [],
    isSuperAdmin = false,
}: {
    requests: RequestType[];
    holidays?: CalendarHoliday[];
    isSuperAdmin?: boolean;
}) {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDay, setSelectedDay] = useState<{
        date: Date;
        events: RequestType[];
        holidays: CalendarHoliday[];
    } | null>(null);
    const [orgFilter, setOrgFilter] = useState("ALL");

    const organizationNames = isSuperAdmin
        ? Array.from(new Set(requests.map((r) => r.user.organization.name))).sort()
        : [];

    const visibleRequests =
        isSuperAdmin && orgFilter !== "ALL"
            ? requests.filter((r) => r.user.organization.name === orgFilter)
            : requests;

    const holidaysByDate = useMemo(() => {
        const map = new Map<string, CalendarHoliday[]>();
        for (const h of holidays) {
            const list = map.get(h.dateKey) ?? [];
            list.push(h);
            map.set(h.dateKey, list);
        }
        return map;
    }, [holidays]);

    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const days = eachDayOfInterval({ start: startDate, end: endDate });
    const weekDays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

    return (
        <section className="glass-card rounded-3xl p-5 sm:p-7">
            {/* Cabecera del calendario */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-5 border-b border-slate-200/70">
                <div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 capitalize">
                        {format(currentDate, "MMMM yyyy", { locale: es })}
                    </h2>
                    <div className="flex flex-wrap items-center gap-4 mt-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
                            Aprobada
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                            Pendiente
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-indigo-600" aria-hidden="true" />
                            Feriado
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    {isSuperAdmin && organizationNames.length > 0 && (
                        <select
                            value={orgFilter}
                            onChange={(e) => setOrgFilter(e.target.value)}
                            aria-label="Filtrar por organización"
                            className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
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
                        className="liquid-glass-btn px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                    >
                        Hoy
                    </button>

                    <div className="inline-flex gap-1">
                        <button
                            type="button"
                            onClick={() => setCurrentDate(subMonths(currentDate, 1))}
                            aria-label="Mes anterior"
                            className="liquid-glass-btn p-1.5 rounded-xl text-slate-600 hover:text-slate-950 cursor-pointer"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setCurrentDate(addMonths(currentDate, 1))}
                            aria-label="Mes siguiente"
                            className="liquid-glass-btn p-1.5 rounded-xl text-slate-600 hover:text-slate-950 cursor-pointer"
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
                    const dayKey = format(day, "yyyy-MM-dd");
                    const dayHolidays = holidaysByDate.get(dayKey) ?? [];

                    const dayEvents = visibleRequests.filter((req) => {
                        const reqStart = startOfDay(new Date(req.startDate));
                        const reqEnd = endOfDay(new Date(req.endDate));
                        return isWithinInterval(day, { start: reqStart, end: reqEnd });
                    });

                    const clickable = dayEvents.length > 0 || dayHolidays.length > 0;

                    return (
                        <button
                            type="button"
                            key={idx}
                            disabled={!clickable}
                            onClick={() =>
                                clickable &&
                                setSelectedDay({
                                    date: day,
                                    events: dayEvents,
                                    holidays: dayHolidays,
                                })
                            }
                            className={`text-left min-h-[78px] md:min-h-[96px] p-2 rounded-2xl border transition-all duration-200 flex flex-col justify-start ${
                                !isCurrentMonth
                                    ? "bg-white/35 border-white/50 text-slate-400"
                                    : dayHolidays.length > 0
                                      ? "bg-indigo-50/55 border-indigo-200/80 text-slate-900"
                                      : "bg-white/75 border-white/90 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.04)] text-slate-900"
                            } ${
                                isDayToday ? "ring-2 ring-blue-600/80 border-blue-500 bg-blue-50/55" : ""
                            } ${
                                clickable
                                    ? "hover:border-blue-300 hover:bg-white hover:shadow-md cursor-pointer"
                                    : "cursor-default"
                            }`}
                        >
                            <div className="flex items-center justify-between w-full mb-1">
                                <span
                                    className={`text-xs font-semibold tabular-nums w-6 h-6 inline-flex items-center justify-center rounded-md ${
                                        isDayToday
                                            ? "bg-blue-700 text-white"
                                            : dayHolidays.length > 0 && isCurrentMonth
                                              ? "text-indigo-800 bg-indigo-100/80"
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
                                {dayHolidays.slice(0, 1).map((h) => (
                                    <div
                                        key={h.id}
                                        title={h.description}
                                        className="px-1.5 py-0.5 rounded-md text-[10px] font-medium truncate border bg-indigo-100/90 border-indigo-200 text-indigo-900"
                                    >
                                        {h.description}
                                    </div>
                                ))}
                                {dayEvents.slice(0, dayHolidays.length > 0 ? 1 : 2).map((event) => {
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
                                {dayEvents.length + dayHolidays.length > 2 && (
                                    <div className="text-[10px] text-slate-500 font-medium pl-1">
                                        +{dayEvents.length + dayHolidays.length - 2} más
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
                        ? [
                              selectedDay.holidays.length > 0
                                  ? `${selectedDay.holidays.length} feriado(s)`
                                  : null,
                              selectedDay.events.length > 0
                                  ? `${selectedDay.events.length} ${selectedDay.events.length === 1 ? "licencia programada" : "licencias programadas"}`
                                  : null,
                          ]
                              .filter(Boolean)
                              .join(" · ")
                        : undefined
                }
            >
                {selectedDay && (
                    <div className="space-y-3">
                        {selectedDay.holidays.map((h) => (
                            <div
                                key={h.id}
                                className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/80 flex items-start gap-2.5"
                            >
                                <CalendarHeart
                                    className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div>
                                    <p className="text-sm font-semibold text-indigo-950">
                                        {h.description}
                                    </p>
                                    <p className="text-xs text-indigo-700 capitalize">
                                        {h.organizationName
                                            ? `Día no laborable · ${h.organizationName}`
                                            : `Feriado Argentina (${h.kind.replace("_", " ")})`}
                                    </p>
                                </div>
                            </div>
                        ))}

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
                                            {new Date(event.startDate).toLocaleDateString("es-AR", {
                                                timeZone: "UTC",
                                            })}{" "}
                                            –{" "}
                                            {new Date(event.endDate).toLocaleDateString("es-AR", {
                                                timeZone: "UTC",
                                            })}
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

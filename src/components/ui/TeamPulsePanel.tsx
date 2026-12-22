import { Award, Cake, Palmtree, PlaneTakeoff } from "lucide-react";

export interface TeamPulseAbsentItem {
    id: string;
    name: string;
    position: string | null;
    organizationName?: string;
    endDateLabel: string;
}

export interface TeamPulseUpcomingItem {
    id: string;
    name: string;
    startDateLabel: string;
    endDateLabel: string;
}

export interface TeamPulseCelebrationItem {
    id: string;
    name: string;
    dayMonthLabel: string; // Solo "DD/MM" (nunca expone el año de nacimiento por privacidad)
    kind: "birthday" | "anniversary";
    yearsCount?: number;
    isToday: boolean;
}

export default function TeamPulsePanel({
    absentToday,
    upcomingLeaves,
    celebrations,
    currentMonthName,
    showOrg = false,
}: {
    absentToday: TeamPulseAbsentItem[];
    upcomingLeaves: TeamPulseUpcomingItem[];
    celebrations: TeamPulseCelebrationItem[];
    currentMonthName: string;
    showOrg?: boolean;
}) {
    return (
        <div className="glass-card rounded-3xl p-6 space-y-5">
            {/* 1. Ausentes hoy */}
            <div>
                <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                        <Palmtree className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        Ausentes hoy
                    </span>
                    <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full tabular-nums">
                        {absentToday.length}
                    </span>
                </div>

                {absentToday.length === 0 ? (
                    <p className="text-xs text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-xl px-3 py-2">
                        Todo el equipo está activo hoy.
                    </p>
                ) : (
                    <ul className="space-y-2">
                        {absentToday.map((item) => (
                            <li
                                key={item.id}
                                className="glass-subtle rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2"
                            >
                                <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 truncate">
                                        {item.name}
                                    </p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                        {item.position || "Colaborador"}
                                        {showOrg && item.organizationName
                                            ? ` · ${item.organizationName}`
                                            : ""}
                                    </p>
                                </div>
                                <span className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md whitespace-nowrap tabular-nums">
                                    Hasta {item.endDateLabel}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* 2. Próximas salidas (14 días) */}
            {upcomingLeaves.length > 0 && (
                <div className="pt-4 border-t border-slate-200/70">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5 mb-2.5">
                        <PlaneTakeoff className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                        Próximas salidas (14 días)
                    </span>
                    <ul className="space-y-1.5">
                        {upcomingLeaves.slice(0, 4).map((u) => (
                            <li
                                key={u.id}
                                className="flex items-center justify-between gap-2 text-xs text-slate-700"
                            >
                                <span className="font-medium text-slate-800 truncate">{u.name}</span>
                                <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                                    {u.startDateLabel} – {u.endDateLabel}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* 3. Cumpleaños y Aniversarios del mes */}
            <div className="pt-4 border-t border-slate-200/70">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5 mb-2.5">
                    <Cake className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                    Celebraciones de {currentMonthName}
                </span>

                {celebrations.length === 0 ? (
                    <p className="text-xs text-slate-500">
                        Sin cumpleaños ni aniversarios registrados este mes.
                    </p>
                ) : (
                    <ul className="space-y-2">
                        {celebrations.slice(0, 6).map((cel) => (
                            <li
                                key={cel.id}
                                className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 border ${
                                    cel.isToday
                                        ? "bg-indigo-50/90 border-indigo-300 text-indigo-950"
                                        : "bg-white/65 border-slate-200/80 text-slate-800"
                                }`}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    {cel.kind === "birthday" ? (
                                        <Cake
                                            className="w-3.5 h-3.5 text-pink-600 shrink-0"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Award
                                            className="w-3.5 h-3.5 text-amber-600 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                    <div className="min-w-0">
                                        <p className="font-medium truncate">{cel.name}</p>
                                        <p className="text-[11px] text-slate-500">
                                            {cel.kind === "birthday"
                                                ? "Cumpleaños"
                                                : `${cel.yearsCount} ${cel.yearsCount === 1 ? "año" : "años"} en el equipo`}
                                        </p>
                                    </div>
                                </div>
                                <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                                        cel.isToday
                                            ? "bg-indigo-700 text-white"
                                            : "bg-slate-100 text-slate-700"
                                    }`}
                                >
                                    {cel.isToday ? "¡Hoy!" : cel.dayMonthLabel}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

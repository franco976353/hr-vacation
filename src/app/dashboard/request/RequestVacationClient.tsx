"use client";

import { useState, useEffect, useActionState, useCallback, useLayoutEffect, useRef } from "react";
import { addDays } from "date-fns";
import { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/Calendar";
import GlowButton from "@/components/ui/GlowButton";
import { submitVacationRequest } from "./actions";
import { calculateVacationDays, calculateSpecialDays } from "@/lib/holidays";
import { AlertCircle, Info } from "lucide-react";

type LicenseType = "vacaciones" | "especial";

export default function RequestVacationClient() {
    const [date, setDate] = useState<DateRange | undefined>({
        from: new Date(),
        to: addDays(new Date(), 5),
    });

    const [type, setType] = useState<LicenseType>("vacaciones");
    const [hoveredType, setHoveredType] = useState<LicenseType | null>(null);
    const [selectedDays, setSelectedDays] = useState(0);
    const [state, formAction, isPending] = useActionState(submitVacationRequest, {});

    const trackRef = useRef<HTMLDivElement>(null);
    const dropletRef = useRef<HTMLSpanElement>(null);
    const btnRefs = useRef<Record<LicenseType, HTMLButtonElement | null>>({
        vacaciones: null,
        especial: null,
    });
    const [droplet, setDroplet] = useState({
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        visible: false,
        ready: false,
    });

    const from = date?.from;
    const to = date?.to;

    useEffect(() => {
        if (from && to) {
            const days =
                type === "vacaciones"
                    ? calculateVacationDays(from, to)
                    : calculateSpecialDays(from, to);
            setSelectedDays(days);
        } else {
            setSelectedDays(0);
        }
    }, [from, to, type]);

    const targetType = hoveredType ?? type;

    const measure = useCallback((t: LicenseType) => {
        const track = trackRef.current;
        const el = btnRefs.current[t];
        if (!track || !el) return;

        const trackRect = track.getBoundingClientRect();
        const itemRect = el.getBoundingClientRect();
        if (trackRect.width === 0 || itemRect.width === 0) return;

        const left = itemRect.left - trackRect.left - track.clientLeft;
        const top = itemRect.top - trackRect.top - track.clientTop;

        setDroplet((prev) => ({
            left,
            top,
            width: itemRect.width,
            height: itemRect.height,
            visible: true,
            ready: prev.visible ? true : prev.ready,
        }));
    }, []);

    useLayoutEffect(() => {
        measure(targetType);
    }, [targetType, measure]);

    useEffect(() => {
        const id = requestAnimationFrame(() => {
            setDroplet((prev) => (prev.visible && !prev.ready ? { ...prev, ready: true } : prev));
        });
        return () => cancelAnimationFrame(id);
    }, [droplet.visible]);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const ro = new ResizeObserver(() => measure(targetType));
        ro.observe(track);
        return () => ro.disconnect();
    }, [targetType, measure]);

    function updateCaustic(clientX: number, clientY: number, t: LicenseType) {
        const dropEl = dropletRef.current;
        const targetEl = btnRefs.current[t];
        if (!dropEl || !targetEl) return;

        const rect = targetEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
            const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
            dropEl.style.setProperty("--lx", `${x.toFixed(1)}%`);
            dropEl.style.setProperty("--ly", `${y.toFixed(1)}%`);
        }
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-6">
                <Calendar
                    mode="range"
                    selected={date}
                    onSelect={setDate}
                    className="w-full"
                    numberOfMonths={1}
                />
            </div>

            <div className="md:col-span-6 glass-card rounded-3xl p-6 sm:p-8">
                <form action={formAction} className="flex flex-col gap-5">
                    <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-200/70">
                        Resumen de la solicitud
                    </h2>

                    {state?.error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2.5 p-3.5 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{state.error}</span>
                        </div>
                    )}

                    <div>
                        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 block mb-2">
                            Tipo de licencia
                        </label>
                        <div
                            ref={trackRef}
                            role="radiogroup"
                            aria-label="Tipo de licencia"
                            onPointerMove={(e) => updateCaustic(e.clientX, e.clientY, hoveredType ?? type)}
                            onPointerLeave={() => setHoveredType(null)}
                            className="grid grid-cols-2 gap-2 liquid-glass-track p-1.5 rounded-2xl"
                        >
                            <span
                                ref={dropletRef}
                                aria-hidden="true"
                                data-ready={droplet.ready ? "true" : "false"}
                                className="liquid-glass-droplet pointer-events-none absolute left-0 top-0 rounded-xl z-0"
                                style={{
                                    width: `${droplet.width}px`,
                                    height: `${droplet.height}px`,
                                    transform: `translate3d(${droplet.left}px, ${droplet.top}px, 0)`,
                                    opacity: droplet.visible ? 1 : 0,
                                }}
                            />
                            <button
                                ref={(n) => {
                                    btnRefs.current.vacaciones = n;
                                }}
                                type="button"
                                role="radio"
                                aria-checked={type === "vacaciones"}
                                onClick={() => setType("vacaciones")}
                                onPointerEnter={(e) => {
                                    setHoveredType("vacaciones");
                                    updateCaustic(e.clientX, e.clientY, "vacaciones");
                                }}
                                className={`relative z-10 py-2.5 px-3 text-sm rounded-xl font-medium transition-colors duration-200 cursor-pointer select-none ${
                                    type === "vacaciones"
                                        ? "text-blue-900"
                                        : hoveredType === "vacaciones"
                                          ? "text-slate-950"
                                          : "text-slate-600"
                                }`}
                            >
                                Vacaciones
                            </button>
                            <button
                                ref={(n) => {
                                    btnRefs.current.especial = n;
                                }}
                                type="button"
                                role="radio"
                                aria-checked={type === "especial"}
                                onClick={() => setType("especial")}
                                onPointerEnter={(e) => {
                                    setHoveredType("especial");
                                    updateCaustic(e.clientX, e.clientY, "especial");
                                }}
                                className={`relative z-10 py-2.5 px-3 text-sm rounded-xl font-medium transition-colors duration-200 cursor-pointer select-none ${
                                    type === "especial"
                                        ? "text-blue-900"
                                        : hoveredType === "especial"
                                          ? "text-slate-950"
                                          : "text-slate-600"
                                }`}
                            >
                                Licencia especial
                            </button>
                        </div>

                        {type === "especial" && (
                            <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
                                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                                Día de estudio, turno médico, fallecimiento de familiar u otros motivos especiales (días hábiles).
                            </p>
                        )}

                        <input type="hidden" name="type" value={type} />
                        <input type="hidden" name="startDate" value={from?.toISOString() || ""} />
                        <input type="hidden" name="endDate" value={to?.toISOString() || ""} />
                        <input type="hidden" name="selectedDays" value={selectedDays} />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="glass-subtle p-3.5 rounded-xl">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Desde
                            </p>
                            <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                                {from ? from.toLocaleDateString("es-AR") : "-"}
                            </p>
                        </div>
                        <div className="glass-subtle p-3.5 rounded-xl">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Hasta
                            </p>
                            <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                                {to ? to.toLocaleDateString("es-AR") : "-"}
                            </p>
                        </div>
                    </div>

                    <div className="bg-gradient-to-br from-blue-600/10 via-cyan-500/10 to-indigo-600/5 p-4 rounded-2xl border border-blue-300/60 flex justify-between items-center">
                        <div>
                            <span className="text-sm font-medium text-slate-800 block">
                                Días a descontar
                            </span>
                            <span className="text-xs text-slate-500">
                                {type === "vacaciones" ? "Días corridos" : "Días hábiles"}
                            </span>
                        </div>
                        <span className="text-3xl font-semibold text-blue-800 tabular-nums">
                            {selectedDays}
                        </span>
                    </div>

                    <GlowButton
                        type="submit"
                        variant="primary"
                        className="w-full py-2.5 mt-1"
                        disabled={!from || !to || selectedDays <= 0 || isPending}
                    >
                        {isPending ? "Enviando solicitud..." : "Confirmar solicitud"}
                    </GlowButton>
                </form>
            </div>
        </div>
    );
}

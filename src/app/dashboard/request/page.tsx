"use client";

import { useState, useEffect, useActionState } from "react";
import { addDays } from "date-fns";
import { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/Calendar";
import GlowButton from "@/components/ui/GlowButton";
import Link from "next/link";
import { submitVacationRequest } from "./actions";
import { calculateVacationDays, calculateSpecialDays } from "@/lib/holidays";
import { AlertCircle, ArrowLeft, Info } from "lucide-react";

export default function RequestVacationPage() {
    const [date, setDate] = useState<DateRange | undefined>({
        from: new Date(),
        to: addDays(new Date(), 5),
    });

    const [type, setType] = useState<"vacaciones" | "especial">("vacaciones");
    const [selectedDays, setSelectedDays] = useState(0);
    const [state, formAction, isPending] = useActionState(submitVacationRequest, {});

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

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition"
                    >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        Volver al panel
                    </Link>
                    <span className="text-sm font-semibold text-slate-900">Nueva Solicitud</span>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        Solicitar licencia o vacaciones
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Selecciona el rango de fechas en el calendario y confirma el tipo de licencia.
                    </p>
                </div>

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

                    <div className="md:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                        <form action={formAction} className="flex flex-col gap-5">
                            <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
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
                                <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                    <button
                                        type="button"
                                        onClick={() => setType("vacaciones")}
                                        className={`py-2.5 px-3 text-sm rounded-lg font-medium transition ${
                                            type === "vacaciones"
                                                ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                                                : "text-slate-600 hover:text-slate-900"
                                        }`}
                                    >
                                        Vacaciones
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setType("especial")}
                                        className={`py-2.5 px-3 text-sm rounded-lg font-medium transition ${
                                            type === "especial"
                                                ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                                                : "text-slate-600 hover:text-slate-900"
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
                                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                        Desde
                                    </p>
                                    <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                                        {from ? from.toLocaleDateString("es-AR") : "-"}
                                    </p>
                                </div>
                                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                        Hasta
                                    </p>
                                    <p className="font-semibold text-slate-900 mt-1 tabular-nums">
                                        {to ? to.toLocaleDateString("es-AR") : "-"}
                                    </p>
                                </div>
                            </div>

                            <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-200/80 flex justify-between items-center">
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
            </main>
        </div>
    );
}

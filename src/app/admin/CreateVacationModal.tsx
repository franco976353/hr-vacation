"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertCircle, CalendarPlus, CheckCircle2 } from "lucide-react";
import { createAdminVacationRequestAction, type ActionFeedback } from "./actions";
import { calculateSpecialDays, calculateVacationDays } from "@/lib/holidays";
import type { SafeAdminUser } from "./AdminDashboardClient";
import ModalDialog from "@/components/ui/ModalDialog";

interface CreateVacationModalProps {
    users: SafeAdminUser[];
    isSuperAdmin: boolean;
}

const initialState: ActionFeedback = {};

export default function CreateVacationModal({ users, isSuperAdmin }: CreateVacationModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [requestType, setRequestType] = useState<"vacaciones" | "especial">("vacaciones");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [employeeNote, setEmployeeNote] = useState("");
    const [deductBalance, setDeductBalance] = useState(true);

    const [state, formAction, isPending] = useActionState(
        createAdminVacationRequestAction,
        initialState
    );

    const activeUsers = users.filter((u) => u.isActive);

    let previewDays = 0;
    if (startDate && endDate) {
        const s = new Date(`${startDate}T12:00:00.000Z`);
        const e = new Date(`${endDate}T12:00:00.000Z`);
        if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e >= s) {
            previewDays =
                requestType === "vacaciones"
                    ? calculateVacationDays(s, e)
                    : calculateSpecialDays(s, e);
        }
    }

    useEffect(() => {
        if (state.success) {
            const timer = setTimeout(() => {
                setIsOpen(false);
                setStartDate("");
                setEndDate("");
                setEmployeeNote("");
            }, 1400);
            return () => clearTimeout(timer);
        }
    }, [state.success]);

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white px-3.5 py-2 rounded-xl text-xs font-medium shadow-xs transition whitespace-nowrap"
            >
                <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                Cargar licencia
            </button>

            <ModalDialog
                open={isOpen}
                onClose={() => setIsOpen(false)}
                title="Cargar vacaciones o licencia"
                subtitle="El cálculo de días y la validación de saldos se ejecutan atómicamente en el servidor."
            >
                {state.error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2 p-3 mb-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                    >
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{state.error}</span>
                    </div>
                )}
                {state.success && (
                    <div
                        role="status"
                        className="flex items-start gap-2 p-3 mb-4 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl"
                    >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{state.success}</span>
                    </div>
                )}

                <form action={formAction} className="space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Empleado
                        </label>
                        <select
                            name="userId"
                            required
                            className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        >
                            <option value="">Selecciona un empleado...</option>
                            {activeUsers.map((u) => {
                                const label = `${u.name ?? ""} ${u.surname ?? ""}`.trim() || u.email;
                                return (
                                    <option key={u.id} value={u.id}>
                                        {label} ({u.email})
                                        {isSuperAdmin ? ` · ${u.organizationName}` : ""} — [C:{u.saldo_dias_corridos} / E:{u.saldo_dias_habiles}]
                                    </option>
                                );
                            })}
                        </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Tipo de licencia
                            </label>
                            <select
                                name="requestType"
                                value={requestType}
                                onChange={(e) =>
                                    setRequestType(e.target.value as "vacaciones" | "especial")
                                }
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            >
                                <option value="vacaciones">Vacaciones (corridos)</option>
                                <option value="especial">Licencia especial (hábiles)</option>
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Estado inicial
                            </label>
                            <select
                                name="status"
                                defaultValue="APPROVED"
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            >
                                <option value="APPROVED">Aprobada</option>
                                <option value="PENDING">Pendiente</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Fecha inicio
                            </label>
                            <input
                                type="date"
                                name="startDate"
                                required
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Fecha fin
                            </label>
                            <input
                                type="date"
                                name="endDate"
                                required
                                min={startDate || undefined}
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                    </div>

                    <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-3 flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-700">
                            Días estimados ({requestType === "vacaciones" ? "corridos" : "hábiles"}):
                        </span>
                        <span className="text-xl font-semibold text-blue-800 tabular-nums">
                            {previewDays}
                        </span>
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-medium text-slate-700">
                                Motivo / Observación (opcional)
                            </label>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                                {employeeNote.length}/300
                            </span>
                        </div>
                        <textarea
                            name="employeeNote"
                            value={employeeNote}
                            onChange={(e) => setEmployeeNote(e.target.value)}
                            maxLength={300}
                            placeholder="Ej: Licencia acordada por examen / carga administrativa..."
                            className="glass-input glass-textarea rounded-xl px-3.5 py-2.5 text-sm"
                        />
                    </div>

                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={deductBalance}
                            onChange={(e) => setDeductBalance(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <input
                            type="hidden"
                            name="deductBalance"
                            value={deductBalance ? "true" : "false"}
                        />
                        <span className="text-xs text-slate-700 leading-relaxed">
                            Descontar automáticamente del saldo del empleado.{" "}
                            <span className="text-slate-500">
                                (Desmarca solo si es una carga histórica ya descontada.)
                            </span>
                        </span>
                    </label>

                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isPending || previewDays <= 0}
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition disabled:opacity-50"
                        >
                            {isPending ? "Guardando..." : "Confirmar carga"}
                        </button>
                    </div>
                </form>
            </ModalDialog>
        </>
    );
}

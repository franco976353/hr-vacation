"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";
import { rejectVacationRequestWithReasonAction, type ActionFeedback } from "./actions";

interface RejectRequestModalProps {
    requestId: string;
    employeeLabel: string;
    periodLabel: string;
}

const initialState: ActionFeedback = {};

export default function RejectRequestModal({
    requestId,
    employeeLabel,
    periodLabel,
}: RejectRequestModalProps) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [state, formAction, isPending] = useActionState(
        rejectVacationRequestWithReasonAction,
        initialState
    );

    useEffect(() => {
        if (state.success && open) {
            const t = setTimeout(() => {
                setOpen(false);
                setReason("");
            }, 900);
            return () => clearTimeout(t);
        }
    }, [state.success, open]);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="text-rose-800 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-200 transition cursor-pointer"
            >
                Rechazar
            </button>

            <ModalDialog
                open={open}
                onClose={() => !isPending && setOpen(false)}
                title="Rechazar solicitud"
                subtitle="Se reintegrarán automáticamente los días al colaborador y se le enviará una notificación por correo electrónico."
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

                <div className="glass-subtle rounded-xl p-3.5 mb-4 text-xs text-slate-700 space-y-1">
                    <p>
                        <span className="font-semibold text-slate-900">Colaborador:</span>{" "}
                        {employeeLabel}
                    </p>
                    <p>
                        <span className="font-semibold text-slate-900">Período:</span> {periodLabel}
                    </p>
                </div>

                <form action={formAction} className="space-y-4">
                    <input type="hidden" name="requestId" value={requestId} />

                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label
                                htmlFor={`reject-reason-${requestId}`}
                                className="text-xs font-medium text-slate-700"
                            >
                                Motivo del rechazo (opcional, visible para el colaborador)
                            </label>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                                {reason.length}/300
                            </span>
                        </div>
                        <textarea
                            id={`reject-reason-${requestId}`}
                            name="rejectionReason"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={300}
                            placeholder="Ej: Coincide con cierre operativo del equipo; por favor reprogramar para la semana siguiente."
                            className="glass-input glass-textarea rounded-xl px-3.5 py-2.5 text-sm"
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setOpen(false)}
                            className="liquid-glass-btn px-4 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer disabled:opacity-50"
                        >
                            {isPending ? "Rechazando..." : "Confirmar rechazo"}
                        </button>
                    </div>
                </form>
            </ModalDialog>
        </>
    );
}

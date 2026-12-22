"use client";

import { useRef, useState } from "react";
import { AlertCircle, Ban } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";
import { cancelOwnVacationRequestAction } from "./actions";

interface CancelRequestButtonProps {
    requestId: string;
    periodLabel: string;
    daysLabel: string;
}

export default function CancelRequestButton({
    requestId,
    periodLabel,
    daysLabel,
}: CancelRequestButtonProps) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const lockRef = useRef(false);

    async function handleConfirm() {
        if (lockRef.current) return;
        lockRef.current = true;
        setLoading(true);
        setError(null);

        try {
            const res = await cancelOwnVacationRequestAction(requestId);
            if (res.error) {
                setError(res.error);
            } else {
                setOpen(false);
            }
        } catch {
            setError("No se pudo cancelar la solicitud.");
        } finally {
            setLoading(false);
            lockRef.current = false;
        }
    }

    return (
        <>
            <button
                type="button"
                onClick={() => {
                    setError(null);
                    setOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-rose-800 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-200 transition cursor-pointer"
            >
                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                Cancelar
            </button>

            <ModalDialog
                open={open}
                onClose={() => !loading && setOpen(false)}
                title="Cancelar solicitud pendiente"
                subtitle="Esta acción anulará la solicitud y reintegrará los días inmediatamente a tu saldo disponible."
            >
                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2 p-3 mb-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                    >
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}

                <div className="glass-subtle rounded-xl p-3.5 mb-5 text-xs text-slate-700 space-y-1">
                    <p>
                        <span className="font-semibold text-slate-900">Período:</span> {periodLabel}
                    </p>
                    <p>
                        <span className="font-semibold text-slate-900">Saldo a reintegrar:</span>{" "}
                        {daysLabel}
                    </p>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => setOpen(false)}
                        className="liquid-glass-btn px-4 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer disabled:opacity-50"
                    >
                        Conservar solicitud
                    </button>
                    <button
                        type="button"
                        disabled={loading}
                        onClick={handleConfirm}
                        className="px-4 py-2 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer disabled:opacity-50"
                    >
                        {loading ? "Cancelando..." : "Sí, cancelar solicitud"}
                    </button>
                </div>
            </ModalDialog>
        </>
    );
}

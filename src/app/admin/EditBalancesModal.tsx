"use client";

import { useState } from "react";
import { updateBalances } from "./actions";
import ModalDialog from "@/components/ui/ModalDialog";
import { AlertCircle } from "lucide-react";

interface EditBalancesModalProps {
    userId: string;
    userName: string;
    initialCorridos: number;
    initialHabiles: number;
}

export default function EditBalancesModal({
    userId,
    userName,
    initialCorridos,
    initialHabiles,
}: EditBalancesModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [corridos, setCorridos] = useState(initialCorridos.toString());
    const [habiles, setHabiles] = useState(initialHabiles.toString());
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleClose = () => {
        setIsOpen(false);
        setCorridos(initialCorridos.toString());
        setHabiles(initialHabiles.toString());
        setError(null);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setIsLoading(true);

        const c = parseInt(corridos, 10);
        const h = parseInt(habiles, 10);

        if (isNaN(c) || isNaN(h) || c < 0 || c > 365 || h < 0 || h > 365) {
            setError("Los valores deben ser enteros entre 0 y 365.");
            setIsLoading(false);
            return;
        }

        try {
            await updateBalances(userId, c, h);
            setIsOpen(false);
        } catch {
            setError("Ocurrió un error al actualizar los saldos.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 transition"
            >
                Editar saldos
            </button>

            <ModalDialog
                open={isOpen}
                onClose={handleClose}
                title="Editar saldos"
                subtitle={userName}
            >
                <form onSubmit={handleSave} className="space-y-4">
                    {error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{error}</span>
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                            Días corridos
                        </label>
                        <input
                            type="number"
                            min={0}
                            max={365}
                            value={corridos}
                            onChange={(e) => setCorridos(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                            Días especiales (hábiles)
                        </label>
                        <input
                            type="number"
                            min={0}
                            max={365}
                            value={habiles}
                            onChange={(e) => setHabiles(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition"
                            required
                        />
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={handleClose}
                            disabled={isLoading}
                            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition disabled:opacity-50"
                        >
                            {isLoading ? "Guardando..." : "Guardar cambios"}
                        </button>
                    </div>
                </form>
            </ModalDialog>
        </>
    );
}

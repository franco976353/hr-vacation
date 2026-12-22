"use client";

import { useActionState, useId, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";
import { calculateAnnualLctBalances } from "@/lib/holidays";
import { updateUserProfileAction, type ActionFeedback } from "./actions";
import type { SafeAdminUser, SafeOrganization } from "./AdminDashboardClient";

interface EditUserProfileModalProps {
    user: SafeAdminUser;
    organizations: SafeOrganization[];
    isSuperAdmin: boolean;
    currentYear: number;
}

const initialState: ActionFeedback = {};

function toDateInputValue(iso: string | null): string {
    if (!iso) return "";
    return iso.slice(0, 10);
}

export default function EditUserProfileModal({
    user,
    organizations,
    isSuperAdmin,
    currentYear,
}: EditUserProfileModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [joinDateValue, setJoinDateValue] = useState(() => toDateInputValue(user.join_date));
    const formId = useId();

    const [state, formAction, isPending] = useActionState(updateUserProfileAction, initialState);

    const handleOpen = () => {
        setJoinDateValue(toDateInputValue(user.join_date));
        setIsOpen(true);
    };

    const lctPreview = useMemo(() => {
        if (!joinDateValue || !/^\d{4}-\d{2}-\d{2}$/.test(joinDateValue)) return null;
        const dt = new Date(`${joinDateValue}T12:00:00.000Z`);
        if (Number.isNaN(dt.getTime())) return null;
        return calculateAnnualLctBalances(dt, currentYear);
    }, [joinDateValue, currentYear]);

    const fullName = `${user.name ?? ""} ${user.surname ?? ""}`.trim() || user.email;

    return (
        <>
            <button
                type="button"
                onClick={handleOpen}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-900 transition cursor-pointer"
            >
                Editar legajo
            </button>

            <ModalDialog
                open={isOpen}
                onClose={() => setIsOpen(false)}
                title="Editar legajo del colaborador"
                subtitle={`${fullName} · ${user.email}`}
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
                    <input type="hidden" name="userId" value={user.id} />

                    {isSuperAdmin && (
                        <div>
                            <label
                                htmlFor={`${formId}-org`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Organización
                            </label>
                            <select
                                id={`${formId}-org`}
                                name="organizationId"
                                defaultValue={user.organizationId}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            >
                                {organizations.map((org) => (
                                    <option key={org.id} value={org.id}>
                                        {org.name} ({org.domain})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label
                                htmlFor={`${formId}-name`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Nombre <span aria-hidden="true" className="text-rose-600">*</span>
                            </label>
                            <input
                                id={`${formId}-name`}
                                type="text"
                                name="name"
                                required
                                maxLength={80}
                                defaultValue={user.name ?? ""}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor={`${formId}-surname`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Apellido <span aria-hidden="true" className="text-rose-600">*</span>
                            </label>
                            <input
                                id={`${formId}-surname`}
                                type="text"
                                name="surname"
                                required
                                maxLength={80}
                                defaultValue={user.surname ?? ""}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor={`${formId}-position`}
                            className="block text-xs font-medium text-slate-700 mb-1"
                        >
                            Cargo / Puesto <span aria-hidden="true" className="text-rose-600">*</span>
                        </label>
                        <input
                            id={`${formId}-position`}
                            type="text"
                            name="position"
                            required
                            maxLength={100}
                            defaultValue={user.position ?? ""}
                            placeholder="Ej: Analista Contable Senior"
                            className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label
                                htmlFor={`${formId}-join-date`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Fecha de ingreso <span aria-hidden="true" className="text-rose-600">*</span>
                            </label>
                            <input
                                id={`${formId}-join-date`}
                                type="date"
                                name="joinDate"
                                required
                                value={joinDateValue}
                                onChange={(e) => setJoinDateValue(e.target.value)}
                                aria-describedby={`${formId}-lct-hint`}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor={`${formId}-birthday`}
                                className="block text-xs font-medium text-slate-700 mb-1"
                            >
                                Fecha de nacimiento (opcional)
                            </label>
                            <input
                                id={`${formId}-birthday`}
                                type="date"
                                name="birthday"
                                defaultValue={toDateInputValue(user.birthday)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                    </div>

                    <p
                        id={`${formId}-lct-hint`}
                        className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5"
                    >
                        {lctPreview ? (
                            <>
                                Antigüedad al 31/12/{currentYear}:{" "}
                                <strong className="text-slate-900">
                                    {lctPreview.seniorityYears} año(s)
                                </strong>{" "}
                                · Escala anual LCT:{" "}
                                <strong className="text-blue-800">
                                    {lctPreview.corridos} corridos / {lctPreview.habiles} especiales
                                </strong>
                                . (Los saldos vigentes se ajustan desde &quot;Editar saldos&quot; o en la renovación anual).
                            </>
                        ) : (
                            "Selecciona la fecha de ingreso para calcular automáticamente su escala de antigüedad LCT."
                        )}
                    </p>

                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition cursor-pointer"
                        >
                            Cerrar
                        </button>
                        <button
                            type="submit"
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition cursor-pointer disabled:opacity-50"
                        >
                            {isPending ? "Guardando..." : "Guardar legajo"}
                        </button>
                    </div>
                </form>
            </ModalDialog>
        </>
    );
}

"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import { createDirectUserAction, type ActionFeedback } from "./actions";
import type { SafeOrganization } from "./AdminDashboardClient";
import ModalDialog from "@/components/ui/ModalDialog";
import CopyLinkBox from "@/components/ui/CopyLinkBox";

interface CreateUserModalProps {
    organizations: SafeOrganization[];
    isSuperAdmin: boolean;
}

const initialState: ActionFeedback = {};

function calculateSuggestedBalances(joinDateStr: string): { corridos: number; habiles: number } {
    if (!joinDateStr) return { corridos: 14, habiles: 5 };
    const joinDate = new Date(
        joinDateStr.length === 7 ? `${joinDateStr}-01T12:00:00.000Z` : `${joinDateStr}T12:00:00.000Z`
    );
    if (Number.isNaN(joinDate.getTime())) return { corridos: 14, habiles: 5 };

    const today = new Date();
    let years = today.getFullYear() - joinDate.getFullYear();
    const m = today.getMonth() - joinDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < joinDate.getDate())) {
        years--;
    }
    years = Math.max(0, years);

    if (years >= 20) return { corridos: 35, habiles: 10 };
    if (years >= 10) return { corridos: 28, habiles: 10 };
    if (years >= 5) return { corridos: 21, habiles: 5 };
    return { corridos: 14, habiles: 5 };
}

export default function CreateUserModal({ organizations, isSuperAdmin }: CreateUserModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [joinDate, setJoinDate] = useState("");
    const [saldoCorridos, setSaldoCorridos] = useState("14");
    const [saldoHabiles, setSaldoHabiles] = useState("5");

    const [state, formAction, isPending] = useActionState(createDirectUserAction, initialState);

    const handleJoinDateChange = (val: string) => {
        setJoinDate(val);
        const suggested = calculateSuggestedBalances(val);
        setSaldoCorridos(String(suggested.corridos));
        setSaldoHabiles(String(suggested.habiles));
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white px-3.5 py-2 rounded-xl text-xs font-medium shadow-xs transition whitespace-nowrap"
            >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                Alta personal
            </button>

            <ModalDialog
                open={isOpen}
                onClose={() => setIsOpen(false)}
                title="Dar de alta personal"
                subtitle="Crea el legajo completo al instante y envía un enlace de 48h para que el colaborador configure su contraseña."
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
                        className="p-3.5 mb-4 text-xs text-emerald-900 bg-emerald-50/90 border border-emerald-200 rounded-xl"
                    >
                        <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <p className="font-medium">{state.success}</p>
                        </div>
                        {state.devInviteUrl && (
                            <CopyLinkBox
                                url={state.devInviteUrl}
                                warning={state.warning}
                                label="Enlace único para configurar contraseña (48 h)"
                            />
                        )}
                    </div>
                )}

                <form action={formAction} className="space-y-4">
                    {isSuperAdmin && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                    Organización
                                </label>
                                <select
                                    name="organizationId"
                                    required
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                >
                                    <option value="">Selecciona...</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name} ({org.domain})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                    Rol
                                </label>
                                <select
                                    name="role"
                                    defaultValue="EMPLOYEE"
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                >
                                    <option value="EMPLOYEE">Colaborador (EMPLOYEE)</option>
                                    <option value="ADMIN">Administrador (ADMIN)</option>
                                </select>
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Correo corporativo
                        </label>
                        <input
                            type="email"
                            name="email"
                            required
                            maxLength={254}
                            placeholder="colaborador@empresa.com"
                            className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Nombre
                            </label>
                            <input
                                type="text"
                                name="name"
                                required
                                maxLength={80}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Apellido
                            </label>
                            <input
                                type="text"
                                name="surname"
                                required
                                maxLength={80}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Cargo / Puesto
                        </label>
                        <input
                            type="text"
                            name="position"
                            required
                            maxLength={100}
                            placeholder="Ej: Ejecutivo Comercial"
                            className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Fecha de ingreso
                            </label>
                            <input
                                type="date"
                                name="joinDate"
                                required
                                value={joinDate}
                                onChange={(e) => handleJoinDateChange(e.target.value)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                Nacimiento (opcional)
                            </label>
                            <input
                                type="date"
                                name="birthday"
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Días corridos
                            </label>
                            <input
                                type="number"
                                name="saldoCorridos"
                                required
                                min={0}
                                max={365}
                                value={saldoCorridos}
                                onChange={(e) => setSaldoCorridos(e.target.value)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-blue-600"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Días especiales
                            </label>
                            <input
                                type="number"
                                name="saldoHabiles"
                                required
                                min={0}
                                max={365}
                                value={saldoHabiles}
                                onChange={(e) => setSaldoHabiles(e.target.value)}
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-blue-600"
                            />
                        </div>
                        <p className="col-span-2 text-[11px] text-slate-500">
                            Se sugieren según antigüedad; puedes ajustarlos manualmente.
                        </p>
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
                        >
                            Cerrar
                        </button>
                        <button
                            type="submit"
                            disabled={isPending}
                            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition disabled:opacity-50"
                        >
                            {isPending ? "Guardando..." : "Confirmar alta"}
                        </button>
                    </div>
                </form>
            </ModalDialog>
        </>
    );
}

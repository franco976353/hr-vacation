"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, User } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";
import { changeOwnPasswordAction, type ChangePasswordFeedback } from "@/actions/auth-actions";

type UserStats = {
    name: string | null;
    surname: string | null;
    position: string | null;
    join_date: Date | null;
    birthday?: Date | null;
};

const initialPwdState: ChangePasswordFeedback = {};

export default function MyDataModal({
    userStats,
    email,
    organizationName,
}: {
    userStats: UserStats;
    email: string;
    organizationName?: string;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [showPwdForm, setShowPwdForm] = useState(false);
    const [showPasswords, setShowPasswords] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);

    const [pwdState, pwdFormAction, isPending] = useActionState(
        changeOwnPasswordAction,
        initialPwdState
    );

    useEffect(() => {
        if (pwdState.success) {
            formRef.current?.reset();
        }
    }, [pwdState.success]);

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                title="Ver mis datos y seguridad"
                aria-label="Ver mis datos personales y seguridad"
                className="liquid-glass-btn p-2 rounded-xl text-slate-700 hover:text-slate-950 cursor-pointer"
            >
                <User className="w-4 h-4" aria-hidden="true" />
            </button>

            <ModalDialog
                open={isOpen}
                onClose={() => {
                    if (!isPending) {
                        setIsOpen(false);
                        setShowPasswords(false);
                    }
                }}
                title="Mi perfil y seguridad"
                subtitle="Información registrada en tu legajo laboral y gestión de contraseña."
            >
                <dl className="divide-y divide-slate-100 text-sm">
                    <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-slate-500">Nombre completo</dt>
                        <dd className="font-medium text-slate-900 text-right">
                            {userStats?.name} {userStats?.surname}
                        </dd>
                    </div>
                    {organizationName && (
                        <div className="py-2.5 flex justify-between gap-4">
                            <dt className="text-slate-500">Organización</dt>
                            <dd className="font-medium text-slate-900 text-right">{organizationName}</dd>
                        </div>
                    )}
                    <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-slate-500">Cargo / Puesto</dt>
                        <dd className="font-medium text-slate-900 text-right">
                            {userStats?.position || "-"}
                        </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-slate-500">Fecha de ingreso</dt>
                        <dd className="font-medium text-slate-900 tabular-nums text-right">
                            {userStats?.join_date
                                ? new Date(userStats.join_date).toLocaleDateString("es-AR", {
                                      timeZone: "UTC",
                                  })
                                : "-"}
                        </dd>
                    </div>
                    {userStats?.birthday && (
                        <div className="py-2.5 flex justify-between gap-4">
                            <dt className="text-slate-500">Fecha de nacimiento</dt>
                            <dd className="font-medium text-slate-900 tabular-nums text-right">
                                {new Date(userStats.birthday).toLocaleDateString("es-AR", {
                                    timeZone: "UTC",
                                })}
                            </dd>
                        </div>
                    )}
                    <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-slate-500">Correo</dt>
                        <dd className="font-medium text-blue-700 truncate text-right">{email}</dd>
                    </div>
                </dl>

                <div className="mt-5 pt-4 border-t border-slate-200/80">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <KeyRound className="w-4 h-4 text-blue-700" aria-hidden="true" />
                            <span className="text-sm font-semibold text-slate-900">
                                Seguridad de la cuenta
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowPwdForm((prev) => !prev)}
                            aria-expanded={showPwdForm}
                            className="liquid-glass-btn px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                        >
                            {showPwdForm ? "Ocultar formulario" : "Cambiar mi contraseña"}
                        </button>
                    </div>

                    {showPwdForm && (
                        <form ref={formRef} action={pwdFormAction} className="mt-4 space-y-3.5">
                            {/* Identificador de cuenta para gestores de contraseñas del navegador */}
                            <input
                                type="email"
                                name="username"
                                value={email}
                                autoComplete="username"
                                readOnly
                                tabIndex={-1}
                                aria-hidden="true"
                                className="sr-only"
                            />

                            {pwdState.error && (
                                <div
                                    role="alert"
                                    className="flex items-start gap-2 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                                >
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                                    <span>{pwdState.error}</span>
                                </div>
                            )}

                            {pwdState.success && (
                                <div
                                    role="status"
                                    className="flex items-start gap-2 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl"
                                >
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                                    <span>{pwdState.success}</span>
                                </div>
                            )}

                            <div>
                                <label
                                    htmlFor="profile-current-password"
                                    className="block text-xs font-medium text-slate-700 mb-1"
                                >
                                    Contraseña actual
                                </label>
                                <input
                                    id="profile-current-password"
                                    name="currentPassword"
                                    type={showPasswords ? "text" : "password"}
                                    autoComplete="current-password"
                                    enterKeyHint="next"
                                    required
                                    maxLength={128}
                                    className="w-full glass-input rounded-xl px-3.5 py-2 text-sm"
                                />
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label
                                        htmlFor="profile-new-password"
                                        className="block text-xs font-medium text-slate-700"
                                    >
                                        Nueva contraseña
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setShowPasswords((v) => !v)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                                    >
                                        {showPasswords ? (
                                            <>
                                                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                                Ocultar
                                            </>
                                        ) : (
                                            <>
                                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                                Mostrar
                                            </>
                                        )}
                                    </button>
                                </div>
                                <input
                                    id="profile-new-password"
                                    name="newPassword"
                                    type={showPasswords ? "text" : "password"}
                                    autoComplete="new-password"
                                    enterKeyHint="done"
                                    required
                                    minLength={12}
                                    maxLength={128}
                                    placeholder="Mín. 12 caracteres, mayúscula, minúscula y número"
                                    className="w-full glass-input rounded-xl px-3.5 py-2 text-sm"
                                />
                            </div>

                            <div className="flex justify-end pt-1">
                                <button
                                    type="submit"
                                    disabled={isPending}
                                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-xs font-medium transition cursor-pointer disabled:opacity-50"
                                >
                                    {isPending ? "Actualizando..." : "Guardar nueva contraseña"}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </ModalDialog>
        </>
    );
}

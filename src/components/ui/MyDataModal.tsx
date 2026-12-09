"use client";

import { useState } from "react";
import { User } from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";

type UserStats = {
    name: string | null;
    surname: string | null;
    position: string | null;
    join_date: Date | null;
    birthday?: Date | null;
};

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

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                title="Ver mis datos"
                aria-label="Ver mis datos personales"
                className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition"
            >
                <User className="w-4 h-4" aria-hidden="true" />
            </button>

            <ModalDialog
                open={isOpen}
                onClose={() => setIsOpen(false)}
                title="Mis datos personales"
                subtitle="Información registrada en tu legajo laboral."
            >
                <dl className="divide-y divide-slate-100 text-sm">
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-500">Nombre completo</dt>
                        <dd className="font-medium text-slate-900 text-right">
                            {userStats?.name} {userStats?.surname}
                        </dd>
                    </div>
                    {organizationName && (
                        <div className="py-3 flex justify-between gap-4">
                            <dt className="text-slate-500">Organización</dt>
                            <dd className="font-medium text-slate-900 text-right">{organizationName}</dd>
                        </div>
                    )}
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-500">Cargo / Puesto</dt>
                        <dd className="font-medium text-slate-900 text-right">
                            {userStats?.position || "-"}
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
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
                        <div className="py-3 flex justify-between gap-4">
                            <dt className="text-slate-500">Fecha de nacimiento</dt>
                            <dd className="font-medium text-slate-900 tabular-nums text-right">
                                {new Date(userStats.birthday).toLocaleDateString("es-AR", {
                                    timeZone: "UTC",
                                })}
                            </dd>
                        </div>
                    )}
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-500">Correo</dt>
                        <dd className="font-medium text-blue-700 truncate text-right">{email}</dd>
                    </div>
                </dl>
            </ModalDialog>
        </>
    );
}

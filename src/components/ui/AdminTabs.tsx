"use client";

import { useState } from "react";
import { Users, FileText, UserPlus } from "lucide-react";

interface AdminTabsProps {
    usersContent: React.ReactNode;
    requestsContent: React.ReactNode;
    invitationsContent: React.ReactNode;
    usersCount: number;
    pendingCount: number;
    activeInvitesCount: number;
}

export default function AdminTabs({
    usersContent,
    requestsContent,
    invitationsContent,
    usersCount,
    pendingCount,
    activeInvitesCount,
}: AdminTabsProps) {
    const [active, setActive] = useState<"users" | "requests" | "invitations">("users");

    return (
        <div className="w-full">
            <div
                role="tablist"
                aria-label="Secciones de administración"
                className="flex items-center gap-1 border-b border-slate-200 mb-6 overflow-x-auto"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={active === "users"}
                    onClick={() => setActive("users")}
                    className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                        active === "users"
                            ? "border-blue-700 text-blue-700"
                            : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                    }`}
                >
                    <Users className="w-4 h-4" aria-hidden="true" />
                    Directorio
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 tabular-nums">
                        {usersCount}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={active === "requests"}
                    onClick={() => setActive("requests")}
                    className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                        active === "requests"
                            ? "border-blue-700 text-blue-700"
                            : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                    }`}
                >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    Solicitudes
                    {pendingCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 tabular-nums">
                            {pendingCount} pend.
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={active === "invitations"}
                    onClick={() => setActive("invitations")}
                    className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                        active === "invitations"
                            ? "border-blue-700 text-blue-700"
                            : "border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300"
                    }`}
                >
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    Invitaciones y Organizaciones
                    {activeInvitesCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-900 tabular-nums">
                            {activeInvitesCount}
                        </span>
                    )}
                </button>
            </div>

            <div className="w-full">
                {active === "users" && usersContent}
                {active === "requests" && requestsContent}
                {active === "invitations" && invitationsContent}
            </div>
        </div>
    );
}

"use client";

import { useActionState, useState } from "react";
import {
    Clock,
    CheckCircle2,
    XCircle,
    Search,
    Download,
    Filter,
    ShieldPlus,
    UserPlus,
    Building2,
    Ban,
    AlertCircle,
    AlertTriangle,
    CalendarPlus,
    FileCheck2,
    MessageSquareText,
    Paperclip,
} from "lucide-react";
import Link from "next/link";
import type { HolidayRecordDTO } from "@/lib/annual-automation";
import AdminTabs from "@/components/ui/AdminTabs";
import CopyLinkBox from "@/components/ui/CopyLinkBox";
import EditBalancesModal from "./EditBalancesModal";
import EditUserProfileModal from "./EditUserProfileModal";
import CreateVacationModal from "./CreateVacationModal";
import CreateUserModal from "./CreateUserModal";
import ImportUsersModal from "./ImportUsersModal";
import RejectRequestModal from "./RejectRequestModal";
import HolidaysAndRenewalTab from "./HolidaysAndRenewalTab";
import AuditLogsTab, { type SafeAuditLogItem } from "./AuditLogsTab";
import AnalyticsTab from "./AnalyticsTab";
import {
    createOrganizationAction,
    inviteAdminAction,
    inviteEmployeeAction,
    revokeInvitationAction,
    toggleAdminRole,
    toggleUserActiveAction,
    updateRequestStatus,
    type ActionFeedback,
} from "./actions";

export interface SafeAdminUser {
    id: string;
    email: string;
    name: string | null;
    surname: string | null;
    position: string | null;
    join_date: string | null;
    birthday: string | null;
    role: string;
    isActive: boolean;
    organizationId: string;
    organizationName: string;
    saldo_dias_corridos: number;
    saldo_dias_habiles: number;
    lastBalanceRenewalYear: number | null;
}

export interface SafeAdminRequest {
    id: string;
    requestType: string;
    daysUsedCorridos: number;
    daysUsedHabiles: number;
    employeeNote: string | null;
    rejectionReason: string | null;
    status: string;
    startDate: string;
    endDate: string;
    createdAt: string;
    attachment: {
        id: string;
        originalName: string;
        sizeBytes: number;
    } | null;
    user: {
        id: string;
        email: string;
        name: string | null;
        surname: string | null;
        position: string | null;
        organizationId: string;
        organizationName: string;
    };
}

export interface SafeInvitation {
    id: string;
    email: string;
    role: string;
    presetName: string | null;
    presetSurname: string | null;
    presetPosition: string | null;
    organizationName: string;
    invitedByLabel: string;
    expiresAt: string;
    usedAt: string | null;
    revokedAt: string | null;
    createdAt: string;
}

export interface SafeOrganization {
    id: string;
    name: string;
    domain: string;
    autoRenewBalances: boolean;
}

function sanitizeCsvCell(value: unknown): string {
    const str = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
}

const initialFeedback: ActionFeedback = {};

export default function AdminDashboardClient({
    currentUserId,
    currentUserRole,
    callerOrganizationId,
    currentYear,
    organizations,
    holidays,
    auditLogs,
    users,
    requests,
    invitations,
}: {
    currentUserId: string;
    currentUserRole: string;
    callerOrganizationId: string;
    currentYear: number;
    organizations: SafeOrganization[];
    holidays: HolidayRecordDTO[];
    auditLogs: SafeAuditLogItem[];
    users: SafeAdminUser[];
    requests: SafeAdminRequest[];
    invitations: SafeInvitation[];
}) {
    const isSuperAdmin = currentUserRole === "SUPER_ADMIN";
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");

    const [orgState, orgAction, orgPending] = useActionState(createOrganizationAction, initialFeedback);
    const [adminInviteState, adminInviteAction, adminInvitePending] = useActionState(
        inviteAdminAction,
        initialFeedback
    );
    const [empInviteState, empInviteAction, empInvitePending] = useActionState(
        inviteEmployeeAction,
        initialFeedback
    );

    const filteredUsers = users.filter((u) =>
        `${u.name ?? ""} ${u.surname ?? ""} ${u.email} ${u.position ?? ""} ${u.organizationName}`
            .toLowerCase()
            .includes(searchTerm.toLowerCase())
    );

    const filteredRequests = requests.filter((req) => {
        const matchSearch = `${req.user.name ?? ""} ${req.user.surname ?? ""} ${req.user.organizationName}`
            .toLowerCase()
            .includes(searchTerm.toLowerCase());
        const matchStatus = statusFilter === "ALL" || req.status === statusFilter;
        return matchSearch && matchStatus;
    });

    const activeInvitesCount = invitations.filter(
        (inv) => !inv.usedAt && !inv.revokedAt && new Date(inv.expiresAt) > new Date()
    ).length;

    const downloadCsv = (filename: string, lines: string[]) => {
        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const exportUsersCsv = () => {
        const headers = [
            "Empleado,Email,Organizacion,Cargo,Ingreso,Dias_Corridos,Dias_Especiales,Rol,Estado",
        ];
        const rows = filteredUsers.map((u) =>
            [
                `${u.name ?? ""} ${u.surname ?? ""}`.trim(),
                u.email,
                u.organizationName,
                u.position ?? "",
                u.join_date ? new Date(u.join_date).toLocaleDateString("es-AR") : "",
                u.saldo_dias_corridos,
                u.saldo_dias_habiles,
                u.role,
                u.isActive ? "ACTIVO" : "INACTIVO",
            ]
                .map(sanitizeCsvCell)
                .join(",")
        );
        downloadCsv("usuarios_vacaciones.csv", headers.concat(rows));
    };

    const exportRequestsCsv = () => {
        const headers = [
            "Empleado,Email,Organizacion,Tipo_Licencia,Dias_Usados,Fecha_Inicio,Fecha_Fin,Estado,Motivo_Empleado,Motivo_Rechazo",
        ];
        const rows = filteredRequests.map((req) => {
            const tipo = req.requestType === "vacaciones" ? "Vacaciones Anuales" : "Licencia Especial";
            const dias = req.requestType === "vacaciones" ? req.daysUsedCorridos : req.daysUsedHabiles;
            const inicio = new Date(req.startDate).toLocaleDateString("es-AR", { timeZone: "UTC" });
            const fin = new Date(req.endDate).toLocaleDateString("es-AR", { timeZone: "UTC" });
            return [
                `${req.user.name ?? ""} ${req.user.surname ?? ""}`.trim(),
                req.user.email,
                req.user.organizationName,
                tipo,
                dias,
                inicio,
                fin,
                req.status,
                req.employeeNote ?? "",
                req.rejectionReason ?? "",
            ]
                .map(sanitizeCsvCell)
                .join(",");
        });
        downloadCsv("solicitudes_vacaciones.csv", headers.concat(rows));
    };

    const activeOrgRequests = requests.filter(
        (r) => r.status === "PENDING" || r.status === "APPROVED"
    );

    const getOverlappingTeammates = (req: SafeAdminRequest) => {
        if (req.status !== "PENDING" && req.status !== "APPROVED") return [];
        const reqStart = req.startDate.slice(0, 10);
        const reqEnd = req.endDate.slice(0, 10);

        return activeOrgRequests.filter((other) => {
            if (other.id === req.id || other.user.id === req.user.id) return false;
            if (other.user.organizationId !== req.user.organizationId) return false;
            const otherStart = other.startDate.slice(0, 10);
            const otherEnd = other.endDate.slice(0, 10);
            return otherStart <= reqEnd && otherEnd >= reqStart;
        });
    };

    const usersContent = (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
                <h2 className="text-base font-semibold text-slate-900">Directorio de personal</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 sm:flex-none sm:w-64">
                        <Search
                            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="text"
                            placeholder="Buscar empleado..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full glass-input rounded-xl py-2 pl-9 pr-3 text-xs"
                        />
                    </div>
                    <CreateUserModal organizations={organizations} isSuperAdmin={isSuperAdmin} />
                    <ImportUsersModal organizations={organizations} isSuperAdmin={isSuperAdmin} />
                    <button
                        type="button"
                        onClick={exportUsersCsv}
                        className="liquid-glass-btn inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                        Exportar CSV
                    </button>
                </div>
            </div>

            <div className="glass-card rounded-3xl overflow-hidden">
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Tabla de directorio de usuarios"
                    className="table-wrapper"
                >
                    <table className="text-left">
                        <thead className="bg-slate-50/90 backdrop-blur-md text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Empleado
                                </th>
                                {isSuperAdmin && (
                                    <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                        Organización
                                    </th>
                                )}
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Cargo
                                </th>
                                <th
                                    scope="col"
                                    className="px-5 py-3.5 font-semibold border-b border-slate-200 whitespace-nowrap"
                                >
                                    Ingreso
                                </th>
                                <th
                                    scope="col"
                                    className="px-5 py-3.5 font-semibold text-center border-b border-slate-200"
                                >
                                    Corridos
                                </th>
                                <th
                                    scope="col"
                                    className="px-5 py-3.5 font-semibold text-center border-b border-slate-200"
                                >
                                    Especiales
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Acciones
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredUsers.map((user) => (
                                <tr
                                    key={user.id}
                                    className={`hover:bg-slate-50/70 transition-colors ${!user.isActive ? "opacity-60" : ""}`}
                                >
                                    <td className="px-5 py-4">
                                        <div className="font-medium text-slate-900 flex items-center gap-2 flex-wrap">
                                            <span>
                                                {user.name} {user.surname}
                                            </span>
                                            {user.role === "SUPER_ADMIN" && (
                                                <span className="bg-indigo-50 text-indigo-800 text-[10px] px-2 py-0.5 rounded-md border border-indigo-200 font-semibold">
                                                    SUPER ADMIN
                                                </span>
                                            )}
                                            {user.role === "ADMIN" && (
                                                <span className="bg-blue-50 text-blue-800 text-[10px] px-2 py-0.5 rounded-md border border-blue-200 font-semibold">
                                                    ADMIN
                                                </span>
                                            )}
                                            {!user.isActive && (
                                                <span className="bg-slate-100 text-slate-600 text-[10px] px-2 py-0.5 rounded-md border border-slate-200 font-semibold">
                                                    INACTIVO
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-500 mt-0.5">{user.email}</div>
                                    </td>
                                    {isSuperAdmin && (
                                        <td className="px-5 py-4 text-slate-600 text-xs font-medium">
                                            {user.organizationName}
                                        </td>
                                    )}
                                    <td className="px-5 py-4 text-slate-600 text-xs">{user.position || "-"}</td>
                                    <td className="px-5 py-4 text-slate-600 text-xs tabular-nums whitespace-nowrap">
                                        {user.join_date ? new Date(user.join_date).toLocaleDateString("es-AR") : "-"}
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        <span className="inline-flex items-center justify-center min-w-[2.5rem] px-2.5 py-1 bg-blue-50 text-blue-800 border border-blue-200 rounded-lg text-xs font-semibold tabular-nums">
                                            {user.saldo_dias_corridos}
                                        </span>
                                    </td>
                                    <td className="px-5 py-4 text-center">
                                        <span className="inline-flex items-center justify-center min-w-[2.5rem] px-2.5 py-1 bg-slate-100 text-slate-800 border border-slate-200 rounded-lg text-xs font-semibold tabular-nums">
                                            {user.saldo_dias_habiles}
                                        </span>
                                    </td>
                                    <td className="px-5 py-4">
                                        <div className="flex flex-col gap-1.5 items-start">
                                            {(isSuperAdmin ||
                                                user.id === currentUserId ||
                                                user.role === "EMPLOYEE") && (
                                                <EditUserProfileModal
                                                    user={user}
                                                    organizations={organizations}
                                                    isSuperAdmin={isSuperAdmin}
                                                    currentYear={currentYear}
                                                />
                                            )}
                                            <EditBalancesModal
                                                userId={user.id}
                                                userName={`${user.name ?? ""} ${user.surname ?? ""}`.trim()}
                                                initialCorridos={user.saldo_dias_corridos}
                                                initialHabiles={user.saldo_dias_habiles}
                                            />
                                            {isSuperAdmin &&
                                                user.id !== currentUserId &&
                                                user.role !== "SUPER_ADMIN" && (
                                                    <form action={toggleAdminRole.bind(null, user.id)}>
                                                        <button
                                                            type="submit"
                                                            className="text-xs font-medium text-slate-600 hover:text-slate-900 transition"
                                                        >
                                                            {user.role === "ADMIN" ? "Quitar Admin" : "Hacer Admin"}
                                                        </button>
                                                    </form>
                                                )}
                                            {user.id !== currentUserId &&
                                                user.role !== "SUPER_ADMIN" &&
                                                (isSuperAdmin || user.role === "EMPLOYEE") && (
                                                    <form action={toggleUserActiveAction.bind(null, user.id)}>
                                                        <button
                                                            type="submit"
                                                            className={`text-xs font-medium transition ${
                                                                user.isActive
                                                                    ? "text-rose-700 hover:text-rose-900"
                                                                    : "text-emerald-700 hover:text-emerald-900"
                                                            }`}
                                                        >
                                                            {user.isActive ? "Desactivar" : "Reactivar"}
                                                        </button>
                                                    </form>
                                                )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {filteredUsers.length === 0 && (
                                <tr>
                                    <td colSpan={isSuperAdmin ? 7 : 6} className="px-6 py-12 text-center text-slate-500">
                                        No se encontraron resultados para &quot;{searchTerm}&quot;.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );

    const requestsContent = (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
                <h2 className="text-base font-semibold text-slate-900">Gestión de solicitudes</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 sm:flex-none sm:w-56">
                        <Search
                            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="text"
                            placeholder="Buscar empleado..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full glass-input rounded-xl py-2 pl-9 pr-3 text-xs"
                        />
                    </div>
                    <div className="relative">
                        <Filter
                            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            aria-hidden="true"
                        />
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            aria-label="Filtrar por estado"
                            className="glass-input rounded-xl py-2 pl-8 pr-7 text-xs font-medium cursor-pointer"
                        >
                            <option value="ALL">Todas</option>
                            <option value="PENDING">Pendientes</option>
                            <option value="APPROVED">Aprobadas</option>
                            <option value="REJECTED">Rechazadas</option>
                            <option value="CANCELLED">Canceladas</option>
                        </select>
                    </div>
                    <CreateVacationModal users={users} isSuperAdmin={isSuperAdmin} />
                    <button
                        type="button"
                        onClick={exportRequestsCsv}
                        className="liquid-glass-btn inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                        Exportar CSV
                    </button>
                </div>
            </div>

            <div className="glass-card rounded-3xl overflow-hidden">
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Tabla de solicitudes de vacaciones"
                    className="table-wrapper"
                >
                    <table className="text-left">
                        <thead className="bg-slate-50/90 backdrop-blur-md text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Empleado
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Días
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Fechas
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Estado
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Acción
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {filteredRequests.map((req) => {
                                const startLabel = new Date(req.startDate).toLocaleDateString("es-AR", {
                                    timeZone: "UTC",
                                });
                                const endLabel = new Date(req.endDate).toLocaleDateString("es-AR", {
                                    timeZone: "UTC",
                                });
                                const periodLabel = `${startLabel} – ${endLabel}`;
                                const employeeLabel =
                                    `${req.user.name ?? ""} ${req.user.surname ?? ""}`.trim() ||
                                    req.user.email;
                                const overlaps = getOverlappingTeammates(req);

                                return (
                                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-5 py-4 max-w-xs">
                                            <div className="font-medium text-slate-900">
                                                {req.user.name} {req.user.surname}
                                            </div>
                                            <div className="text-xs text-slate-500 mt-0.5">
                                                {req.requestType === "vacaciones"
                                                    ? "Vacaciones anuales"
                                                    : "Licencia especial"}
                                                {isSuperAdmin ? ` · ${req.user.organizationName}` : ""}
                                            </div>
                                            {req.employeeNote && (
                                                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600 bg-slate-100/80 border border-slate-200/80 rounded-lg px-2.5 py-1.5 break-words">
                                                    <MessageSquareText
                                                        className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5"
                                                        aria-hidden="true"
                                                    />
                                                    <span>{req.employeeNote}</span>
                                                </p>
                                            )}
                                            {req.attachment && (
                                                <a
                                                    href={`/api/attachments/${req.attachment.id}`}
                                                    className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 bg-blue-50/90 border border-blue-200 rounded-lg px-2.5 py-1 transition"
                                                >
                                                    <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                    <span className="truncate max-w-[14rem]">
                                                        {req.attachment.originalName}
                                                    </span>
                                                </a>
                                            )}
                                        </td>
                                        <td className="px-5 py-4 font-semibold text-xs tabular-nums whitespace-nowrap">
                                            {req.requestType === "vacaciones" ? (
                                                <span className="text-blue-700">{req.daysUsedCorridos} corridos</span>
                                            ) : (
                                                <span className="text-slate-700">{req.daysUsedHabiles} hábiles</span>
                                            )}
                                        </td>
                                        <td className="px-5 py-4 text-slate-600 text-xs tabular-nums">
                                            <div className="whitespace-nowrap">{periodLabel}</div>
                                            {overlaps.length > 0 && (
                                                <div className="mt-1.5 inline-flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 max-w-[16rem]">
                                                    <AlertTriangle
                                                        className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                                                        aria-hidden="true"
                                                    />
                                                    <span>
                                                        Coincide con{" "}
                                                        <strong>
                                                            {overlaps
                                                                .slice(0, 2)
                                                                .map(
                                                                    (o) =>
                                                                        `${o.user.name ?? ""} ${o.user.surname ?? ""}`.trim() ||
                                                                        o.user.email
                                                                )
                                                                .join(", ")}
                                                        </strong>
                                                        {overlaps.length > 2
                                                            ? ` (+${overlaps.length - 2})`
                                                            : ""}
                                                    </span>
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-5 py-4 max-w-xs">
                                            {req.status === "PENDING" && (
                                                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-amber-200">
                                                    <Clock className="w-3 h-3" aria-hidden="true" />
                                                    Pendiente
                                                </span>
                                            )}
                                            {req.status === "APPROVED" && (
                                                <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-emerald-200">
                                                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                                    Aprobada
                                                </span>
                                            )}
                                            {req.status === "REJECTED" && (
                                                <div>
                                                    <span className="inline-flex items-center gap-1 text-rose-800 bg-rose-50 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-rose-200">
                                                        <XCircle className="w-3 h-3" aria-hidden="true" />
                                                        Rechazada
                                                    </span>
                                                    {req.rejectionReason && (
                                                        <p className="mt-1.5 text-[11px] text-rose-800 bg-rose-50/70 border border-rose-100 rounded-lg px-2 py-1 break-words">
                                                            <span className="font-semibold">Motivo:</span>{" "}
                                                            {req.rejectionReason}
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                            {req.status === "CANCELLED" && (
                                                <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-slate-200">
                                                    <Ban className="w-3 h-3" aria-hidden="true" />
                                                    Cancelada
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-5 py-4">
                                            {req.status === "CANCELLED" ? (
                                                <span className="text-xs text-slate-400">Anulada por usuario</span>
                                            ) : (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {req.status !== "APPROVED" && (
                                                        <form
                                                            action={updateRequestStatus.bind(
                                                                null,
                                                                req.id,
                                                                "APPROVED",
                                                                undefined
                                                            )}
                                                        >
                                                            <button
                                                                type="submit"
                                                                className="text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg text-xs font-medium border border-emerald-200 transition cursor-pointer"
                                                            >
                                                                Aprobar
                                                            </button>
                                                        </form>
                                                    )}
                                                    {req.status === "APPROVED" && (
                                                        <>
                                                            <Link
                                                                href={`/requests/${req.id}/constancia`}
                                                                title="Ver o imprimir constancia oficial"
                                                                className="inline-flex items-center gap-1 text-blue-800 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-blue-200 transition"
                                                            >
                                                                <FileCheck2
                                                                    className="w-3.5 h-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                Constancia
                                                            </Link>
                                                            <a
                                                                href={`/api/requests/${req.id}/ics`}
                                                                title="Descargar evento de calendario (.ics)"
                                                                className="inline-flex items-center gap-1 text-slate-700 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 transition"
                                                            >
                                                                <CalendarPlus
                                                                    className="w-3.5 h-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                .ics
                                                            </a>
                                                        </>
                                                    )}
                                                    {req.status !== "REJECTED" && (
                                                        <RejectRequestModal
                                                            requestId={req.id}
                                                            employeeLabel={employeeLabel}
                                                            periodLabel={periodLabel}
                                                        />
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                            {filteredRequests.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                                        No se encontraron resultados.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );

    const invitationsContent = (
        <div className="space-y-6">
            <div className={`grid grid-cols-1 ${isSuperAdmin ? "lg:grid-cols-2" : ""} gap-6`}>
                {isSuperAdmin && (
                    <section className="glass-card rounded-3xl p-6">
                        <div className="flex items-center gap-2.5 mb-1">
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center">
                                <ShieldPlus className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                            </div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Invitar Administrador (ADMIN)
                            </h2>
                        </div>
                        <p className="text-xs text-slate-500 mb-5">
                            Exclusivo Super Admin. Envía un enlace de activación válido por 48h para asignar un administrador a una organización.
                        </p>

                        {adminInviteState.error && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 p-3 mb-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                            >
                                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{adminInviteState.error}</span>
                            </div>
                        )}
                        {adminInviteState.success && (
                            <div
                                role="status"
                                className="p-3.5 mb-4 text-xs text-emerald-900 bg-emerald-50/90 border border-emerald-200 rounded-xl"
                            >
                                <div className="flex items-start gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                                    <p className="font-medium">{adminInviteState.success}</p>
                                </div>
                                {adminInviteState.devInviteUrl && (
                                    <CopyLinkBox
                                        url={adminInviteState.devInviteUrl}
                                        warning={adminInviteState.warning}
                                    />
                                )}
                            </div>
                        )}

                        <form action={adminInviteAction} className="space-y-3">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Organización
                                </label>
                                <select
                                    name="organizationId"
                                    required
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                >
                                    <option value="">Selecciona organización...</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name} ({org.domain})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Correo del Administrador
                                </label>
                                <input
                                    type="email"
                                    name="email"
                                    required
                                    placeholder="admin@empresa.com"
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <input
                                    type="text"
                                    name="presetName"
                                    placeholder="Nombre (opcional)"
                                    maxLength={80}
                                    className="bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                                />
                                <input
                                    type="text"
                                    name="presetSurname"
                                    placeholder="Apellido (opcional)"
                                    maxLength={80}
                                    className="bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={adminInvitePending}
                                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm transition disabled:opacity-50"
                            >
                                {adminInvitePending ? "Enviando invitación..." : "Enviar invitación de ADMIN"}
                            </button>
                        </form>
                    </section>
                )}

                <section className="glass-card rounded-3xl p-6">
                    <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center">
                            <UserPlus className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        </div>
                        <h2 className="text-base font-semibold text-slate-900">
                            Invitar Colaborador (EMPLOYEE)
                        </h2>
                    </div>
                    <p className="text-xs text-slate-500 mb-5">
                        Envía un enlace seguro (válido 48h) para que el colaborador active su cuenta y complete su perfil.
                    </p>

                    {empInviteState.error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 p-3 mb-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{empInviteState.error}</span>
                        </div>
                    )}
                    {empInviteState.success && (
                        <div
                            role="status"
                            className="p-3.5 mb-4 text-xs text-emerald-900 bg-emerald-50/90 border border-emerald-200 rounded-xl"
                        >
                            <div className="flex items-start gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                                <p className="font-medium">{empInviteState.success}</p>
                            </div>
                            {empInviteState.devInviteUrl && (
                                <CopyLinkBox
                                    url={empInviteState.devInviteUrl}
                                    warning={empInviteState.warning}
                                />
                            )}
                        </div>
                    )}

                    <form action={empInviteAction} className="space-y-3">
                        {isSuperAdmin && (
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Organización
                                </label>
                                <select
                                    name="organizationId"
                                    required
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                >
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name} ({org.domain})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Correo corporativo
                            </label>
                            <input
                                type="email"
                                name="email"
                                required
                                placeholder="colaborador@empresa.com"
                                className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <input
                                type="text"
                                name="presetName"
                                placeholder="Nombre (opcional)"
                                maxLength={80}
                                className="bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                            />
                            <input
                                type="text"
                                name="presetSurname"
                                placeholder="Apellido (opcional)"
                                maxLength={80}
                                className="bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                            />
                        </div>
                        <input
                            type="text"
                            name="presetPosition"
                            placeholder="Cargo / Puesto (opcional)"
                            maxLength={100}
                            className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                        />
                        <button
                            type="submit"
                            disabled={empInvitePending}
                            className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-medium text-sm transition disabled:opacity-50"
                        >
                            {empInvitePending ? "Enviando invitación..." : "Enviar invitación"}
                        </button>
                    </form>
                </section>
            </div>

            {isSuperAdmin && (
                <section className="glass-card rounded-3xl p-6">
                    <div className="flex items-center gap-2.5 mb-4">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
                            <Building2 className="w-4 h-4 text-slate-700" aria-hidden="true" />
                        </div>
                        <div>
                            <h3 className="text-base font-semibold text-slate-900">Nueva Organización</h3>
                            <p className="text-xs text-slate-500">
                                Registra una empresa antes de invitar a sus administradores.
                            </p>
                        </div>
                    </div>

                    {orgState.error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 p-3 mb-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{orgState.error}</span>
                        </div>
                    )}
                    {orgState.success && (
                        <div
                            role="status"
                            className="flex items-start gap-2 p-3 mb-4 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl"
                        >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{orgState.success}</span>
                        </div>
                    )}

                    <form action={orgAction} className="flex flex-col sm:flex-row gap-3">
                        <input
                            type="text"
                            name="name"
                            required
                            placeholder="Nombre de la empresa (ej: Master Broker)"
                            maxLength={80}
                            className="flex-1 bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                        />
                        <input
                            type="text"
                            name="domain"
                            required
                            placeholder="Dominio (ej: masterbroker.com.ar)"
                            maxLength={120}
                            className="flex-1 bg-white text-slate-900 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-blue-600"
                        />
                        <button
                            type="submit"
                            disabled={orgPending}
                            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm transition disabled:opacity-50 whitespace-nowrap"
                        >
                            {orgPending ? "Creando..." : "Crear organización"}
                        </button>
                    </form>
                </section>
            )}

            <section className="glass-card rounded-3xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
                    <h3 className="text-sm font-semibold text-slate-900">Historial de invitaciones</h3>
                    <span className="text-xs text-slate-500 tabular-nums">{activeInvitesCount} activa(s)</span>
                </div>
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Tabla de invitaciones emitidas"
                    className="table-wrapper"
                >
                    <table className="text-left">
                        <thead className="bg-slate-50/90 backdrop-blur-md text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                                <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                    Invitado
                                </th>
                                <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                    Rol
                                </th>
                                {isSuperAdmin && (
                                    <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                        Organización
                                    </th>
                                )}
                                <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                    Estado
                                </th>
                                <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                    Expira
                                </th>
                                <th scope="col" className="px-5 py-3 font-semibold border-b border-slate-200">
                                    Acción
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {invitations.map((inv) => {
                                const isExpired = new Date(inv.expiresAt) <= new Date();
                                const isPending = !inv.usedAt && !inv.revokedAt && !isExpired;

                                return (
                                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-5 py-4">
                                            <div className="font-medium text-slate-900">{inv.email}</div>
                                            <div className="text-xs text-slate-500">Por: {inv.invitedByLabel}</div>
                                        </td>
                                        <td className="px-5 py-4">
                                            <span
                                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                                                    inv.role === "ADMIN"
                                                        ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                                                        : "bg-blue-50 text-blue-800 border-blue-200"
                                                }`}
                                            >
                                                {inv.role}
                                            </span>
                                        </td>
                                        {isSuperAdmin && (
                                            <td className="px-5 py-4 text-slate-600 text-xs font-medium">
                                                {inv.organizationName}
                                            </td>
                                        )}
                                        <td className="px-5 py-4 text-xs font-semibold">
                                            {inv.usedAt ? (
                                                <span className="text-emerald-700">Activada</span>
                                            ) : inv.revokedAt ? (
                                                <span className="text-rose-700">Revocada</span>
                                            ) : isExpired ? (
                                                <span className="text-slate-500">Expirada</span>
                                            ) : (
                                                <span className="text-amber-700">Pendiente</span>
                                            )}
                                        </td>
                                        <td className="px-5 py-4 text-slate-500 text-xs tabular-nums whitespace-nowrap">
                                            {new Date(inv.expiresAt).toLocaleString("es-AR")}
                                        </td>
                                        <td className="px-5 py-4">
                                            {isPending ? (
                                                <form action={revokeInvitationAction.bind(null, inv.id)}>
                                                    <button
                                                        type="submit"
                                                        className="inline-flex items-center gap-1 text-xs text-rose-800 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-lg border border-rose-200 font-medium transition"
                                                    >
                                                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                                        Revocar
                                                    </button>
                                                </form>
                                            ) : (
                                                <span className="text-xs text-slate-400">-</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                            {invitations.length === 0 && (
                                <tr>
                                    <td colSpan={isSuperAdmin ? 6 : 5} className="px-6 py-10 text-center text-slate-500">
                                        Todavía no se enviaron invitaciones.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );

    return (
        <AdminTabs
            usersCount={filteredUsers.length}
            pendingCount={filteredRequests.filter((r) => r.status === "PENDING").length}
            activeInvitesCount={activeInvitesCount}
            holidaysCount={holidays.filter((h) => h.year === currentYear + 1).length}
            auditCount={auditLogs.length}
            analyticsContent={
                <AnalyticsTab
                    users={users}
                    requests={requests}
                    organizations={organizations}
                    currentYear={currentYear}
                    isSuperAdmin={isSuperAdmin}
                />
            }
            usersContent={usersContent}
            requestsContent={requestsContent}
            invitationsContent={invitationsContent}
            holidaysContent={
                <HolidaysAndRenewalTab
                    holidays={holidays}
                    users={users}
                    organizations={organizations}
                    currentYear={currentYear}
                    isSuperAdmin={isSuperAdmin}
                    callerOrganizationId={callerOrganizationId}
                />
            }
            auditContent={<AuditLogsTab logs={auditLogs} isSuperAdmin={isSuperAdmin} />}
        />
    );
}

"use client";

import { useMemo, useState } from "react";
import { Download, Filter, Search, ShieldAlert } from "lucide-react";

export interface SafeAuditLogItem {
    id: string;
    action: string;
    actorEmail: string | null;
    actorRole: string | null;
    organizationName: string | null;
    summary: string;
    createdAt: string;
}

function sanitizeCsvCell(value: unknown): string {
    const str = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
}

export default function AuditLogsTab({
    logs,
    isSuperAdmin,
}: {
    logs: SafeAuditLogItem[];
    isSuperAdmin: boolean;
}) {
    const [query, setQuery] = useState("");
    const [actionFilter, setActionFilter] = useState("ALL");

    const actionTypes = useMemo(
        () => Array.from(new Set(logs.map((l) => l.action))).sort(),
        [logs]
    );

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return logs.filter((item) => {
            const matchAction = actionFilter === "ALL" || item.action === actionFilter;
            const matchQuery =
                !q ||
                `${item.action} ${item.actorEmail ?? ""} ${item.organizationName ?? ""} ${item.summary}`
                    .toLowerCase()
                    .includes(q);
            return matchAction && matchQuery;
        });
    }, [logs, query, actionFilter]);

    function exportAuditCsv() {
        const headers = ["Fecha_Hora,Accion,Actor,Rol,Organizacion,Detalle"];
        const rows = filtered.map((l) =>
            [
                new Date(l.createdAt).toLocaleString("es-AR"),
                l.action,
                l.actorEmail ?? "sistema",
                l.actorRole ?? "-",
                l.organizationName ?? "Global",
                l.summary,
            ]
                .map(sanitizeCsvCell)
                .join(",")
        );
        const blob = new Blob([headers.concat(rows).join("\n")], {
            type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.setAttribute("download", "auditoria_seguridad_hr_vacation.csv");
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
                <div>
                    <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-blue-700" aria-hidden="true" />
                        Historial permanente de Auditoría
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Trazabilidad en PostgreSQL de cambios de saldos, aprobaciones, rechazos, altas, importaciones y eventos de seguridad.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 sm:flex-none sm:w-60">
                        <Search
                            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar usuario o detalle..."
                            className="w-full glass-input rounded-xl py-2 pl-9 pr-3 text-xs"
                        />
                    </div>

                    <div className="relative">
                        <Filter
                            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            aria-hidden="true"
                        />
                        <select
                            value={actionFilter}
                            onChange={(e) => setActionFilter(e.target.value)}
                            aria-label="Filtrar por tipo de evento"
                            className="glass-input rounded-xl py-2 pl-8 pr-7 text-xs font-medium cursor-pointer"
                        >
                            <option value="ALL">Todos los eventos</option>
                            {actionTypes.map((act) => (
                                <option key={act} value={act}>
                                    {act}
                                </option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="button"
                        onClick={exportAuditCsv}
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
                    aria-label="Tabla de auditoría del sistema"
                    className="table-wrapper"
                >
                    <table className="text-left">
                        <thead className="bg-slate-50/90 backdrop-blur-md text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Fecha y hora
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Evento
                                </th>
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Ejecutado por
                                </th>
                                {isSuperAdmin && (
                                    <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                        Organización
                                    </th>
                                )}
                                <th scope="col" className="px-5 py-3.5 font-semibold border-b border-slate-200">
                                    Detalle
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {filtered.map((item) => {
                                const isAlert =
                                    item.action.includes("DENIED") ||
                                    item.action.includes("FAILED") ||
                                    item.action.includes("REJECTED") ||
                                    item.action.includes("REVOKED");

                                return (
                                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-5 py-3.5 text-slate-500 tabular-nums whitespace-nowrap">
                                            {new Date(item.createdAt).toLocaleString("es-AR")}
                                        </td>
                                        <td className="px-5 py-3.5 whitespace-nowrap">
                                            <span
                                                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                                                    isAlert
                                                        ? "bg-rose-50 text-rose-800 border-rose-200"
                                                        : "bg-blue-50 text-blue-800 border-blue-200"
                                                }`}
                                            >
                                                {item.action}
                                            </span>
                                        </td>
                                        <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap">
                                            <div className="font-medium text-slate-900">
                                                {item.actorEmail || "Sistema automático"}
                                            </div>
                                            {item.actorRole && (
                                                <div className="text-[11px] text-slate-500">
                                                    {item.actorRole}
                                                </div>
                                            )}
                                        </td>
                                        {isSuperAdmin && (
                                            <td className="px-5 py-3.5 text-slate-600 font-medium whitespace-nowrap">
                                                {item.organizationName || "Global"}
                                            </td>
                                        )}
                                        <td className="px-5 py-3.5 text-slate-700 max-w-md break-words">
                                            {item.summary}
                                        </td>
                                    </tr>
                                );
                            })}
                            {filtered.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={isSuperAdmin ? 5 : 4}
                                        className="px-6 py-12 text-center text-slate-500"
                                    >
                                        Aún no hay eventos registrados que coincidan con el filtro actual.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

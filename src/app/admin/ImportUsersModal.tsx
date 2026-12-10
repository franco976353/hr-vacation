"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    Upload,
} from "lucide-react";
import ModalDialog from "@/components/ui/ModalDialog";
import type { SafeOrganization } from "./AdminDashboardClient";

interface ImportUsersModalProps {
    organizations: SafeOrganization[];
    isSuperAdmin: boolean;
}

interface ImportSummary {
    ok: boolean;
    organizationName: string;
    scanEngine: "clamav" | "static-only";
    createdCount: number;
    skippedCount: number;
    errorCount: number;
    emailsSent: number;
    emailsFailed: number;
    issues: { row: number; email?: string; reason: string }[];
    devSetupLinks?: { email: string; url: string }[];
}

export default function ImportUsersModal({
    organizations,
    isSuperAdmin,
}: ImportUsersModalProps) {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [organizationId, setOrganizationId] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [summary, setSummary] = useState<ImportSummary | null>(null);

    const handleClose = () => {
        setIsOpen(false);
        setError(null);
        setSummary(null);
        setSelectedFile(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSummary(null);

        if (!selectedFile) {
            setError("Selecciona un archivo Excel (.xlsx) para importar.");
            return;
        }

        if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
            setError("Solo se admiten archivos .xlsx (sin macros).");
            return;
        }

        if (selectedFile.size > 2 * 1024 * 1024) {
            setError("El archivo supera el límite máximo permitido de 2 MB.");
            return;
        }

        if (isSuperAdmin && !organizationId) {
            setError("Selecciona la organización destino.");
            return;
        }

        setIsSubmitting(true);

        try {
            const formData = new FormData();
            formData.append("file", selectedFile);
            if (isSuperAdmin) {
                formData.append("organizationId", organizationId);
            }

            const response = await fetch("/api/admin/users/import", {
                method: "POST",
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                setError(data?.error || "No se pudo importar el archivo.");
                return;
            }

            setSummary(data as ImportSummary);
            setSelectedFile(null);
            if (data.createdCount > 0) {
                router.refresh();
            }
        } catch {
            setError("Error de red o servidor al procesar la importación.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-300 transition whitespace-nowrap"
            >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Importar Excel
            </button>

            <ModalDialog
                open={isOpen}
                onClose={handleClose}
                title="Importar personal desde Excel"
                subtitle="Carga masiva segura (.xlsx sin macros, máx. 2 MB / 500 filas). Cada colaborador recibirá un enlace único de 48h para crear su contraseña."
            >
                <div className="space-y-5">
                    {/* Paso 1: Plantilla */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <p className="text-xs font-semibold text-slate-900">
                                1. Descarga la plantilla oficial (.xlsx)
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                Incluye encabezados exactos, 2 ejemplos y hoja de instrucciones (si dejas vacíos los días, se calculan según antigüedad).
                            </p>
                        </div>
                        <a
                            href="/api/admin/users/import/template"
                            download="plantilla_alta_personal.xlsx"
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-medium transition whitespace-nowrap shrink-0"
                        >
                            <Download className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                            Descargar plantilla
                        </a>
                    </div>

                    {error && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl"
                        >
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{error}</span>
                        </div>
                    )}

                    {summary && (
                        <div
                            role="status"
                            className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3"
                        >
                            <div className="flex items-start gap-2 text-xs text-emerald-900">
                                <CheckCircle2
                                    className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div>
                                    <p className="font-semibold">
                                        Importación finalizada ({summary.organizationName})
                                    </p>
                                    <p className="text-emerald-800 mt-0.5 tabular-nums">
                                        Creados: <strong>{summary.createdCount}</strong> · Omitidos/observaciones:{" "}
                                        <strong>{summary.errorCount}</strong> · Correos enviados:{" "}
                                        <strong>{summary.emailsSent}</strong>
                                        {summary.emailsFailed > 0
                                            ? ` (${summary.emailsFailed} sin enviar — revisa SMTP)`
                                            : ""}
                                    </p>
                                </div>
                            </div>

                            {summary.issues.length > 0 && (
                                <div className="bg-white border border-slate-200 rounded-lg p-3 max-h-36 overflow-y-auto">
                                    <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                                        Detalle de filas omitidas o con error:
                                    </p>
                                    <ul className="space-y-1 text-[11px] text-slate-600">
                                        {summary.issues.map((issue, idx) => (
                                            <li key={idx}>
                                                <strong className="text-slate-800 tabular-nums">
                                                    Fila {issue.row}
                                                </strong>
                                                {issue.email ? ` (${issue.email})` : ""}: {issue.reason}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {summary.devSetupLinks && summary.devSetupLinks.length > 0 && (
                                <div className="bg-white border border-blue-200 rounded-lg p-3 max-h-32 overflow-y-auto">
                                    <p className="text-[11px] font-semibold text-blue-800 mb-1">
                                        [DEV] Enlaces de configuración de contraseña:
                                    </p>
                                    <ul className="space-y-1 text-[11px] text-blue-700 break-all">
                                        {summary.devSetupLinks.map((item) => (
                                            <li key={item.email}>
                                                <strong>{item.email}:</strong> {item.url}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Paso 2: Subida */}
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {isSuperAdmin && (
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                    Organización destino
                                </label>
                                <select
                                    value={organizationId}
                                    onChange={(e) => setOrganizationId(e.target.value)}
                                    required
                                    className="w-full bg-white text-slate-900 border border-slate-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                >
                                    <option value="">Selecciona una organización...</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name} ({org.domain})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">
                                2. Selecciona tu archivo Excel (.xlsx)
                            </label>
                            <label className="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl bg-slate-50/70 hover:bg-blue-50/30 cursor-pointer transition text-center">
                                <Upload className="w-5 h-5 text-slate-500" aria-hidden="true" />
                                <span className="text-xs font-medium text-slate-800">
                                    {selectedFile
                                        ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)`
                                        : "Haz clic para elegir un archivo .xlsx"}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                    Solo .xlsx · Sin macros · Máximo 2 MB y 500 filas
                                </span>
                                <input
                                    type="file"
                                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                                    className="sr-only"
                                />
                            </label>
                        </div>

                        {!isSuperAdmin && (
                            <p className="text-[11px] text-slate-500">
                                Todos los colaboradores importados se darán de alta con rol{" "}
                                <strong className="text-slate-700">EMPLOYEE</strong> dentro de tu organización.
                            </p>
                        )}

                        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={handleClose}
                                disabled={isSubmitting}
                                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
                            >
                                Cerrar
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting || !selectedFile}
                                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition disabled:opacity-50"
                            >
                                {isSubmitting ? "Validando e importando..." : "Importar personal"}
                            </button>
                        </div>
                    </form>
                </div>
            </ModalDialog>
        </>
    );
}

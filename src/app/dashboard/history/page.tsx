import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import LiquidGlassNav from "@/components/ui/LiquidGlassNav";
import NotificationBellServer from "@/components/ui/NotificationBellServer";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
    ArrowLeft,
    Ban,
    CalendarCheck2,
    CalendarPlus,
    Clock,
    CheckCircle2,
    FileCheck2,
    MessageSquareText,
    Paperclip,
    XCircle,
} from "lucide-react";
import CancelRequestButton from "./CancelRequestButton";

export default async function HistoryPage() {
    const currentUser = await getCurrentUser();
    if (!currentUser) redirect("/api/auth/clear-stale-session");

    const requests = await prisma.vacationRequest.findMany({
        where: { userId: currentUser.id },
        select: {
            id: true,
            requestType: true,
            startDate: true,
            endDate: true,
            daysUsedCorridos: true,
            daysUsedHabiles: true,
            employeeNote: true,
            rejectionReason: true,
            status: true,
            createdAt: true,
            attachment: {
                select: {
                    id: true,
                    originalName: true,
                    sizeBytes: true,
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    return (
        <div className="min-h-screen bg-app-mesh text-slate-900">
            <header className="sticky top-0 z-30 glass-nav">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-6">
                        <Link href="/dashboard" className="flex items-center gap-2.5 group">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-700 to-cyan-700 flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105">
                                <CalendarCheck2 className="w-4 h-4 text-white" aria-hidden="true" />
                            </div>
                            <span className="font-semibold tracking-tight text-slate-900 text-sm sm:text-base">
                                HR Vacation
                            </span>
                        </Link>
                        <LiquidGlassNav
                            showAdmin={isAdminRole(currentUser.role)}
                            isSuperAdmin={isSuperAdminRole(currentUser.role)}
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <NotificationBellServer userId={currentUser.id} />
                        <Link
                            href="/dashboard"
                            className="liquid-glass-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Volver al panel</span>
                        </Link>
                    </div>
                </div>
            </header>

            <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
                <div className="mb-6">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        Historial de solicitudes
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Consulta el estado, motivos y detalle de tus licencias. Puedes cancelar solicitudes mientras estén pendientes.
                    </p>
                </div>

                <main className="glass-card rounded-3xl overflow-hidden">
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label="Tabla de historial de solicitudes"
                        className="table-wrapper"
                    >
                        <table className="text-left">
                            <thead className="bg-slate-50/90 backdrop-blur-md border-b border-slate-200/80 text-slate-500 text-xs uppercase tracking-wider">
                                <tr>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Asunto y motivo
                                    </th>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Período
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-6 py-3.5 font-semibold text-center border-b border-slate-200"
                                    >
                                        Días computados
                                    </th>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Estado
                                    </th>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Fecha de carga
                                    </th>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Acción
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-sm">
                                {requests.map((req) => {
                                    const startLabel = new Date(req.startDate).toLocaleDateString("es-AR", {
                                        timeZone: "UTC",
                                    });
                                    const endLabel = new Date(req.endDate).toLocaleDateString("es-AR", {
                                        timeZone: "UTC",
                                    });
                                    const periodLabel = `${startLabel} – ${endLabel}`;
                                    const daysLabel =
                                        req.requestType === "vacaciones"
                                            ? `${req.daysUsedCorridos} días corridos`
                                            : `${req.daysUsedHabiles} días hábiles`;

                                    return (
                                        <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                                            <td className="px-6 py-4 max-w-xs">
                                                <div className="font-medium text-slate-900">
                                                    {req.requestType === "vacaciones"
                                                        ? "Vacaciones anuales"
                                                        : "Licencia especial"}
                                                </div>
                                                {req.employeeNote && (
                                                    <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-500 break-words">
                                                        <MessageSquareText
                                                            className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span>{req.employeeNote}</span>
                                                    </p>
                                                )}
                                                {req.attachment && (
                                                    <a
                                                        href={`/api/attachments/${req.attachment.id}`}
                                                        className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 bg-blue-50/80 border border-blue-200 rounded-lg px-2.5 py-1 transition"
                                                    >
                                                        <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                        <span className="truncate max-w-[13rem]">
                                                            {req.attachment.originalName}
                                                        </span>
                                                    </a>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-slate-600 tabular-nums whitespace-nowrap">
                                                {periodLabel}
                                            </td>
                                            <td className="px-6 py-4 text-center font-semibold tabular-nums whitespace-nowrap">
                                                {req.requestType === "vacaciones" ? (
                                                    <span className="text-blue-700">
                                                        {req.daysUsedCorridos} corridos
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-700">
                                                        {req.daysUsedHabiles} hábiles
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 max-w-xs">
                                                {req.status === "PENDING" && (
                                                    <span className="inline-flex items-center gap-1.5 text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full text-xs font-semibold border border-amber-200">
                                                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                                        Pendiente
                                                    </span>
                                                )}
                                                {req.status === "APPROVED" && (
                                                    <span className="inline-flex items-center gap-1.5 text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full text-xs font-semibold border border-emerald-200">
                                                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                                        Aprobada
                                                    </span>
                                                )}
                                                {req.status === "REJECTED" && (
                                                    <div>
                                                        <span className="inline-flex items-center gap-1.5 text-rose-800 bg-rose-50 px-2.5 py-1 rounded-full text-xs font-semibold border border-rose-200">
                                                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                                            Rechazada
                                                        </span>
                                                        {req.rejectionReason && (
                                                            <p className="mt-1.5 text-xs text-rose-800 bg-rose-50/70 border border-rose-100 rounded-lg px-2.5 py-1.5 break-words">
                                                                <span className="font-semibold">Motivo:</span>{" "}
                                                                {req.rejectionReason}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                                {req.status === "CANCELLED" && (
                                                    <span className="inline-flex items-center gap-1.5 text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full text-xs font-semibold border border-slate-200">
                                                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                                        Cancelada
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-slate-500 text-xs tabular-nums whitespace-nowrap">
                                                {new Date(req.createdAt).toLocaleDateString("es-AR")}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                {req.status === "PENDING" ? (
                                                    <CancelRequestButton
                                                        requestId={req.id}
                                                        periodLabel={periodLabel}
                                                        daysLabel={daysLabel}
                                                    />
                                                ) : req.status === "APPROVED" ? (
                                                    <div className="inline-flex items-center gap-1.5">
                                                        <Link
                                                            href={`/requests/${req.id}/constancia`}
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
                                                            title="Agendar en Google Calendar / Outlook (.ics)"
                                                            className="inline-flex items-center gap-1 text-slate-700 bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 transition"
                                                        >
                                                            <CalendarPlus
                                                                className="w-3.5 h-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            .ics
                                                        </a>
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-slate-400">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {requests.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                                            No tienes solicitudes registradas en el sistema.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </main>
            </div>
        </div>
    );
}

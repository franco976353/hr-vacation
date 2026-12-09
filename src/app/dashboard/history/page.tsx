import { getCurrentUser } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Clock, CheckCircle2, XCircle } from "lucide-react";

export default async function HistoryPage() {
    const currentUser = await getCurrentUser();
    if (!currentUser) redirect("/");

    const requests = await prisma.vacationRequest.findMany({
        where: { userId: currentUser.id },
        select: {
            id: true,
            requestType: true,
            startDate: true,
            endDate: true,
            daysUsedCorridos: true,
            daysUsedHabiles: true,
            status: true,
            createdAt: true,
        },
        orderBy: { createdAt: "desc" },
    });

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition"
                    >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        Volver al panel
                    </Link>
                    <Link
                        href="/dashboard/request"
                        className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition"
                    >
                        Nueva solicitud
                    </Link>
                </div>
            </header>

            <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
                <div className="mb-6">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        Historial de solicitudes
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Consulta el estado y detalle de tus licencias y vacaciones registradas.
                    </p>
                </div>

                <main className="bg-white border border-slate-200 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label="Tabla de historial de solicitudes"
                        className="table-wrapper"
                    >
                        <table className="text-left">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs uppercase tracking-wider">
                                <tr>
                                    <th scope="col" className="px-6 py-3.5 font-semibold border-b border-slate-200">
                                        Asunto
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
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-sm">
                                {requests.map((req) => (
                                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-6 py-4 font-medium text-slate-900">
                                            {req.requestType === "vacaciones"
                                                ? "Vacaciones anuales"
                                                : "Licencia especial"}
                                        </td>
                                        <td className="px-6 py-4 text-slate-600 tabular-nums whitespace-nowrap">
                                            {new Date(req.startDate).toLocaleDateString("es-AR")} –{" "}
                                            {new Date(req.endDate).toLocaleDateString("es-AR")}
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
                                        <td className="px-6 py-4">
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
                                                <span className="inline-flex items-center gap-1.5 text-rose-800 bg-rose-50 px-2.5 py-1 rounded-full text-xs font-semibold border border-rose-200">
                                                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                                    Rechazada
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-slate-500 text-xs tabular-nums whitespace-nowrap">
                                            {new Date(req.createdAt).toLocaleDateString("es-AR")}
                                        </td>
                                    </tr>
                                ))}
                                {requests.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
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

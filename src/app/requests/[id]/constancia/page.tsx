import { notFound, redirect } from "next/navigation";
import { addDays } from "date-fns";
import { CalendarCheck2, CheckCircle2, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, isAdminRole, isSuperAdminRole, isValidUuid } from "@/lib/auth-guards";
import { getEffectiveHolidays } from "@/lib/annual-automation";
import { isBusinessDay } from "@/lib/holidays";
import PrintVoucherActions from "./PrintVoucherActions";

function computeNextReturnBusinessDay(endDateUtc: Date, holidayKeys: Set<string>): Date {
    let cursor = addDays(
        new Date(
            Date.UTC(
                endDateUtc.getUTCFullYear(),
                endDateUtc.getUTCMonth(),
                endDateUtc.getUTCDate(),
                12,
                0,
                0
            )
        ),
        1
    );
    for (let guard = 0; guard < 15; guard++) {
        const localCheck = new Date(
            cursor.getUTCFullYear(),
            cursor.getUTCMonth(),
            cursor.getUTCDate()
        );
        if (isBusinessDay(localCheck, holidayKeys)) {
            return cursor;
        }
        cursor = addDays(cursor, 1);
    }
    return cursor;
}

export default async function RequestVoucherPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const caller = await getCurrentUser();
    if (!caller) {
        redirect("/api/auth/clear-stale-session");
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
        notFound();
    }

    const reqRecord = await prisma.vacationRequest.findUnique({
        where: { id },
        select: {
            id: true,
            userId: true,
            startDate: true,
            endDate: true,
            requestType: true,
            daysUsedCorridos: true,
            daysUsedHabiles: true,
            status: true,
            createdAt: true,
            approver: {
                select: {
                    name: true,
                    surname: true,
                    email: true,
                    position: true,
                },
            },
            user: {
                select: {
                    name: true,
                    surname: true,
                    email: true,
                    position: true,
                    join_date: true,
                    saldo_dias_corridos: true,
                    saldo_dias_habiles: true,
                    organizationId: true,
                    organization: {
                        select: {
                            name: true,
                            domain: true,
                        },
                    },
                },
            },
        },
    });

    if (!reqRecord) {
        notFound();
    }

    // Anti-IDOR + RBAC estricto: solo el titular, un ADMIN de su organización o un SUPER_ADMIN
    const isOwner = reqRecord.userId === caller.id;
    const isAuthorizedAdmin =
        isAdminRole(caller.role) &&
        (isSuperAdminRole(caller.role) ||
            reqRecord.user.organizationId === caller.organizationId);

    if (!isOwner && !isAuthorizedAdmin) {
        notFound();
    }

    if (reqRecord.status !== "APPROVED") {
        notFound();
    }

    const { dateKeys } = await getEffectiveHolidays({
        organizationId: reqRecord.user.organizationId,
        years: [
            reqRecord.endDate.getUTCFullYear(),
            reqRecord.endDate.getUTCFullYear() + 1,
        ],
    });
    const returnDay = computeNextReturnBusinessDay(reqRecord.endDate, new Set(dateKeys));

    const employeeFullName =
        `${reqRecord.user.name ?? ""} ${reqRecord.user.surname ?? ""}`.trim() ||
        reqRecord.user.email;
    const approverFullName = reqRecord.approver
        ? `${reqRecord.approver.name ?? ""} ${reqRecord.approver.surname ?? ""}`.trim() ||
          reqRecord.approver.email
        : "Administración RR.HH.";

    const isVacation = reqRecord.requestType === "vacaciones";
    const daysCount = isVacation ? reqRecord.daysUsedCorridos : reqRecord.daysUsedHabiles;
    const unitLabel = isVacation ? "días corridos" : "días hábiles";
    const remainingBalance = isVacation
        ? `${reqRecord.user.saldo_dias_corridos} días corridos`
        : `${reqRecord.user.saldo_dias_habiles} días especiales`;

    const backHref = isAuthorizedAdmin && !isOwner ? "/admin" : "/dashboard/history";

    return (
        <div className="min-h-screen bg-app-mesh py-8 px-4 sm:px-6 text-slate-900">
            <PrintVoucherActions requestId={reqRecord.id} backHref={backHref} />

            <main className="print-sheet max-w-3xl mx-auto glass-card bg-white/95 rounded-3xl p-8 sm:p-11 border border-slate-200">
                {/* Encabezado institucional */}
                <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b-2 border-slate-900">
                    <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
                            <CalendarCheck2 className="w-5 h-5 text-white" aria-hidden="true" />
                        </div>
                        <div>
                            <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
                                {reqRecord.user.organization.name}
                            </p>
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 mt-0.5">
                                Constancia de Licencia Otorgada
                            </h1>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Dominio corporativo: {reqRecord.user.organization.domain}
                            </p>
                        </div>
                    </div>

                    <div className="sm:text-right space-y-1">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            APROBADA
                        </span>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                            Código verificador: <span className="font-mono">{reqRecord.id.slice(0, 8).toUpperCase()}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                            Emisión: {new Date().toLocaleDateString("es-AR")}
                        </p>
                    </div>
                </header>

                {/* Sección 1: Datos del Colaborador */}
                <section className="mt-6">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                        1. Datos del Colaborador
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm">
                        <div>
                            <span className="text-xs text-slate-500 block">Apellido y Nombre</span>
                            <strong className="font-semibold text-slate-950">{employeeFullName}</strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Correo Corporativo</span>
                            <strong className="font-medium text-slate-900">{reqRecord.user.email}</strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Cargo / Puesto</span>
                            <strong className="font-medium text-slate-900">
                                {reqRecord.user.position || "Colaborador"}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Fecha de Ingreso</span>
                            <strong className="font-medium text-slate-900 tabular-nums">
                                {reqRecord.user.join_date
                                    ? reqRecord.user.join_date.toLocaleDateString("es-AR", {
                                          timeZone: "UTC",
                                      })
                                    : "-"}
                            </strong>
                        </div>
                    </div>
                </section>

                {/* Sección 2: Detalle de la Licencia */}
                <section className="mt-6">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                        2. Detalle del Período Autorizado
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 border border-slate-200 rounded-2xl p-4 text-sm">
                        <div className="col-span-2 sm:col-span-1">
                            <span className="text-xs text-slate-500 block">Concepto</span>
                            <strong className="font-semibold text-slate-950">
                                {isVacation
                                    ? "Vacaciones Anuales (Art. 150 LCT)"
                                    : "Licencia Especial"}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Fecha de Inicio</span>
                            <strong className="font-semibold text-slate-950 tabular-nums">
                                {reqRecord.startDate.toLocaleDateString("es-AR", { timeZone: "UTC" })}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Fecha de Fin (inclusive)</span>
                            <strong className="font-semibold text-slate-950 tabular-nums">
                                {reqRecord.endDate.toLocaleDateString("es-AR", { timeZone: "UTC" })}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Días Computados</span>
                            <strong className="font-bold text-blue-800 tabular-nums">
                                {daysCount} {unitLabel}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Reincorporación Hábil</span>
                            <strong className="font-semibold text-emerald-800 tabular-nums">
                                {returnDay.toLocaleDateString("es-AR", { timeZone: "UTC" })}
                            </strong>
                        </div>
                        <div>
                            <span className="text-xs text-slate-500 block">Saldo Remanente Actual</span>
                            <strong className="font-medium text-slate-900 tabular-nums">
                                {remainingBalance}
                            </strong>
                        </div>
                    </div>
                </section>

                {/* Sección 3: Conformidad y Autorización */}
                <section className="mt-6">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                        3. Registro de Aprobación y Conformidad Legal
                    </h2>
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed space-y-2">
                        <p>
                            Por medio de la presente se deja constancia de la comunicación y otorgamiento del período de descanso detallado precedentemente, conforme a las disposiciones de la Ley de Contrato de Trabajo N° 20.744 (Art. 154 y concordantes) y políticas internas de{" "}
                            <strong className="text-slate-900">{reqRecord.user.organization.name}</strong>.
                        </p>
                        <p className="tabular-nums">
                            <strong>Solicitud registrada el:</strong>{" "}
                            {reqRecord.createdAt.toLocaleDateString("es-AR")} ·{" "}
                            <strong>Autorizada por:</strong> {approverFullName}
                        </p>
                    </div>
                </section>

                {/* Bloques de firma para legajo físico */}
                <section className="mt-14 pt-6 grid grid-cols-2 gap-10 text-center text-xs text-slate-600">
                    <div>
                        <div className="border-t border-slate-400 pt-2.5 mx-4">
                            <p className="font-semibold text-slate-900">
                                Por {reqRecord.user.organization.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                                Firma y sello RR.HH. / Empleador ({approverFullName})
                            </p>
                        </div>
                    </div>
                    <div>
                        <div className="border-t border-slate-400 pt-2.5 mx-4">
                            <p className="font-semibold text-slate-900">{employeeFullName}</p>
                            <p className="text-[11px] text-slate-500">
                                Firma y notificación en conformidad del Colaborador
                            </p>
                        </div>
                    </div>
                </section>

                <footer className="mt-10 pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        Documento emitido por HR Vacation · ID {reqRecord.id}
                    </span>
                    <span>© Desarrollado por Franco Morelli Software Solutions</span>
                </footer>
            </main>
        </div>
    );
}

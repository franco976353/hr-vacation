import { signOut } from "@/auth";
import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import {
    ensureAutomatedAnnualMaintenance,
    getEffectiveHolidays,
} from "@/lib/annual-automation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarCheck2, LogOut, Shield } from "lucide-react";
import LiquidGlassNav from "@/components/ui/LiquidGlassNav";
import NotificationBellServer from "@/components/ui/NotificationBellServer";
import AdminDashboardClient from "./AdminDashboardClient";

export default async function AdminDirectoryPage() {
    const caller = await getCurrentUser();
    if (!caller) redirect("/api/auth/clear-stale-session");

    if (!isAdminRole(caller.role)) {
        redirect("/dashboard");
    }

    const isSuperAdmin = isSuperAdminRole(caller.role);
    const maint = await ensureAutomatedAnnualMaintenance();

    const [users, requests, invitations, organizations, holidaysData, auditLogs] =
        await Promise.all([
            prisma.user.findMany({
                where: isSuperAdmin ? undefined : { organizationId: caller.organizationId },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    surname: true,
                    position: true,
                    join_date: true,
                    birthday: true,
                    role: true,
                    isActive: true,
                    organizationId: true,
                    saldo_dias_corridos: true,
                    saldo_dias_habiles: true,
                    lastBalanceRenewalYear: true,
                    organization: {
                        select: { id: true, name: true },
                    },
                },
                orderBy: { name: "asc" },
            }),
            prisma.vacationRequest.findMany({
                where: isSuperAdmin
                    ? undefined
                    : { user: { organizationId: caller.organizationId } },
                select: {
                    id: true,
                    startDate: true,
                    endDate: true,
                    requestType: true,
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
                    user: {
                        select: {
                            id: true,
                            email: true,
                            name: true,
                            surname: true,
                            position: true,
                            organizationId: true,
                            organization: { select: { name: true } },
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
            }),
            prisma.invitation.findMany({
                where: isSuperAdmin
                    ? undefined
                    : { organizationId: caller.organizationId, role: "EMPLOYEE" },
                select: {
                    id: true,
                    email: true,
                    role: true,
                    presetName: true,
                    presetSurname: true,
                    presetPosition: true,
                    expiresAt: true,
                    usedAt: true,
                    revokedAt: true,
                    createdAt: true,
                    organization: {
                        select: { id: true, name: true },
                    },
                    invitedBy: {
                        select: { name: true, surname: true, email: true },
                    },
                },
                orderBy: { createdAt: "desc" },
                take: 100,
            }),
            isSuperAdmin
                ? prisma.organization.findMany({
                      select: {
                          id: true,
                          name: true,
                          domain: true,
                          autoRenewBalances: true,
                      },
                      orderBy: { name: "asc" },
                  })
                : prisma.organization.findMany({
                      where: { id: caller.organizationId },
                      select: {
                          id: true,
                          name: true,
                          domain: true,
                          autoRenewBalances: true,
                      },
                  }),
            getEffectiveHolidays({
                organizationId: caller.organizationId,
                years: [
                    maint.currentYear,
                    maint.nextYear,
                    maint.nextYear + 1,
                    maint.nextYear + 2,
                ],
                includeAllOrgs: isSuperAdmin,
            }),
            prisma.auditLog.findMany({
                where: isSuperAdmin
                    ? undefined
                    : { organizationId: caller.organizationId },
                select: {
                    id: true,
                    action: true,
                    actorEmail: true,
                    actorRole: true,
                    summary: true,
                    createdAt: true,
                    organization: {
                        select: { name: true },
                    },
                },
                orderBy: { createdAt: "desc" },
                take: 150,
            }),
        ]);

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

                        <LiquidGlassNav showAdmin isSuperAdmin={isSuperAdmin} />

                        <span
                            className={`hidden lg:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                                isSuperAdmin
                                    ? "bg-indigo-50/90 text-indigo-800 border-indigo-200"
                                    : "bg-blue-50/90 text-blue-800 border-blue-200"
                            }`}
                        >
                            <Shield className="w-3 h-3" aria-hidden="true" />
                            {isSuperAdmin ? "SUPER ADMIN" : "ADMIN"}
                        </span>
                    </div>

                    <div className="flex items-center gap-2">
                        <NotificationBellServer userId={caller.id} />
                        <Link
                            href="/dashboard"
                            className="liquid-glass-btn hidden sm:inline-flex md:hidden items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            Panel
                        </Link>
                        <form
                            action={async () => {
                                "use server";
                                await signOut({ redirectTo: "/" });
                            }}
                        >
                            <button
                                type="submit"
                                className="liquid-glass-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                            >
                                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                                Salir
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        {isSuperAdmin ? "Consola de Super Administración" : "Panel de Recursos Humanos"}
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        {isSuperAdmin
                            ? "Administración global de organizaciones, administradores, personal, feriados, renovación anual y auditoría."
                            : "Gestión de personal, saldos, solicitudes, feriados, renovación anual y auditoría de tu organización."}
                    </p>
                </div>

                <AdminDashboardClient
                    currentUserId={caller.id}
                    currentUserRole={caller.role}
                    callerOrganizationId={caller.organizationId}
                    currentYear={maint.currentYear}
                    organizations={organizations}
                    holidays={holidaysData.holidays}
                    auditLogs={auditLogs.map((a) => ({
                        id: a.id,
                        action: a.action,
                        actorEmail: a.actorEmail,
                        actorRole: a.actorRole,
                        organizationName: a.organization?.name ?? null,
                        summary: a.summary,
                        createdAt: a.createdAt.toISOString(),
                    }))}
                    users={users.map((u) => ({
                        id: u.id,
                        email: u.email,
                        name: u.name,
                        surname: u.surname,
                        position: u.position,
                        role: u.role,
                        isActive: u.isActive,
                        organizationId: u.organizationId,
                        organizationName: u.organization.name,
                        saldo_dias_corridos: u.saldo_dias_corridos,
                        saldo_dias_habiles: u.saldo_dias_habiles,
                        lastBalanceRenewalYear: u.lastBalanceRenewalYear,
                        join_date: u.join_date?.toISOString() ?? null,
                        birthday: u.birthday?.toISOString() ?? null,
                    }))}
                    requests={requests.map((r) => ({
                        id: r.id,
                        requestType: r.requestType,
                        daysUsedCorridos: r.daysUsedCorridos,
                        daysUsedHabiles: r.daysUsedHabiles,
                        employeeNote: r.employeeNote,
                        rejectionReason: r.rejectionReason,
                        status: r.status,
                        startDate: r.startDate.toISOString(),
                        endDate: r.endDate.toISOString(),
                        createdAt: r.createdAt.toISOString(),
                        attachment: r.attachment
                            ? {
                                  id: r.attachment.id,
                                  originalName: r.attachment.originalName,
                                  sizeBytes: r.attachment.sizeBytes,
                              }
                            : null,
                        user: {
                            id: r.user.id,
                            email: r.user.email,
                            name: r.user.name,
                            surname: r.user.surname,
                            position: r.user.position,
                            organizationId: r.user.organizationId,
                            organizationName: r.user.organization.name,
                        },
                    }))}
                    invitations={invitations.map((inv) => ({
                        id: inv.id,
                        email: inv.email,
                        role: inv.role,
                        presetName: inv.presetName,
                        presetSurname: inv.presetSurname,
                        presetPosition: inv.presetPosition,
                        organizationName: inv.organization.name,
                        invitedByLabel:
                            `${inv.invitedBy.name ?? ""} ${inv.invitedBy.surname ?? ""}`.trim() ||
                            inv.invitedBy.email,
                        expiresAt: inv.expiresAt.toISOString(),
                        usedAt: inv.usedAt?.toISOString() ?? null,
                        revokedAt: inv.revokedAt?.toISOString() ?? null,
                        createdAt: inv.createdAt.toISOString(),
                    }))}
                />
            </div>
        </div>
    );
}

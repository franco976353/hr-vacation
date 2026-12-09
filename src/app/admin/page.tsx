import { signOut } from "@/auth";
import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarCheck2, LogOut, Shield } from "lucide-react";
import AdminDashboardClient from "./AdminDashboardClient";

export default async function AdminDirectoryPage() {
    const caller = await getCurrentUser();
    if (!caller) redirect("/");

    if (!isAdminRole(caller.role)) {
        redirect("/dashboard");
    }

    const isSuperAdmin = isSuperAdminRole(caller.role);

    const [users, requests, invitations, organizations] = await Promise.all([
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
                saldo_dias_corridos: true,
                saldo_dias_habiles: true,
                organization: {
                    select: { id: true, name: true },
                },
            },
            orderBy: { name: "asc" },
        }),
        prisma.vacationRequest.findMany({
            where: isSuperAdmin ? undefined : { user: { organizationId: caller.organizationId } },
            select: {
                id: true,
                startDate: true,
                endDate: true,
                requestType: true,
                daysUsedCorridos: true,
                daysUsedHabiles: true,
                status: true,
                createdAt: true,
                user: {
                    select: {
                        id: true,
                        email: true,
                        name: true,
                        surname: true,
                        position: true,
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
                  select: { id: true, name: true, domain: true },
                  orderBy: { name: "asc" },
              })
            : prisma.organization.findMany({
                  where: { id: caller.organizationId },
                  select: { id: true, name: true, domain: true },
              }),
    ]);

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            {/* Barra superior corporativa */}
            <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <Link
                            href="/dashboard"
                            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition"
                        >
                            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Volver al panel</span>
                        </Link>
                        <span className="h-5 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-slate-900 flex items-center justify-center">
                                <CalendarCheck2 className="w-3.5 h-3.5 text-white" aria-hidden="true" />
                            </div>
                            <span className="text-sm font-semibold text-slate-900">
                                {isSuperAdmin ? "Super Administración" : "Administración"}
                            </span>
                            <span
                                className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                    isSuperAdmin
                                        ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                                        : "bg-blue-50 text-blue-800 border-blue-200"
                                }`}
                            >
                                <Shield className="w-3 h-3" aria-hidden="true" />
                                {isSuperAdmin ? "SUPER ADMIN" : "ADMIN"}
                            </span>
                        </div>
                    </div>

                    <form
                        action={async () => {
                            "use server";
                            await signOut({ redirectTo: "/" });
                        }}
                    >
                        <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition"
                        >
                            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                            Salir
                        </button>
                    </form>
                </div>
            </header>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                        {isSuperAdmin ? "Consola de Super Administración" : "Panel de Recursos Humanos"}
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        {isSuperAdmin
                            ? "Administración global de organizaciones, administradores, personal y solicitudes."
                            : "Gestión de personal, saldos de vacaciones, solicitudes y altas de tu organización."}
                    </p>
                </div>

                <AdminDashboardClient
                    currentUserId={caller.id}
                    currentUserRole={caller.role}
                    organizations={organizations}
                    users={users.map((u) => ({
                        id: u.id,
                        email: u.email,
                        name: u.name,
                        surname: u.surname,
                        position: u.position,
                        role: u.role,
                        isActive: u.isActive,
                        organizationName: u.organization.name,
                        saldo_dias_corridos: u.saldo_dias_corridos,
                        saldo_dias_habiles: u.saldo_dias_habiles,
                        join_date: u.join_date?.toISOString() ?? null,
                        birthday: u.birthday?.toISOString() ?? null,
                    }))}
                    requests={requests.map((r) => ({
                        id: r.id,
                        requestType: r.requestType,
                        daysUsedCorridos: r.daysUsedCorridos,
                        daysUsedHabiles: r.daysUsedHabiles,
                        status: r.status,
                        startDate: r.startDate.toISOString(),
                        endDate: r.endDate.toISOString(),
                        createdAt: r.createdAt.toISOString(),
                        user: {
                            id: r.user.id,
                            email: r.user.email,
                            name: r.user.name,
                            surname: r.user.surname,
                            position: r.user.position,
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

import { signOut } from "@/auth";
import { getCurrentUser, isAdminRole, isSuperAdminRole } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarCheck2, LogOut, Shield } from "lucide-react";
import LiquidGlassNav from "@/components/ui/LiquidGlassNav";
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
        <div className="min-h-screen bg-app-mesh text-slate-900">
            {/* Barra superior corporativa Glassmorphism */}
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
                        <Link
                            href="/dashboard"
                            className="liquid-glass-btn md:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950"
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

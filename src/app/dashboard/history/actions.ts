"use server";

import { prisma } from "@/lib/prisma";
import { isValidUuid, requireAuth } from "@/lib/auth-guards";
import { recordAuditLog } from "@/lib/audit";
import { notifyOrganizationAdmins } from "@/lib/notifications";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sendCancelledVacationRequestEmailToAdmins } from "@/lib/mail";
import { revalidatePath } from "next/cache";

export interface CancelRequestFeedback {
    error?: string;
    success?: string;
}

export async function cancelOwnVacationRequestAction(
    requestId: string
): Promise<CancelRequestFeedback> {
    let authUser;
    try {
        authUser = await requireAuth();
    } catch {
        return { error: "Debes iniciar sesión para cancelar una solicitud." };
    }

    if (!isValidUuid(requestId)) {
        return { error: "Identificador de solicitud inválido." };
    }

    const rl = await checkRateLimit(`cancel-request:${authUser.id}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
        return { error: "Demasiadas operaciones en poco tiempo. Intenta en unos minutos." };
    }

    try {
        const txResult = await prisma.$transaction(async (tx) => {
            // Anti-IDOR estricto: la solicitud debe pertenecer al usuario autenticado
            const req = await tx.vacationRequest.findFirst({
                where: {
                    id: requestId,
                    userId: authUser.id,
                },
                select: {
                    id: true,
                    status: true,
                    requestType: true,
                    startDate: true,
                    endDate: true,
                    daysUsedCorridos: true,
                    daysUsedHabiles: true,
                    user: {
                        select: {
                            name: true,
                            surname: true,
                            email: true,
                            organizationId: true,
                            organization: { select: { name: true } },
                        },
                    },
                },
            });

            if (!req) {
                return { ok: false as const, error: "Solicitud no encontrada." };
            }

            if (req.status !== "PENDING") {
                return {
                    ok: false as const,
                    error: "Solo puedes cancelar solicitudes que aún estén pendientes de revisión.",
                };
            }

            // Actualización condicional atómica para impedir doble reintegro de saldo
            const updated = await tx.vacationRequest.updateMany({
                where: {
                    id: req.id,
                    userId: authUser.id,
                    status: "PENDING",
                },
                data: {
                    status: "CANCELLED",
                    cancelledAt: new Date(),
                },
            });

            if (updated.count !== 1) {
                return {
                    ok: false as const,
                    error: "La solicitud ya fue procesada o modificada. Recarga la página.",
                };
            }

            await tx.user.update({
                where: { id: authUser.id },
                data: {
                    saldo_dias_corridos: { increment: req.daysUsedCorridos },
                    saldo_dias_habiles: { increment: req.daysUsedHabiles },
                },
            });

            const orgAdmins = await tx.user.findMany({
                where: {
                    organizationId: req.user.organizationId,
                    role: "ADMIN",
                    isActive: true,
                },
                select: { email: true },
            });
            let adminEmails = orgAdmins.map((a) => a.email);
            if (adminEmails.length === 0) {
                const superAdmins = await tx.user.findMany({
                    where: { role: "SUPER_ADMIN", isActive: true },
                    select: { email: true },
                });
                adminEmails = superAdmins.map((s) => s.email);
            }

            return {
                ok: true as const,
                requestType: req.requestType,
                startDate: req.startDate,
                endDate: req.endDate,
                daysCount:
                    req.requestType === "vacaciones" ? req.daysUsedCorridos : req.daysUsedHabiles,
                employeeName:
                    `${req.user.name ?? ""} ${req.user.surname ?? ""}`.trim() || req.user.email,
                organizationName: req.user.organization.name,
                adminEmails,
            };
        });

        if (!txResult.ok) {
            return { error: txResult.error };
        }

        await recordAuditLog({
            action: "REQUEST_CANCELLED",
            actorId: authUser.id,
            actorEmail: authUser.email,
            actorRole: authUser.role,
            organizationId: authUser.organizationId,
            targetType: "VacationRequest",
            targetId: requestId,
            summary: `El colaborador canceló su solicitud pendiente (${txResult.daysCount} días reintegrados).`,
        });

        await notifyOrganizationAdmins({
            organizationId: authUser.organizationId,
            excludeUserId: authUser.id,
            title: `Solicitud cancelada por ${txResult.employeeName}`,
            body: `Anuló su solicitud pendiente del ${txResult.startDate.toLocaleDateString("es-AR", { timeZone: "UTC" })} al ${txResult.endDate.toLocaleDateString("es-AR", { timeZone: "UTC" })}.`,
            href: "/admin",
            tone: "info",
        });

        console.info("[SECURITY] Solicitud pendiente cancelada por el colaborador", {
            actorId: authUser.id,
            requestId,
            timestamp: new Date().toISOString(),
        });

        if (txResult.adminEmails.length > 0) {
            try {
                await sendCancelledVacationRequestEmailToAdmins({
                    adminEmails: txResult.adminEmails,
                    employeeName: txResult.employeeName,
                    organizationName: txResult.organizationName,
                    requestType: txResult.requestType,
                    startDate: txResult.startDate,
                    endDate: txResult.endDate,
                    daysCount: txResult.daysCount,
                });
            } catch (mailError) {
                console.warn(
                    "[SECURITY] Solicitud cancelada pero falló aviso SMTP a administradores:",
                    mailError instanceof Error ? mailError.name : "UnknownMailError"
                );
            }
        }

        revalidatePath("/dashboard");
        revalidatePath("/dashboard/history");
        revalidatePath("/admin");

        return { success: "Solicitud cancelada y días reintegrados a tu saldo." };
    } catch (error) {
        console.error(
            "[SECURITY] Error en cancelOwnVacationRequestAction:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo cancelar la solicitud. Intenta nuevamente." };
    }
}

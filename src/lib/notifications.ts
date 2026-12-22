import { prisma } from "@/lib/prisma";

export type NotificationTone = "info" | "success" | "warning" | "danger";

function sanitizeInternalHref(href?: string | null): string | null {
    if (!href) return null;
    const trimmed = href.trim();
    // Prevenir Open Redirect y esquemas peligrosos (javascript:, data:, //evil.com)
    if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
        return null;
    }
    return trimmed.slice(0, 200);
}

export async function createNotificationsForUsers(params: {
    userIds: string[];
    title: string;
    body: string;
    href?: string | null;
    tone?: NotificationTone;
}): Promise<void> {
    const uniqueIds = Array.from(new Set(params.userIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const safeHref = sanitizeInternalHref(params.href);
    const safeTitle = params.title.trim().slice(0, 140);
    const safeBody = params.body.trim().slice(0, 400);
    const tone = params.tone ?? "info";

    try {
        await prisma.notification.createMany({
            data: uniqueIds.map((userId) => ({
                userId,
                title: safeTitle,
                body: safeBody,
                href: safeHref,
                tone,
            })),
        });
    } catch (error) {
        console.error(
            "[SECURITY] Error creando notificaciones internas:",
            error instanceof Error ? error.name : "UnknownNotificationError"
        );
    }
}

export async function notifyOrganizationAdmins(params: {
    organizationId: string;
    excludeUserId?: string;
    title: string;
    body: string;
    href?: string | null;
    tone?: NotificationTone;
}): Promise<void> {
    try {
        const orgAdmins = await prisma.user.findMany({
            where: {
                organizationId: params.organizationId,
                role: "ADMIN",
                isActive: true,
                ...(params.excludeUserId ? { id: { not: params.excludeUserId } } : {}),
            },
            select: { id: true },
        });

        let targetIds = orgAdmins.map((a) => a.id);

        if (targetIds.length === 0) {
            const superAdmins = await prisma.user.findMany({
                where: {
                    role: "SUPER_ADMIN",
                    isActive: true,
                    ...(params.excludeUserId ? { id: { not: params.excludeUserId } } : {}),
                },
                select: { id: true },
            });
            targetIds = superAdmins.map((s) => s.id);
        }

        if (targetIds.length > 0) {
            await createNotificationsForUsers({
                userIds: targetIds,
                title: params.title,
                body: params.body,
                href: params.href,
                tone: params.tone,
            });
        }
    } catch (error) {
        console.error(
            "[SECURITY] Error notificando a administradores:",
            error instanceof Error ? error.name : "UnknownNotificationError"
        );
    }
}

export interface SafeNotificationItem {
    id: string;
    title: string;
    body: string;
    href: string | null;
    tone: string;
    isRead: boolean;
    createdAt: string;
}

export async function getUserNotificationsSummary(
    userId: string,
    limit = 20
): Promise<{ items: SafeNotificationItem[]; unreadCount: number }> {
    const [rows, unreadCount] = await Promise.all([
        prisma.notification.findMany({
            where: { userId },
            select: {
                id: true,
                title: true,
                body: true,
                href: true,
                tone: true,
                readAt: true,
                createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: limit,
        }),
        prisma.notification.count({
            where: { userId, readAt: null },
        }),
    ]);

    return {
        unreadCount,
        items: rows.map((r) => ({
            id: r.id,
            title: r.title,
            body: r.body,
            href: sanitizeInternalHref(r.href),
            tone: r.tone,
            isRead: Boolean(r.readAt),
            createdAt: r.createdAt.toISOString(),
        })),
    };
}

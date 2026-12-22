"use server";

import { prisma } from "@/lib/prisma";
import { isValidUuid, requireAuth } from "@/lib/auth-guards";
import { revalidatePath } from "next/cache";

export async function markNotificationReadAction(notificationId: string) {
    const caller = await requireAuth();
    if (!isValidUuid(notificationId)) return;

    // Anti-IDOR estricto: solo modifica notificaciones cuyo userId coincide con caller.id
    await prisma.notification.updateMany({
        where: {
            id: notificationId,
            userId: caller.id,
            readAt: null,
        },
        data: {
            readAt: new Date(),
        },
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
    revalidatePath("/dashboard/request");
    revalidatePath("/admin");
}

export async function markAllNotificationsReadAction() {
    const caller = await requireAuth();

    await prisma.notification.updateMany({
        where: {
            userId: caller.id,
            readAt: null,
        },
        data: {
            readAt: new Date(),
        },
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
    revalidatePath("/dashboard/request");
    revalidatePath("/admin");
}

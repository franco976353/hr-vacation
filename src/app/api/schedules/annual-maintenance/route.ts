import { handleSchedule } from "@vercel/schedules";
import { ensureAutomatedAnnualMaintenance } from "@/lib/annual-automation";

export const POST = handleSchedule(async (metadata) => {
    const res = await ensureAutomatedAnnualMaintenance();
    console.info("[SCHEDULE] Mantenimiento anual automático ejecutado", {
        scheduleName: metadata.name,
        executionId: metadata.executionId,
        currentYear: res.currentYear,
        nextYear: res.nextYear,
        renewedUsers: res.renewedUsers,
        scheduledAt: metadata.scheduledAt.toISOString(),
    });
});

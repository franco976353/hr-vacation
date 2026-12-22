import { getUserNotificationsSummary } from "@/lib/notifications";
import NotificationBell from "./NotificationBell";

export default async function NotificationBellServer({ userId }: { userId: string }) {
    const { items, unreadCount } = await getUserNotificationsSummary(userId, 20);
    return <NotificationBell initialItems={items} initialUnreadCount={unreadCount} />;
}

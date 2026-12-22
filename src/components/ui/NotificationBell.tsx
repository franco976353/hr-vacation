"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, CheckCircle2, Clock, Info, XCircle } from "lucide-react";
import type { SafeNotificationItem } from "@/lib/notifications";
import {
    markAllNotificationsReadAction,
    markNotificationReadAction,
} from "@/actions/notification-actions";

export default function NotificationBell({
    initialItems,
    initialUnreadCount,
}: {
    initialItems: SafeNotificationItem[];
    initialUnreadCount: number;
}) {
    const popoverId = useId();
    const router = useRouter();
    const popoverRef = useRef<HTMLDivElement>(null);
    const [items, setItems] = useState<SafeNotificationItem[]>(initialItems);
    const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
    const [isPending, startTransition] = useTransition();

    function closePopover() {
        const el = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
        if (el && typeof el.hidePopover === "function") {
            try {
                el.hidePopover();
            } catch {
                // Ignorar si ya está cerrado
            }
        }
    }

    function handleNotificationClick(item: SafeNotificationItem) {
        if (!item.isRead) {
            setItems((prev) =>
                prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
            );
            setUnreadCount((c) => Math.max(0, c - 1));
            startTransition(() => {
                void markNotificationReadAction(item.id);
            });
        }
        closePopover();
        if (item.href && item.href.startsWith("/") && !item.href.startsWith("//")) {
            router.push(item.href);
        }
    }

    function handleMarkAllRead() {
        if (unreadCount === 0) return;
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
        startTransition(() => {
            void markAllNotificationsReadAction();
        });
    }

    function renderToneIcon(tone: string) {
        if (tone === "success") {
            return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />;
        }
        if (tone === "danger") {
            return <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />;
        }
        if (tone === "warning") {
            return <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />;
        }
        return <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />;
    }

    return (
        <>
            <button
                type="button"
                popoverTarget={popoverId}
                title="Centro de notificaciones"
                aria-label={
                    unreadCount > 0
                        ? `Notificaciones (${unreadCount} sin leer)`
                        : "Notificaciones"
                }
                className="liquid-glass-btn relative p-2 rounded-xl text-slate-700 hover:text-slate-950 cursor-pointer"
            >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                    <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 min-w-[1.15rem] h-[1.15rem] px-1 rounded-full bg-gradient-to-tr from-blue-700 to-cyan-600 text-white text-[10px] font-bold inline-flex items-center justify-center shadow-xs tabular-nums"
                    >
                        {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                )}
            </button>

            <div
                ref={popoverRef}
                id={popoverId}
                popover="auto"
                className="notification-popover glass-card rounded-2xl p-0 w-[min(23rem,calc(100vw-2rem))] max-h-[min(28rem,calc(100dvh-6rem))] overflow-hidden z-50 text-slate-900"
            >
                <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-white/60">
                    <div>
                        <h2 className="text-sm font-semibold text-slate-900">Notificaciones</h2>
                        <p className="text-[11px] text-slate-500">
                            {unreadCount > 0
                                ? `${unreadCount} pendiente(s) de lectura`
                                : "Estás al día"}
                        </p>
                    </div>
                    {unreadCount > 0 && (
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={handleMarkAllRead}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer disabled:opacity-50"
                        >
                            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Marcar leídas
                        </button>
                    )}
                </div>

                <div className="overflow-y-auto max-h-[22rem] divide-y divide-slate-100">
                    {items.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => handleNotificationClick(item)}
                            className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-2.5 cursor-pointer ${
                                item.isRead
                                    ? "bg-transparent hover:bg-slate-50/80"
                                    : "bg-blue-50/60 hover:bg-blue-50/90"
                            }`}
                        >
                            {renderToneIcon(item.tone)}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                    <p
                                        className={`text-xs leading-snug ${
                                            item.isRead
                                                ? "font-medium text-slate-800"
                                                : "font-semibold text-slate-950"
                                        }`}
                                    >
                                        {item.title}
                                    </p>
                                    {!item.isRead && (
                                        <span
                                            aria-hidden="true"
                                            className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1"
                                        />
                                    )}
                                </div>
                                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 break-words">
                                    {item.body}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                                    {new Date(item.createdAt).toLocaleString("es-AR", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                    })}
                                </p>
                            </div>
                        </button>
                    ))}

                    {items.length === 0 && (
                        <div className="px-4 py-10 text-center text-xs text-slate-500">
                            Aún no tienes notificaciones registradas.
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}

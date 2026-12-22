"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { BarChart3, CalendarHeart, FileText, ShieldAlert, UserPlus, Users } from "lucide-react";

type TabId = "analytics" | "users" | "requests" | "invitations" | "holidays" | "audit";

interface AdminTabsProps {
    analyticsContent: React.ReactNode;
    usersContent: React.ReactNode;
    requestsContent: React.ReactNode;
    invitationsContent: React.ReactNode;
    holidaysContent: React.ReactNode;
    auditContent: React.ReactNode;
    usersCount: number;
    pendingCount: number;
    activeInvitesCount: number;
    holidaysCount: number;
    auditCount: number;
}

const TAB_ORDER: TabId[] = [
    "analytics",
    "users",
    "requests",
    "invitations",
    "holidays",
    "audit",
];

export default function AdminTabs({
    analyticsContent,
    usersContent,
    requestsContent,
    invitationsContent,
    holidaysContent,
    auditContent,
    usersCount,
    pendingCount,
    activeInvitesCount,
    holidaysCount,
    auditCount,
}: AdminTabsProps) {
    const baseId = useId();
    const [active, setActive] = useState<TabId>("analytics");
    const [hovered, setHovered] = useState<TabId | null>(null);

    const trackRef = useRef<HTMLDivElement>(null);
    const btnRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
        analytics: null,
        users: null,
        requests: null,
        invitations: null,
        holidays: null,
        audit: null,
    });
    const panelRefs = useRef<Record<TabId, HTMLDivElement | null>>({
        analytics: null,
        users: null,
        requests: null,
        invitations: null,
        holidays: null,
        audit: null,
    });
    const dropletRef = useRef<HTMLSpanElement>(null);

    const [droplet, setDroplet] = useState({
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        visible: false,
        ready: false,
    });

    const targetTab = hovered ?? active;

    const measure = useCallback((tab: TabId) => {
        const track = trackRef.current;
        const el = btnRefs.current[tab];
        if (!track || !el) return;

        const trackRect = track.getBoundingClientRect();
        const itemRect = el.getBoundingClientRect();
        if (trackRect.width === 0 || itemRect.width === 0) return;

        const left = itemRect.left - trackRect.left - track.clientLeft + track.scrollLeft;
        const top = itemRect.top - trackRect.top - track.clientTop + track.scrollTop;

        setDroplet((prev) => ({
            left,
            top,
            width: itemRect.width,
            height: itemRect.height,
            visible: true,
            ready: prev.visible ? true : prev.ready,
        }));
    }, []);

    useLayoutEffect(() => {
        measure(targetTab);
    }, [
        targetTab,
        usersCount,
        pendingCount,
        activeInvitesCount,
        holidaysCount,
        auditCount,
        measure,
    ]);

    useEffect(() => {
        const id = requestAnimationFrame(() => {
            setDroplet((prev) => (prev.visible && !prev.ready ? { ...prev, ready: true } : prev));
        });
        return () => cancelAnimationFrame(id);
    }, [droplet.visible]);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;

        const ro = new ResizeObserver(() => {
            measure(targetTab);
        });
        ro.observe(track);
        TAB_ORDER.forEach((tabId) => {
            const btn = btnRefs.current[tabId];
            if (btn) ro.observe(btn);
        });

        return () => ro.disconnect();
    }, [targetTab, measure]);

    useEffect(() => {
        const cleanups: Array<() => void> = [];

        TAB_ORDER.forEach((tabId) => {
            const panel = panelRefs.current[tabId];
            if (!panel) return;

            if (tabId === active) {
                panel.removeAttribute("hidden");
            } else {
                panel.setAttribute("hidden", "until-found");
            }

            const onBeforeMatch = () => {
                setActive(tabId);
            };
            panel.addEventListener("beforematch", onBeforeMatch);
            cleanups.push(() => panel.removeEventListener("beforematch", onBeforeMatch));
        });

        return () => {
            cleanups.forEach((fn) => fn());
        };
    }, [active]);

    function updateCaustic(clientX: number, clientY: number, tab: TabId) {
        const dropEl = dropletRef.current;
        const targetEl = btnRefs.current[tab];
        if (!dropEl || !targetEl) return;

        const rect = targetEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
            const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
            dropEl.style.setProperty("--lx", `${x.toFixed(1)}%`);
            dropEl.style.setProperty("--ly", `${y.toFixed(1)}%`);
        }
    }

    function selectAndReveal(nextTab: TabId) {
        setActive(nextTab);
        btnRefs.current[nextTab]?.scrollIntoView({
            block: "nearest",
            inline: "nearest",
        });
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        const currentIndex = TAB_ORDER.indexOf(active);
        let nextIndex = -1;

        if (e.key === "ArrowRight") {
            nextIndex = (currentIndex + 1) % TAB_ORDER.length;
        } else if (e.key === "ArrowLeft") {
            nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
        } else if (e.key === "Home") {
            nextIndex = 0;
        } else if (e.key === "End") {
            nextIndex = TAB_ORDER.length - 1;
        }

        if (nextIndex !== -1) {
            e.preventDefault();
            const nextTab = TAB_ORDER[nextIndex];
            selectAndReveal(nextTab);
            btnRefs.current[nextTab]?.focus();
        }
    }

    const tabsMeta: Array<{
        id: TabId;
        label: string;
        icon: typeof Users;
        badge?: { text: string; tone: "blue" | "amber" | "emerald" | "indigo" | "slate" };
    }> = [
        {
            id: "analytics",
            label: "Analítica",
            icon: BarChart3,
        },
        {
            id: "users",
            label: "Directorio",
            icon: Users,
            badge: { text: String(usersCount), tone: "blue" },
        },
        {
            id: "requests",
            label: "Solicitudes",
            icon: FileText,
            badge:
                pendingCount > 0
                    ? { text: `${pendingCount} pend.`, tone: "amber" }
                    : undefined,
        },
        {
            id: "invitations",
            label: "Invitaciones y Org.",
            icon: UserPlus,
            badge:
                activeInvitesCount > 0
                    ? { text: String(activeInvitesCount), tone: "emerald" }
                    : undefined,
        },
        {
            id: "holidays",
            label: "Feriados y Renovación",
            icon: CalendarHeart,
            badge:
                holidaysCount > 0
                    ? { text: String(holidaysCount), tone: "indigo" }
                    : undefined,
        },
        {
            id: "audit",
            label: "Auditoría",
            icon: ShieldAlert,
            badge: auditCount > 0 ? { text: String(auditCount), tone: "slate" } : undefined,
        },
    ];

    const panels: Record<TabId, React.ReactNode> = {
        analytics: analyticsContent,
        users: usersContent,
        requests: requestsContent,
        invitations: invitationsContent,
        holidays: holidaysContent,
        audit: auditContent,
    };

    return (
        <div className="w-full">
            <div className="mb-6 overflow-x-auto px-2 py-2.5 -mx-2 -my-1.5">
                <div
                    ref={trackRef}
                    role="tablist"
                    aria-label="Secciones de administración"
                    onKeyDown={handleKeyDown}
                    onPointerMove={(e) => updateCaustic(e.clientX, e.clientY, hovered ?? active)}
                    onPointerLeave={() => setHovered(null)}
                    className="liquid-glass-track inline-flex items-center gap-1.5 p-1.5 rounded-2xl"
                >
                    <span
                        ref={dropletRef}
                        aria-hidden="true"
                        data-ready={droplet.ready ? "true" : "false"}
                        className="liquid-glass-droplet pointer-events-none absolute left-0 top-0 rounded-xl z-0"
                        style={{
                            width: `${droplet.width}px`,
                            height: `${droplet.height}px`,
                            transform: `translate3d(${droplet.left}px, ${droplet.top}px, 0)`,
                            opacity: droplet.visible ? 1 : 0,
                        }}
                    />

                    {tabsMeta.map((tab) => {
                        const Icon = tab.icon;
                        const isSelected = active === tab.id;
                        const badgeToneClass =
                            tab.badge?.tone === "amber"
                                ? "bg-amber-100 text-amber-900"
                                : tab.badge?.tone === "emerald"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : tab.badge?.tone === "indigo"
                                    ? "bg-indigo-100/90 text-indigo-800"
                                    : isSelected
                                      ? "bg-blue-100/90 text-blue-800"
                                      : "bg-slate-200/75 text-slate-700";

                        return (
                            <button
                                key={tab.id}
                                ref={(n) => {
                                    btnRefs.current[tab.id] = n;
                                }}
                                id={`${baseId}-tab-${tab.id}`}
                                type="button"
                                role="tab"
                                tabIndex={isSelected ? 0 : -1}
                                aria-selected={isSelected}
                                onClick={() => selectAndReveal(tab.id)}
                                onPointerEnter={(e) => {
                                    setHovered(tab.id);
                                    updateCaustic(e.clientX, e.clientY, tab.id);
                                }}
                                onFocus={() => setHovered(tab.id)}
                                onBlur={() => setHovered(null)}
                                className="liquid-tab flex-none z-10 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer select-none"
                            >
                                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{tab.label}</span>
                                {tab.badge && (
                                    <span
                                        className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums transition-colors ${badgeToneClass}`}
                                    >
                                        {tab.badge.text}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div>
                {TAB_ORDER.map((tabId) => (
                    <div
                        key={tabId}
                        ref={(n) => {
                            panelRefs.current[tabId] = n;
                        }}
                        role="tabpanel"
                        aria-labelledby={`${baseId}-tab-${tabId}`}
                        hidden={active !== tabId}
                    >
                        <div className="w-full">{panels[tabId]}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}

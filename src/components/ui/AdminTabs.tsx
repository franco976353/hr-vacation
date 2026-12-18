"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Users, FileText, UserPlus } from "lucide-react";

type TabId = "users" | "requests" | "invitations";

interface AdminTabsProps {
    usersContent: React.ReactNode;
    requestsContent: React.ReactNode;
    invitationsContent: React.ReactNode;
    usersCount: number;
    pendingCount: number;
    activeInvitesCount: number;
}

const TAB_ORDER: TabId[] = ["users", "requests", "invitations"];

export default function AdminTabs({
    usersContent,
    requestsContent,
    invitationsContent,
    usersCount,
    pendingCount,
    activeInvitesCount,
}: AdminTabsProps) {
    const baseId = useId();
    const [active, setActive] = useState<TabId>("users");
    const [hovered, setHovered] = useState<TabId | null>(null);

    const trackRef = useRef<HTMLDivElement>(null);
    const btnRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
        users: null,
        requests: null,
        invitations: null,
    });
    const panelRefs = useRef<Record<TabId, HTMLDivElement | null>>({
        users: null,
        requests: null,
        invitations: null,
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
    }, [targetTab, usersCount, pendingCount, activeInvitesCount, measure]);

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

    // Sincronizar hidden="until-found" + evento beforematch para búsqueda nativa en página (Ctrl+F)
    useEffect(() => {
        const cleanups: Array<() => void> = [];

        TAB_ORDER.forEach((tabId) => {
            const panel = panelRefs.current[tabId];
            if (!panel) return;

            if (tabId === active) {
                panel.removeAttribute("hidden");
            } else {
                // En navegadores sin soporte de until-found actúa como hidden booleano estándar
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

    return (
        <div className="w-full">
            {/* Padding externo evita que overflow-x-auto recorte las sombras/bordes especulares del Liquid Glass */}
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

                    <button
                        ref={(n) => {
                            btnRefs.current.users = n;
                        }}
                        id={`${baseId}-tab-users`}
                        type="button"
                        role="tab"
                        tabIndex={active === "users" ? 0 : -1}
                        aria-selected={active === "users"}
                        onClick={() => selectAndReveal("users")}
                        onPointerEnter={(e) => {
                            setHovered("users");
                            updateCaustic(e.clientX, e.clientY, "users");
                        }}
                        onFocus={() => setHovered("users")}
                        onBlur={() => setHovered(null)}
                        className="liquid-tab flex-none z-10 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer select-none"
                    >
                        <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Directorio</span>
                        <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums transition-colors ${
                                active === "users"
                                    ? "bg-blue-100/90 text-blue-800"
                                    : "bg-slate-200/75 text-slate-700"
                            }`}
                        >
                            {usersCount}
                        </span>
                    </button>

                    <button
                        ref={(n) => {
                            btnRefs.current.requests = n;
                        }}
                        id={`${baseId}-tab-requests`}
                        type="button"
                        role="tab"
                        tabIndex={active === "requests" ? 0 : -1}
                        aria-selected={active === "requests"}
                        onClick={() => selectAndReveal("requests")}
                        onPointerEnter={(e) => {
                            setHovered("requests");
                            updateCaustic(e.clientX, e.clientY, "requests");
                        }}
                        onFocus={() => setHovered("requests")}
                        onBlur={() => setHovered(null)}
                        className="liquid-tab flex-none z-10 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer select-none"
                    >
                        <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Solicitudes</span>
                        {pendingCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 tabular-nums">
                                {pendingCount} pend.
                            </span>
                        )}
                    </button>

                    <button
                        ref={(n) => {
                            btnRefs.current.invitations = n;
                        }}
                        id={`${baseId}-tab-invitations`}
                        type="button"
                        role="tab"
                        tabIndex={active === "invitations" ? 0 : -1}
                        aria-selected={active === "invitations"}
                        onClick={() => selectAndReveal("invitations")}
                        onPointerEnter={(e) => {
                            setHovered("invitations");
                            updateCaustic(e.clientX, e.clientY, "invitations");
                        }}
                        onFocus={() => setHovered("invitations")}
                        onBlur={() => setHovered(null)}
                        className="liquid-tab flex-none z-10 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer select-none"
                    >
                        <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Invitaciones y Organizaciones</span>
                        {activeInvitesCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-900 tabular-nums">
                                {activeInvitesCount}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            <div>
                <div
                    ref={(n) => {
                        panelRefs.current.users = n;
                    }}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-users`}
                    hidden={active !== "users"}
                >
                    <div className="w-full">{usersContent}</div>
                </div>
                <div
                    ref={(n) => {
                        panelRefs.current.requests = n;
                    }}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-requests`}
                    hidden={active !== "requests"}
                >
                    <div className="w-full">{requestsContent}</div>
                </div>
                <div
                    ref={(n) => {
                        panelRefs.current.invitations = n;
                    }}
                    role="tabpanel"
                    aria-labelledby={`${baseId}-tab-invitations`}
                    hidden={active !== "invitations"}
                >
                    <div className="w-full">{invitationsContent}</div>
                </div>
            </div>
        </div>
    );
}

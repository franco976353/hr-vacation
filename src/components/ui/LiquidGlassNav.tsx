"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, History, LayoutDashboard, Shield } from "lucide-react";

interface LiquidGlassNavProps {
    showAdmin?: boolean;
    isSuperAdmin?: boolean;
}

interface DropletRect {
    left: number;
    top: number;
    width: number;
    height: number;
    visible: boolean;
    ready: boolean;
}

export default function LiquidGlassNav({
    showAdmin = false,
    isSuperAdmin = false,
}: LiquidGlassNavProps) {
    const pathname = usePathname();
    const trackRef = useRef<HTMLUListElement>(null);
    const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
    const dropletRef = useRef<HTMLSpanElement>(null);

    const [hoveredHref, setHoveredHref] = useState<string | null>(null);
    const [droplet, setDroplet] = useState<DropletRect>({
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        visible: false,
        ready: false,
    });

    const navItems = [
        { href: "/dashboard", label: "Resumen", icon: LayoutDashboard },
        { href: "/dashboard/request", label: "Nueva solicitud", icon: CalendarPlus },
        { href: "/dashboard/history", label: "Historial", icon: History },
        ...(showAdmin
            ? [
                  {
                      href: "/admin",
                      label: isSuperAdmin ? "Super Admin" : "Administración",
                      icon: Shield,
                  },
              ]
            : []),
    ];

    const activeHref =
        navItems.find((item) =>
            item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === item.href || pathname.startsWith(`${item.href}/`)
        )?.href ?? null;

    const targetHref = hoveredHref ?? activeHref;

    const measureDroplet = useCallback((href: string | null) => {
        const track = trackRef.current;
        if (!track || !href) {
            setDroplet((prev) => ({ ...prev, visible: false }));
            return;
        }
        const el = itemRefs.current[href];
        if (!el) {
            setDroplet((prev) => ({ ...prev, visible: false }));
            return;
        }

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
        measureDroplet(targetHref);
    }, [targetHref, showAdmin, isSuperAdmin, pathname, measureDroplet]);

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
            measureDroplet(targetHref);
        });
        ro.observe(track);
        Object.values(itemRefs.current).forEach((el) => {
            if (el) ro.observe(el);
        });

        return () => ro.disconnect();
    }, [targetHref, showAdmin, isSuperAdmin, measureDroplet]);

    function updateCaustic(clientX: number, clientY: number, href: string | null) {
        const dropEl = dropletRef.current;
        const targetEl = href ? itemRefs.current[href] : null;
        if (!dropEl || !targetEl) return;

        const rect = targetEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
            const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
            dropEl.style.setProperty("--lx", `${x.toFixed(1)}%`);
            dropEl.style.setProperty("--ly", `${y.toFixed(1)}%`);
        }
    }

    return (
        <nav aria-label="Principal" className="hidden md:block">
            <ul
                ref={trackRef}
                onPointerMove={(e) => updateCaustic(e.clientX, e.clientY, hoveredHref ?? activeHref)}
                onPointerLeave={() => setHoveredHref(null)}
                className="liquid-glass-track flex items-center gap-1 p-1.5 rounded-2xl"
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

                {navItems.map((item) => {
                    const isCurrent = activeHref === item.href;
                    const isHovered = hoveredHref === item.href;
                    const Icon = item.icon;
                    const isAdminItem = item.href === "/admin";

                    return (
                        <li key={item.href} className="z-10 flex">
                            <Link
                                ref={(node) => {
                                    itemRefs.current[item.href] = node;
                                }}
                                href={item.href}
                                aria-current={isCurrent ? "page" : undefined}
                                onPointerEnter={(e) => {
                                    setHoveredHref(item.href);
                                    updateCaustic(e.clientX, e.clientY, item.href);
                                }}
                                onFocus={() => setHoveredHref(item.href)}
                                onBlur={() => setHoveredHref(null)}
                                className={`relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-sm font-medium transition-colors duration-200 select-none whitespace-nowrap ${
                                    isCurrent
                                        ? "text-blue-900"
                                        : isHovered
                                          ? "text-slate-950"
                                          : isAdminItem
                                            ? "text-blue-700"
                                            : "text-slate-600"
                                }`}
                            >
                                <Icon
                                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                                        isHovered || isCurrent ? "text-blue-700" : ""
                                    } ${isHovered ? "scale-110" : ""}`}
                                    aria-hidden="true"
                                />
                                <span>{item.label}</span>
                                {isCurrent && (
                                    <span
                                        aria-hidden="true"
                                        className="w-1.5 h-1.5 rounded-full bg-gradient-to-tr from-blue-700 to-cyan-500 shadow-[0_0_6px_rgba(6,182,212,0.75)] shrink-0"
                                    />
                                )}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}

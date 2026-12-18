"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Copy, AlertTriangle } from "lucide-react";

let lastAnnouncedMessage = "";

interface CopyLinkBoxProps {
    url: string;
    warning?: string;
    label?: string;
}

export default function CopyLinkBox({
    url,
    warning,
    label = "Enlace único de activación (válido por 48 h)",
}: CopyLinkBoxProps) {
    const targetId = useId();
    const buttonRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const tipRef = useRef<HTMLSpanElement>(null);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

    const report = useCallback((ok: boolean) => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
        }
        setCopyState(ok ? "copied" : "failed");

        const tip = tipRef.current;
        if (tip) {
            let message = ok ? "Copiado" : "Error al copiar";
            if (message === lastAnnouncedMessage) {
                message += "\u00A0";
            }
            lastAnnouncedMessage = message;
            tip.textContent = "";
            requestAnimationFrame(() => {
                if (tipRef.current) {
                    tipRef.current.textContent = message;
                }
            });
        }

        timerRef.current = setTimeout(() => {
            setCopyState("idle");
            if (tipRef.current) {
                tipRef.current.textContent = "";
            }
        }, 2200);
    }, []);

    const performCopy = useCallback(async () => {
        const text = inputRef.current?.value || url;
        if (!text) return;

        try {
            await navigator.clipboard.writeText(text);
            report(true);
        } catch {
            report(false);
        }
    }, [url, report]);

    useEffect(() => {
        if (typeof window === "undefined") return;

        // Invoker Commands (Baseline Dec 2025) con fallback único a click cuando CommandEvent no existe
        if ("CommandEvent" in window) {
            const onCommand = (event: Event) => {
                const cmdEvent = event as Event & { command?: string; source?: Element };
                if (
                    cmdEvent.command === "--copy" &&
                    event.target === inputRef.current &&
                    cmdEvent.source === buttonRef.current
                ) {
                    void performCopy();
                }
            };
            document.addEventListener("command", onCommand, true);
            return () => document.removeEventListener("command", onCommand, true);
        }

        const btn = buttonRef.current;
        if (!btn) return;
        const onClick = (event: MouseEvent) => {
            if (event.defaultPrevented) return;
            void performCopy();
        };
        btn.addEventListener("click", onClick);
        return () => btn.removeEventListener("click", onClick);
    }, [performCopy]);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    return (
        <div className="mt-2.5 pt-2.5 border-t border-emerald-200/80 space-y-2">
            {warning && (
                <div className="flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-50/90 border border-amber-200/90 rounded-lg px-2.5 py-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{warning}</span>
                </div>
            )}

            <p className="text-[11px] font-semibold text-slate-700">{label}:</p>

            <div className="flex items-center gap-2">
                <input
                    ref={inputRef}
                    id={targetId}
                    type="text"
                    readOnly
                    value={url}
                    aria-label={label}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-0 bg-white/90 text-slate-800 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono select-all focus:outline-none focus:border-blue-600"
                />

                <span className="relative inline-flex items-center shrink-0">
                    <button
                        ref={buttonRef}
                        type="button"
                        {...({ command: "--copy", commandfor: targetId } as Record<string, string>)}
                        data-copied={copyState === "copied" ? "" : undefined}
                        data-failed={copyState === "failed" ? "" : undefined}
                        className="liquid-glass-btn min-w-6 min-h-6 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 hover:text-slate-950 cursor-pointer"
                    >
                        {copyState === "copied" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                            <Copy className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                        )}
                        <span>{copyState === "copied" ? "Copiado" : "Copiar enlace"}</span>
                    </button>

                    <span
                        ref={tipRef}
                        role="status"
                        className={`pointer-events-none absolute -top-7 right-0 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shadow-xs transition-opacity duration-150 ${
                            copyState === "copied"
                                ? "opacity-100 bg-slate-900 text-white"
                                : copyState === "failed"
                                  ? "opacity-100 bg-rose-700 text-white"
                                  : "opacity-0 bg-slate-900 text-white"
                        }`}
                    />
                </span>
            </div>
        </div>
    );
}

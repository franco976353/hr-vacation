"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
    open: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
}

let cachedDisplayTransitionSupport: boolean | undefined;

function canTransitionDisplay(): boolean {
    if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
    if (
        typeof window === "undefined" ||
        !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
        !document.body
    ) {
        return false;
    }
    const probe = document.createElement("div");
    probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
    document.body.appendChild(probe);
    void getComputedStyle(probe).display;
    probe.style.display = "none";
    cachedDisplayTransitionSupport = getComputedStyle(probe).display === "block";
    probe.remove();
    return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit(): boolean {
    return (
        typeof window !== "undefined" &&
        Boolean(window.CSS?.supports?.("overlay", "auto")) &&
        canTransitionDisplay()
    );
}

/**
 * Modal Glassmorphism accesible basado en <dialog> nativo con showModal(),
 * animación top-layer (@starting-style + fallback data-closing para Firefox/Safari)
 * y light-dismiss (closedby="any" + fallback geométrico).
 */
export default function ModalDialog({
    open,
    onClose,
    title,
    subtitle,
    children,
}: ModalDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    const closeSmoothly = useCallback(async () => {
        const dialog = dialogRef.current;
        if (!dialog || !dialog.open) return;

        if (!supportsTopLayerExit()) {
            dialog.setAttribute("data-closing", "");
            const animations = dialog.getAnimations({ subtree: true });
            if (animations.length > 0) {
                await Promise.race([
                    Promise.allSettled(animations.map((a) => a.finished)),
                    new Promise((r) => setTimeout(r, 400)),
                ]);
            }
            if (!dialog.hasAttribute("data-closing")) return;
            dialog.removeAttribute("data-closing");
        }

        dialog.close();
    }, []);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;

        if (open) {
            dialog.removeAttribute("data-closing");
            if (!dialog.open) {
                dialog.showModal();
            }
        } else if (dialog.open) {
            void closeSmoothly();
        }
    }, [open, closeSmoothly]);

    // Interceptar cancel (Esc) para aplicar la misma transición de salida suave
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const handleCancel = (e: Event) => {
            e.preventDefault();
            void closeSmoothly();
        };

        dialog.addEventListener("cancel", handleCancel);
        return () => dialog.removeEventListener("cancel", handleCancel);
    }, [closeSmoothly]);

    // Fallback de light-dismiss para navegadores sin HTMLDialogElement.prototype.closedBy
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog || typeof HTMLDialogElement === "undefined") return;
        if ("closedBy" in HTMLDialogElement.prototype) return;

        let pressedOutside = false;
        const isOutside = (e: PointerEvent) => {
            const rect = dialog.getBoundingClientRect();
            return (
                e.clientX < rect.left ||
                e.clientX > rect.right ||
                e.clientY < rect.top ||
                e.clientY > rect.bottom
            );
        };

        const handlePointerDown = (e: PointerEvent) => {
            pressedOutside = isOutside(e);
        };
        const handlePointerUp = (e: PointerEvent) => {
            if (pressedOutside && isOutside(e)) {
                void closeSmoothly();
            }
            pressedOutside = false;
        };

        dialog.addEventListener("pointerdown", handlePointerDown);
        dialog.addEventListener("pointerup", handlePointerUp);
        return () => {
            dialog.removeEventListener("pointerdown", handlePointerDown);
            dialog.removeEventListener("pointerup", handlePointerUp);
        };
    }, [closeSmoothly]);

    return (
        <dialog
            ref={dialogRef}
            className="corp-dialog"
            aria-labelledby={titleId}
            onClose={() => {
                if (dialogRef.current) {
                    dialogRef.current.returnValue = "";
                }
                onClose();
            }}
            {...({ closedby: "any" } as Record<string, string>)}
        >
            <div className="p-6 sm:p-7">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200/80">
                    <div>
                        <h1 id={titleId} className="text-lg font-semibold tracking-tight text-slate-900">
                            {title}
                        </h1>
                        {subtitle && (
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => void closeSmoothly()}
                        aria-label="Cerrar ventana"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <div className="mt-5">{children}</div>
            </div>
        </dialog>
    );
}

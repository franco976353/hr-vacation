"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
    open: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    children: React.ReactNode;
}

/**
 * Modal accesible basado en <dialog> nativo con showModal(), closedby="any"
 * y fallback geométrico pointerdown/pointerup para navegadores sin closedBy.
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

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;

        if (open) {
            if (!dialog.open) {
                dialog.showModal();
            }
        } else if (dialog.open) {
            dialog.close();
        }
    }, [open]);

    // Fallback de light-dismiss para navegadores sin HTMLDialogElement.prototype.closedBy (ej. Safari)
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
                dialog.close();
            }
            pressedOutside = false;
        };

        dialog.addEventListener("pointerdown", handlePointerDown);
        dialog.addEventListener("pointerup", handlePointerUp);
        return () => {
            dialog.removeEventListener("pointerdown", handlePointerDown);
            dialog.removeEventListener("pointerup", handlePointerUp);
        };
    }, []);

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
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                    <div>
                        <h1 id={titleId} className="text-lg font-semibold tracking-tight text-slate-900">
                            {title}
                        </h1>
                        {subtitle && (
                            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        aria-label="Cerrar ventana"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <div className="mt-5">{children}</div>
            </div>
        </dialog>
    );
}

"use client";

import Link from "next/link";
import { ArrowLeft, CalendarPlus, Printer } from "lucide-react";

export default function PrintVoucherActions({
    requestId,
    backHref,
}: {
    requestId: string;
    backHref: string;
}) {
    return (
        <div className="no-print max-w-3xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-3">
            <Link
                href={backHref}
                className="liquid-glass-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:text-slate-950"
            >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Volver
            </Link>

            <div className="flex flex-wrap items-center gap-2.5">
                <a
                    href={`/api/requests/${requestId}/ics`}
                    className="liquid-glass-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-blue-800 hover:text-blue-950"
                >
                    <CalendarPlus className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                    Agendar en Google Calendar / Outlook (.ics)
                </a>

                <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-700 to-cyan-700 hover:from-blue-800 hover:to-cyan-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    Imprimir / Guardar PDF
                </button>
            </div>
        </div>
    );
}

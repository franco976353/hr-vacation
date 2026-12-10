import { NextResponse } from "next/server";
import { getCurrentUser, isAdminRole } from "@/lib/auth-guards";
import { buildEmployeeImportTemplateBuffer } from "@/lib/excel-template";

export const runtime = "nodejs";

/**
 * Descarga autenticada de la plantilla Excel (.xlsx) de ejemplo para alta masiva de personal.
 * Exclusivo para ADMIN y SUPER_ADMIN.
 */
export async function GET() {
    const caller = await getCurrentUser();
    if (!caller) {
        return NextResponse.json(
            { error: "No autenticado." },
            { status: 401, headers: { "Cache-Control": "no-store" } }
        );
    }

    if (!isAdminRole(caller.role)) {
        return NextResponse.json(
            { error: "No tienes permisos para descargar esta plantilla." },
            { status: 403, headers: { "Cache-Control": "no-store" } }
        );
    }

    const buffer = buildEmployeeImportTemplateBuffer();

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": 'attachment; filename="plantilla_alta_personal.xlsx"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    });
}

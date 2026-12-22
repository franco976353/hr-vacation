import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, isAdminRole, isSuperAdminRole, isValidUuid } from "@/lib/auth-guards";
import { recordAuditLog } from "@/lib/audit";

const EXT_BY_MIME: Record<string, string> = {
    "application/pdf": "pdf",
    "image/png": "png",
    "image/jpeg": "jpg",
};

export async function GET(
    _req: Request,
    context: { params: Promise<{ id: string }> }
) {
    const caller = await getCurrentUser();
    if (!caller) {
        return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
    }

    const attachment = await prisma.requestAttachment.findUnique({
        where: { id },
        select: {
            id: true,
            storageUuid: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            content: true,
            request: {
                select: {
                    id: true,
                    userId: true,
                    user: {
                        select: {
                            organizationId: true,
                        },
                    },
                },
            },
        },
    });

    if (!attachment) {
        return NextResponse.json({ error: "Comprobante no encontrado." }, { status: 404 });
    }

    // Protección estricta Anti-IDOR + RBAC multi-tenant:
    // Solo puede descargarlo el propio empleado titular de la solicitud, un ADMIN de su misma organización o un SUPER_ADMIN.
    const isOwner = attachment.request.userId === caller.id;
    const isAuthorizedAdmin =
        isAdminRole(caller.role) &&
        (isSuperAdminRole(caller.role) ||
            attachment.request.user.organizationId === caller.organizationId);

    if (!isOwner && !isAuthorizedAdmin) {
        await recordAuditLog({
            action: "ATTACHMENT_ACCESS_DENIED",
            actorId: caller.id,
            actorEmail: caller.email,
            actorRole: caller.role,
            organizationId: caller.organizationId,
            targetType: "RequestAttachment",
            targetId: attachment.id,
            summary: "Intento bloqueado de descarga de comprobante fuera de alcance (Anti-IDOR).",
        });
        return NextResponse.json({ error: "Acceso denegado." }, { status: 403 });
    }

    const safeMime = EXT_BY_MIME[attachment.mimeType]
        ? attachment.mimeType
        : "application/octet-stream";
    const ext = EXT_BY_MIME[attachment.mimeType] || "bin";
    const downloadName = `comprobante-${attachment.storageUuid}.${ext}`;

    return new NextResponse(Buffer.from(attachment.content), {
        status: 200,
        headers: {
            "Content-Type": safeMime,
            // Forzar descarga como adjunto con nombre UUID aleatorio (impide ejecución XSS inline)
            "Content-Disposition": `attachment; filename="${downloadName}"`,
            "Content-Length": String(attachment.sizeBytes),
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, no-store, max-age=0",
        },
    });
}

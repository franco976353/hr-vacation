import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface AuditLogInput {
    action: string;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
    organizationId?: string | null;
    targetType?: string | null;
    targetId?: string | null;
    summary: string;
    metadata?: Prisma.InputJsonObject;
    ipAddress?: string | null;
}

/**
 * Registra de forma segura y persistente en PostgreSQL un evento crítico de seguridad u operación.
 * Nunca recibe ni almacena contraseñas, tokens crudos ni secretos.
 */
export async function recordAuditLog(entry: AuditLogInput): Promise<void> {
    try {
        await prisma.auditLog.create({
            data: {
                action: entry.action.slice(0, 64),
                actorId: entry.actorId ?? null,
                actorEmail: entry.actorEmail ? entry.actorEmail.slice(0, 254) : null,
                actorRole: entry.actorRole ? entry.actorRole.slice(0, 32) : null,
                organizationId: entry.organizationId ?? null,
                targetType: entry.targetType ? entry.targetType.slice(0, 48) : null,
                targetId: entry.targetId ? entry.targetId.slice(0, 120) : null,
                summary: entry.summary.slice(0, 500),
                metadata: entry.metadata ?? undefined,
                ipAddress: entry.ipAddress ? entry.ipAddress.slice(0, 64) : null,
            },
        });
    } catch (error) {
        console.error(
            "[SECURITY] No se pudo persistir AuditLog:",
            error instanceof Error ? error.name : "UnknownAuditError"
        );
    }
}

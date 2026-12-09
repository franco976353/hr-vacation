import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export type UserRole = "SUPER_ADMIN" | "ADMIN" | "EMPLOYEE";

export interface AuthenticatedUser {
    id: string;
    email: string;
    name: string | null;
    surname: string | null;
    role: UserRole;
    isActive: boolean;
    tokenVersion: number;
    organizationId: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
    return typeof value === "string" && UUID_REGEX.test(value);
}

export function isAdminRole(role: string | undefined | null): boolean {
    return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function isSuperAdminRole(role: string | undefined | null): boolean {
    return role === "SUPER_ADMIN";
}

/**
 * Obtiene el usuario autenticado directamente desde la BD (fuente de verdad),
 * valida que esté activo y que el tokenVersion coincida (revocación inmediata de sesiones).
 * Nunca expone password ni resetToken.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
    const session = await auth();
    const rawEmail = session?.user?.email;
    if (!rawEmail) return null;

    const email = rawEmail.trim().toLowerCase();
    const sessionTokenVersion = (session.user as { tokenVersion?: number }).tokenVersion;

    const user = await prisma.user.findUnique({
        where: { email },
        select: {
            id: true,
            email: true,
            name: true,
            surname: true,
            role: true,
            isActive: true,
            tokenVersion: true,
            organizationId: true,
        },
    });

    if (!user || !user.isActive) {
        return null;
    }

    // Revocación inmediata: si el usuario cambió contraseña, rol o fue desactivado, el JWT viejo queda inválido
    if (typeof sessionTokenVersion === "number" && user.tokenVersion !== sessionTokenVersion) {
        return null;
    }

    return user as AuthenticatedUser;
}

/**
 * Exige una sesión autenticada válida y activa respaldada en BD.
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
    const user = await getCurrentUser();
    if (!user) {
        throw new Error("No autenticado.");
    }
    return user;
}

/**
 * Exige rol ADMIN o SUPER_ADMIN verificado directamente en BD.
 */
export async function requireAdmin(): Promise<AuthenticatedUser> {
    const user = await requireAuth();
    if (!isAdminRole(user.role)) {
        console.warn("[SECURITY] Acceso administrativo denegado", {
            userId: user.id,
            organizationId: user.organizationId,
            timestamp: new Date().toISOString(),
        });
        throw new Error("No tienes permisos para realizar esta acción.");
    }
    return user;
}

/**
 * Exige estrictamente rol SUPER_ADMIN verificado en BD (único autorizado para invitar/gestionar ADMINs y organizaciones).
 */
export async function requireSuperAdmin(): Promise<AuthenticatedUser> {
    const user = await requireAuth();
    if (!isSuperAdminRole(user.role)) {
        console.warn("[SECURITY] Acceso SUPER_ADMIN denegado", {
            userId: user.id,
            role: user.role,
            organizationId: user.organizationId,
            timestamp: new Date().toISOString(),
        });
        throw new Error("Solo un Super Administrador puede realizar esta acción.");
    }
    return user;
}

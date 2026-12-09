import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

interface MemoryBucket {
    count: number;
    resetAt: number;
}

// Fallback en memoria si la tabla RateLimitEntry aún no fue migrada en el entorno local
const memoryStore = new Map<string, MemoryBucket>();

export async function getClientIp(): Promise<string> {
    try {
        const hdrs = await headers();
        const cfIp = hdrs.get("cf-connecting-ip")?.trim();
        if (cfIp) return cfIp.slice(0, 64);

        const realIp = hdrs.get("x-real-ip")?.trim();
        if (realIp) return realIp.slice(0, 64);

        const forwarded = hdrs.get("x-forwarded-for");
        if (forwarded) {
            const first = forwarded.split(",")[0]?.trim();
            if (first) return first.slice(0, 64);
        }
    } catch {
        // Fuera de contexto de request HTTP
    }
    return "unknown";
}

export interface RateLimitResult {
    allowed: boolean;
    retryAfterSec: number;
}

function checkMemoryRateLimit(key: string, maxRequests: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const existing = memoryStore.get(key);

    if (!existing || existing.resetAt <= now) {
        memoryStore.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= maxRequests) {
        return {
            allowed: false,
            retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
    }

    existing.count += 1;
    memoryStore.set(key, existing);
    return { allowed: true, retryAfterSec: 0 };
}

/**
 * Rate limiter persistente respaldado por PostgreSQL (con fallback defensivo en memoria).
 */
export async function checkRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number
): Promise<RateLimitResult> {
    const now = new Date();
    const nextReset = new Date(now.getTime() + windowMs);

    try {
        return await prisma.$transaction(async (tx) => {
            const entry = await tx.rateLimitEntry.findUnique({
                where: { key },
                select: { count: true, resetAt: true },
            });

            if (!entry || entry.resetAt <= now) {
                await tx.rateLimitEntry.upsert({
                    where: { key },
                    create: { key, count: 1, resetAt: nextReset },
                    update: { count: 1, resetAt: nextReset },
                });
                return { allowed: true, retryAfterSec: 0 };
            }

            if (entry.count >= maxRequests) {
                const retryAfterSec = Math.max(
                    1,
                    Math.ceil((entry.resetAt.getTime() - now.getTime()) / 1000)
                );
                return { allowed: false, retryAfterSec };
            }

            await tx.rateLimitEntry.update({
                where: { key },
                data: { count: { increment: 1 } },
            });

            return { allowed: true, retryAfterSec: 0 };
        });
    } catch {
        // Fallback en memoria para no quedar sin protección si la tabla aún no fue aplicada
        return checkMemoryRateLimit(key, maxRequests, windowMs);
    }
}

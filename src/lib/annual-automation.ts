import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { createNotificationsForUsers } from "@/lib/notifications";
import {
    calculateAnnualLctBalances,
    computeAlgorithmicArgentinaHolidays,
    type ComputedHolidayItem,
} from "@/lib/holidays";

const argentinaDatosSchema = z.array(
    z.object({
        fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        nombre: z.string().trim().min(1).max(160),
        tipo: z.string().trim().max(40).optional(),
    })
);

const nagerHolidaySchema = z.array(
    z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        localName: z.string().trim().min(1).max(160),
        types: z.array(z.string()).optional(),
    })
);

let lastProcessCheckKey = "";

export function getArgentinaCurrentYear(): number {
    const yearStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
        year: "numeric",
    }).format(new Date());
    const parsed = Number(yearStr);
    return Number.isInteger(parsed) && parsed >= 2024 ? parsed : new Date().getUTCFullYear();
}

function normalizeKind(raw?: string): ComputedHolidayItem["kind"] {
    const lower = (raw ?? "").toLowerCase();
    if (lower.includes("puente")) return "puente";
    if (lower.includes("trasladable")) return "trasladable";
    if (lower.includes("nolaborable") || lower.includes("no_laborable") || lower.includes("optional")) {
        return "no_laborable";
    }
    return "inamovible";
}

async function fetchOfficialArgentinaHolidays(
    year: number
): Promise<{ items: ComputedHolidayItem[]; source: "argentinadatos" | "nager" | "algoritmico" }> {
    // 1. Fuente primaria oficial ArgentinaDatos (incluye inamovibles, trasladables y puentes turísticos)
    try {
        const res = await fetch(`https://api.argentinadatos.com/v1/feriados/${year}`, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(4500),
            cache: "no-store",
        });

        if (res.ok) {
            const json = await res.json();
            const parsed = argentinaDatosSchema.safeParse(json);
            if (parsed.success && parsed.data.length >= 10) {
                const map = new Map<string, ComputedHolidayItem>();
                for (const item of parsed.data) {
                    if (item.fecha.startsWith(`${year}-`) && !map.has(item.fecha)) {
                        map.set(item.fecha, {
                            dateKey: item.fecha,
                            year,
                            description: item.nombre,
                            kind: normalizeKind(item.tipo),
                        });
                    }
                }
                if (map.size >= 10) {
                    return {
                        items: Array.from(map.values()).sort((a, b) =>
                            a.dateKey.localeCompare(b.dateKey)
                        ),
                        source: "argentinadatos",
                    };
                }
            }
        }
    } catch {
        // Continúa al proveedor secundario
    }

    // 2. Fuente secundaria internacional Nager.Date (código de país AR)
    try {
        const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/AR`, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(4500),
            cache: "no-store",
        });

        if (res.ok) {
            const json = await res.json();
            const parsed = nagerHolidaySchema.safeParse(json);
            if (parsed.success && parsed.data.length >= 10) {
                const map = new Map<string, ComputedHolidayItem>();
                for (const item of parsed.data) {
                    if (item.date.startsWith(`${year}-`) && !map.has(item.date)) {
                        map.set(item.date, {
                            dateKey: item.date,
                            year,
                            description: item.localName,
                            kind: normalizeKind(item.types?.join(",")),
                        });
                    }
                }
                if (map.size >= 10) {
                    return {
                        items: Array.from(map.values()).sort((a, b) =>
                            a.dateKey.localeCompare(b.dateKey)
                        ),
                        source: "nager",
                    };
                }
            }
        }
    } catch {
        // Continúa al motor algorítmico determinístico
    }

    // 3. Fallback determinístico local (Computus de Pascua/Carnaval + Ley 27.399 Argentina)
    return {
        items: computeAlgorithmicArgentinaHolidays(year),
        source: "algoritmico",
    };
}

export async function syncArgentinaHolidaysForYear(
    year: number,
    options?: {
        force?: boolean;
        actorId?: string | null;
        actorEmail?: string | null;
        actorRole?: string | null;
    }
): Promise<{ year: number; source: string; count: number; syncedNow: boolean }> {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) {
        throw new Error("Año fuera de rango permitido (2020-2100).");
    }

    if (!options?.force) {
        const existing = await prisma.holidayYearSync.findUnique({
            where: { year },
        });
        // Si ya se sincronizó desde una API oficial (o desde algoritmo en las últimas 24h), reutilizar caché en BD
        if (existing) {
            const ageMs = Date.now() - existing.syncedAt.getTime();
            if (existing.source !== "algoritmico" || ageMs < 24 * 60 * 60 * 1000) {
                return {
                    year,
                    source: existing.source,
                    count: existing.count,
                    syncedNow: false,
                };
            }
        }
    }

    const { items, source } = await fetchOfficialArgentinaHolidays(year);

    await prisma.$transaction(async (tx) => {
        // Preservar feriados cargados manualmente (source="manual") y feriados propios de organizaciones
        const manualNational = await tx.holiday.findMany({
            where: {
                year,
                organizationId: null,
                source: "manual",
            },
            select: { dateKey: true },
        });
        const manualKeys = new Set(manualNational.map((m) => m.dateKey));

        await tx.holiday.deleteMany({
            where: {
                year,
                organizationId: null,
                source: { not: "manual" },
            },
        });

        const toInsert = items
            .filter((item) => !manualKeys.has(item.dateKey))
            .map((item) => ({
                dateKey: item.dateKey,
                year: item.year,
                date: new Date(`${item.dateKey}T12:00:00.000Z`),
                description: item.description,
                kind: item.kind,
                source,
                organizationId: null,
            }));

        if (toInsert.length > 0) {
            await tx.holiday.createMany({ data: toInsert });
        }

        await tx.holidayYearSync.upsert({
            where: { year },
            create: { year, source, count: items.length, syncedAt: new Date() },
            update: { source, count: items.length, syncedAt: new Date() },
        });
    });

    await recordAuditLog({
        action: "HOLIDAYS_SYNCED",
        actorId: options?.actorId ?? null,
        actorEmail: options?.actorEmail ?? "sistema-automatico",
        actorRole: options?.actorRole ?? "SYSTEM",
        targetType: "HolidayYear",
        targetId: String(year),
        summary: `Feriados oficiales de Argentina ${year} sincronizados (${items.length} fechas vía ${source}).`,
        metadata: { year, source, count: items.length, forced: Boolean(options?.force) },
    });

    return { year, source, count: items.length, syncedNow: true };
}

export interface HolidayRecordDTO {
    id: string;
    dateKey: string;
    year: number;
    description: string;
    kind: string;
    source: string;
    organizationId: string | null;
    organizationName: string | null;
}

export async function getEffectiveHolidays(options: {
    organizationId?: string | null;
    years: number[];
    includeAllOrgs?: boolean;
}): Promise<{ holidays: HolidayRecordDTO[]; dateKeys: string[] }> {
    const uniqueYears = Array.from(
        new Set(options.years.filter((y) => Number.isInteger(y) && y >= 2020 && y <= 2100))
    );

    await Promise.all(uniqueYears.map((y) => syncArgentinaHolidaysForYear(y)));

    const whereClause = options.includeAllOrgs
        ? { year: { in: uniqueYears } }
        : options.organizationId
          ? {
                year: { in: uniqueYears },
                OR: [{ organizationId: null }, { organizationId: options.organizationId }],
            }
          : { year: { in: uniqueYears }, organizationId: null };

    const rows = await prisma.holiday.findMany({
        where: whereClause,
        select: {
            id: true,
            dateKey: true,
            year: true,
            date: true,
            description: true,
            kind: true,
            source: true,
            organizationId: true,
            organization: { select: { name: true } },
        },
        orderBy: { date: "asc" },
    });

    const holidays: HolidayRecordDTO[] = rows.map((r) => {
        const key =
            r.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(r.dateKey)
                ? r.dateKey
                : r.date.toISOString().slice(0, 10);
        return {
            id: r.id,
            dateKey: key,
            year: r.year || Number(key.slice(0, 4)),
            description: r.description,
            kind: r.kind,
            source: r.source,
            organizationId: r.organizationId,
            organizationName: r.organization?.name ?? null,
        };
    });

    const dateKeys = Array.from(new Set(holidays.map((h) => h.dateKey)));
    return { holidays, dateKeys };
}

export async function runAnnualBalanceRenewal(options: {
    targetYear: number;
    organizationId?: string;
    forceRecalculate?: boolean;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
}): Promise<{ updatedCount: number; targetYear: number }> {
    const { targetYear, organizationId, forceRecalculate = false } = options;

    if (!Number.isInteger(targetYear) || targetYear < 2024 || targetYear > 2100) {
        throw new Error("Año de renovación inválido.");
    }

    const candidates = await prisma.user.findMany({
        where: {
            isActive: true,
            ...(organizationId
                ? { organizationId }
                : { organization: { autoRenewBalances: true } }),
            ...(forceRecalculate
                ? {}
                : {
                      OR: [
                          { lastBalanceRenewalYear: null },
                          { lastBalanceRenewalYear: { lt: targetYear } },
                      ],
                  }),
        },
        select: {
            id: true,
            join_date: true,
            organizationId: true,
        },
    });

    if (candidates.length === 0) {
        return { updatedCount: 0, targetYear };
    }

    let updatedCount = 0;

    const renewedUserIds: string[] = [];

    await prisma.$transaction(async (tx) => {
        for (const u of candidates) {
            const entitlement = calculateAnnualLctBalances(u.join_date, targetYear);
            const res = await tx.user.updateMany({
                where: {
                    id: u.id,
                    isActive: true,
                    ...(forceRecalculate
                        ? {}
                        : {
                              OR: [
                                  { lastBalanceRenewalYear: null },
                                  { lastBalanceRenewalYear: { lt: targetYear } },
                              ],
                          }),
                },
                data: {
                    saldo_dias_corridos: entitlement.corridos,
                    saldo_dias_habiles: entitlement.habiles,
                    lastBalanceRenewalYear: targetYear,
                },
            });
            if (res.count > 0) {
                updatedCount += res.count;
                renewedUserIds.push(u.id);
            }
        }
    });

    if (updatedCount > 0) {
        await createNotificationsForUsers({
            userIds: renewedUserIds,
            title: `Saldos anuales ${targetYear} acreditados`,
            body: `Ya tienes disponibles tus días de vacaciones y licencias correspondientes al período ${targetYear}.`,
            href: "/dashboard",
            tone: "success",
        });
        await recordAuditLog({
            action: "ANNUAL_BALANCE_RENEWAL",
            actorId: options.actorId ?? null,
            actorEmail: options.actorEmail ?? "sistema-automatico",
            actorRole: options.actorRole ?? "SYSTEM",
            organizationId: organizationId ?? null,
            targetType: "AnnualRenewal",
            targetId: String(targetYear),
            summary: `Renovación anual ${targetYear} aplicada a ${updatedCount} colaborador(es) según antigüedad LCT.`,
            metadata: {
                targetYear,
                updatedCount,
                forced: forceRecalculate,
                scopedToOrg: Boolean(organizationId),
            },
        });
    }

    return { updatedCount, targetYear };
}

/**
 * Mantenimiento anual idempotente:
 * 1. Sincroniza automáticamente los feriados oficiales de Argentina para el año en curso y el siguiente.
 * 2. Al cambiar de año calendario en Argentina, acredita automáticamente los saldos anuales LCT
 *    a los empleados de organizaciones con `autoRenewBalances = true` cuyo `lastBalanceRenewalYear < currentYear`.
 */
export async function ensureAutomatedAnnualMaintenance(): Promise<{
    currentYear: number;
    nextYear: number;
    renewedUsers: number;
}> {
    const currentYear = getArgentinaCurrentYear();
    const nextYear = currentYear + 1;
    const cacheKey = `${currentYear}`;

    if (lastProcessCheckKey === cacheKey) {
        return { currentYear, nextYear, renewedUsers: 0 };
    }

    try {
        await Promise.all([
            syncArgentinaHolidaysForYear(currentYear),
            syncArgentinaHolidaysForYear(nextYear),
        ]);
        const renewal = await runAnnualBalanceRenewal({ targetYear: currentYear });
        lastProcessCheckKey = cacheKey;
        return {
            currentYear,
            nextYear,
            renewedUsers: renewal.updatedCount,
        };
    } catch (error) {
        console.warn(
            "[SECURITY] Mantenimiento anual diferido:",
            error instanceof Error ? error.name : "UnknownMaintenanceError"
        );
        return { currentYear, nextYear, renewedUsers: 0 };
    }
}

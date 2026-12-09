"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-guards";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
    calculateVacationDays,
    calculateSpecialDays,
    MAX_REQUEST_SPAN_DAYS,
} from "@/lib/holidays";

const ALLOWED_TYPES = new Set(["vacaciones", "especial"]);

export type VacationRequestResult = {
    error?: string;
};

export async function submitVacationRequest(
    _prevState: VacationRequestResult,
    formData: FormData
): Promise<VacationRequestResult> {
    let authUser;
    try {
        authUser = await requireAuth();
    } catch {
        return { error: "Debes iniciar sesión para enviar una solicitud." };
    }

    const startDateRaw = formData.get("startDate");
    const endDateRaw = formData.get("endDate");
    const typeRaw = formData.get("type");

    if (
        typeof startDateRaw !== "string" ||
        typeof endDateRaw !== "string" ||
        typeof typeRaw !== "string" ||
        !startDateRaw ||
        !endDateRaw ||
        !ALLOWED_TYPES.has(typeRaw)
    ) {
        return { error: "Datos de solicitud inválidos." };
    }

    const startDate = new Date(startDateRaw);
    const endDate = new Date(endDateRaw);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return { error: "Las fechas seleccionadas no son válidas." };
    }

    const normalizedStart = new Date(startDate);
    normalizedStart.setHours(0, 0, 0, 0);
    const normalizedEnd = new Date(endDate);
    normalizedEnd.setHours(0, 0, 0, 0);

    if (normalizedEnd < normalizedStart) {
        return { error: "La fecha de fin no puede ser anterior a la fecha de inicio." };
    }

    const calendarDays = calculateVacationDays(normalizedStart, normalizedEnd);
    if (calendarDays <= 0 || calendarDays > MAX_REQUEST_SPAN_DAYS) {
        return {
            error: `El rango debe ser de entre 1 y ${MAX_REQUEST_SPAN_DAYS} días corridos.`,
        };
    }

    let daysUsedCorridos = 0;
    let daysUsedHabiles = 0;

    if (typeRaw === "vacaciones") {
        daysUsedCorridos = calendarDays;
    } else {
        daysUsedHabiles = calculateSpecialDays(normalizedStart, normalizedEnd);
        if (daysUsedHabiles <= 0) {
            return {
                error: "El período seleccionado no contiene días hábiles computables.",
            };
        }
    }

    try {
        const result = await prisma.$transaction(async (tx) => {
            // Descuento atómico y condicional (evita race conditions / saldos negativos)
            const updated = await tx.user.updateMany({
                where: {
                    id: authUser.id,
                    saldo_dias_corridos: { gte: daysUsedCorridos },
                    saldo_dias_habiles: { gte: daysUsedHabiles },
                },
                data: {
                    saldo_dias_corridos: { decrement: daysUsedCorridos },
                    saldo_dias_habiles: { decrement: daysUsedHabiles },
                },
            });

            if (updated.count !== 1) {
                return { ok: false as const, error: "Saldo insuficiente para esta solicitud." };
            }

            await tx.vacationRequest.create({
                data: {
                    userId: authUser.id,
                    startDate: normalizedStart,
                    endDate: normalizedEnd,
                    requestType: typeRaw,
                    daysUsedCorridos,
                    daysUsedHabiles,
                    status: "PENDING",
                },
            });

            return { ok: true as const };
        });

        if (!result.ok) {
            return { error: result.error };
        }
    } catch (error) {
        console.error(
            "[SECURITY] Error en submitVacationRequest:",
            error instanceof Error ? error.name : "UnknownError"
        );
        return { error: "No se pudo procesar la solicitud. Intenta nuevamente." };
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
    revalidatePath("/admin");
    redirect("/dashboard");
}

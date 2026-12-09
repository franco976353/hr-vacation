"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-guards";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function submitOnboarding(formData: FormData) {
    const authUser = await requireAuth();

    // Verificar estado actual en BD: impedir re-ejecución de onboarding para evitar reinicio de saldos o cambio de organización
    const existingUser = await prisma.user.findUnique({
        where: { id: authUser.id },
        select: {
            id: true,
            join_date: true,
            position: true,
            organizationId: true,
        },
    });

    if (!existingUser) {
        throw new Error("Usuario no encontrado.");
    }

    if (existingUser.join_date && existingUser.position) {
        redirect("/dashboard");
    }

    const rawName = formData.get("name");
    const rawSurname = formData.get("surname");
    const rawPosition = formData.get("position");
    const rawBirthday = formData.get("birthday");
    const rawJoinDate = formData.get("join_date");

    if (
        typeof rawName !== "string" ||
        typeof rawSurname !== "string" ||
        typeof rawPosition !== "string" ||
        typeof rawJoinDate !== "string"
    ) {
        throw new Error("Faltan campos obligatorios.");
    }

    const name = rawName.trim();
    const surname = rawSurname.trim();
    const position = rawPosition.trim();

    if (
        !name ||
        !surname ||
        !position ||
        name.length > 80 ||
        surname.length > 80 ||
        position.length > 100
    ) {
        throw new Error("Datos de perfil inválidos.");
    }

    // Validar fecha de ingreso (formato YYYY-MM o YYYY-MM-DD, no futura ni > 60 años atrás)
    const joinDate = new Date(rawJoinDate.length === 7 ? `${rawJoinDate}-01T00:00:00.000Z` : rawJoinDate);
    if (Number.isNaN(joinDate.getTime())) {
        throw new Error("Fecha de ingreso inválida.");
    }

    const today = new Date();
    const minJoinDate = new Date(today.getFullYear() - 60, today.getMonth(), today.getDate());
    if (joinDate > today || joinDate < minJoinDate) {
        throw new Error("La fecha de ingreso está fuera del rango permitido.");
    }

    let birthday: Date | null = null;
    if (typeof rawBirthday === "string" && rawBirthday.trim() !== "") {
        const parsedBirthday = new Date(rawBirthday);
        const minBirth = new Date(today.getFullYear() - 100, 0, 1);
        const maxBirth = new Date(today.getFullYear() - 16, today.getMonth(), today.getDate());
        if (
            Number.isNaN(parsedBirthday.getTime()) ||
            parsedBirthday < minBirth ||
            parsedBirthday > maxBirth
        ) {
            throw new Error("Fecha de nacimiento inválida.");
        }
        birthday = parsedBirthday;
    }

    // Calcular antigüedad
    let yearsOfService = today.getFullYear() - joinDate.getFullYear();
    const m = today.getMonth() - joinDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < joinDate.getDate())) {
        yearsOfService--;
    }
    yearsOfService = Math.max(0, yearsOfService);

    // Regla de negocio: saldos iniciales según antigüedad
    let saldo_corridos = 14;
    let saldo_habiles = 5;

    if (yearsOfService >= 20) {
        saldo_corridos = 35;
        saldo_habiles = 10;
    } else if (yearsOfService >= 10) {
        saldo_corridos = 28;
        saldo_habiles = 10;
    } else if (yearsOfService >= 5) {
        saldo_corridos = 21;
        saldo_habiles = 5;
    }

    // Actualización segura: preserva organizationId asignado al usuario (evita salto entre organizaciones)
    // y exige join_date: null para proteger contra ejecuciones concurrentes.
    await prisma.user.updateMany({
        where: {
            id: existingUser.id,
            join_date: null,
        },
        data: {
            name,
            surname,
            position,
            birthday,
            join_date: joinDate,
            saldo_dias_corridos: saldo_corridos,
            saldo_dias_habiles: saldo_habiles,
        },
    });

    revalidatePath("/dashboard");
    revalidatePath("/admin");
    redirect("/dashboard");
}

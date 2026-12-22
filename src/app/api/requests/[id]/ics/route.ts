import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, isAdminRole, isSuperAdminRole, isValidUuid } from "@/lib/auth-guards";
import { buildVacationIcsContent } from "@/lib/ics";
import { getAppBaseUrl } from "@/lib/mail";

export async function GET(
    _request: Request,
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

    const reqRecord = await prisma.vacationRequest.findUnique({
        where: { id },
        select: {
            id: true,
            userId: true,
            startDate: true,
            endDate: true,
            requestType: true,
            daysUsedCorridos: true,
            daysUsedHabiles: true,
            status: true,
            approver: {
                select: { name: true, surname: true, email: true },
            },
            user: {
                select: {
                    email: true,
                    name: true,
                    surname: true,
                    organizationId: true,
                    organization: { select: { name: true } },
                },
            },
        },
    });

    if (!reqRecord) {
        return NextResponse.json({ error: "Solicitud no encontrada." }, { status: 404 });
    }

    // Anti-IDOR + RBAC multi-tenant
    const isOwner = reqRecord.userId === caller.id;
    const isAuthorizedAdmin =
        isAdminRole(caller.role) &&
        (isSuperAdminRole(caller.role) ||
            reqRecord.user.organizationId === caller.organizationId);

    if (!isOwner && !isAuthorizedAdmin) {
        return NextResponse.json({ error: "Acceso denegado." }, { status: 403 });
    }

    if (reqRecord.status !== "APPROVED") {
        return NextResponse.json(
            { error: "Solo las solicitudes aprobadas pueden exportarse al calendario." },
            { status: 400 }
        );
    }

    const employeeName =
        `${reqRecord.user.name ?? ""} ${reqRecord.user.surname ?? ""}`.trim() ||
        reqRecord.user.email;
    const approverName = reqRecord.approver
        ? `${reqRecord.approver.name ?? ""} ${reqRecord.approver.surname ?? ""}`.trim() ||
          reqRecord.approver.email
        : null;
    const daysCount =
        reqRecord.requestType === "vacaciones"
            ? reqRecord.daysUsedCorridos
            : reqRecord.daysUsedHabiles;

    let appUrl: string | undefined;
    try {
        appUrl = getAppBaseUrl();
    } catch {
        appUrl = undefined;
    }

    const ics = buildVacationIcsContent({
        requestId: reqRecord.id,
        employeeName,
        employeeEmail: reqRecord.user.email,
        organizationName: reqRecord.user.organization.name,
        requestType: reqRecord.requestType,
        startDate: reqRecord.startDate,
        endDate: reqRecord.endDate,
        daysCount,
        approverName,
        appUrl,
    });

    return new NextResponse(ics, {
        status: 200,
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": `attachment; filename="licencia-${reqRecord.id.slice(0, 8)}.ics"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store, max-age=0",
        },
    });
}

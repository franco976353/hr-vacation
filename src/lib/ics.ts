/**
 * Generador seguro de eventos de calendario iCalendar (.ics, RFC 5545)
 * para Google Calendar, Microsoft Outlook y Apple Calendar.
 * Escapa saltos de línea y caracteres de control contra inyección de propiedades ICS.
 */

export interface VacationIcsParams {
    requestId: string;
    employeeName: string;
    employeeEmail: string;
    organizationName: string;
    requestType: string;
    startDate: Date;
    endDate: Date; // Fecha inclusiva de último día de licencia
    daysCount: number;
    approverName?: string | null;
    appUrl?: string;
}

function escapeIcsText(raw: string): string {
    return raw
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
}

function formatIcsDateOnlyUtc(date: Date): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    return `${y}${m}${d}`;
}

function formatIcsTimestampUtc(date: Date): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    const hh = String(date.getUTCHours()).padStart(2, "0");
    const mm = String(date.getUTCMinutes()).padStart(2, "0");
    const ss = String(date.getUTCSeconds()).padStart(2, "0");
    return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/**
 * En RFC 5545 para eventos de día completo (VALUE=DATE), DTEND es EXCLUSIVO
 * (debe ser el día calendario siguiente a `endDate`).
 */
function addOneUtcDay(date: Date): Date {
    const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 12, 0, 0));
    return copy;
}

export function buildVacationIcsContent(params: VacationIcsParams): string {
    const typeLabel =
        params.requestType === "vacaciones" ? "Vacaciones anuales" : "Licencia especial";
    const unitLabel =
        params.requestType === "vacaciones" ? "días corridos" : "días hábiles";

    const dtStamp = formatIcsTimestampUtc(new Date());
    const dtStart = formatIcsDateOnlyUtc(params.startDate);
    const dtEndExclusive = formatIcsDateOnlyUtc(addOneUtcDay(params.endDate));

    const summary = escapeIcsText(`${typeLabel} — ${params.employeeName} (${params.organizationName})`);
    const descLines = [
        `Licencia aprobada en HR Vacation`,
        `Colaborador: ${params.employeeName} (${params.employeeEmail})`,
        `Organización: ${params.organizationName}`,
        `Tipo: ${typeLabel} (${params.daysCount} ${unitLabel})`,
        params.approverName ? `Aprobada por: ${params.approverName}` : null,
        params.appUrl ? `Constancia: ${params.appUrl}/requests/${params.requestId}/constancia` : null,
    ]
        .filter(Boolean)
        .join("\n");

    const description = escapeIcsText(descLines);
    const uid = `vacation-${params.requestId.replace(/[^a-zA-Z0-9-]/g, "")}@hr-vacation.app`;

    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//HR Vacation//Enterprise SaaS//ES",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${dtStart}`,
        `DTEND;VALUE=DATE:${dtEndExclusive}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        "STATUS:CONFIRMED",
        "TRANSP:OPAQUE",
        "END:VEVENT",
        "END:VCALENDAR",
    ];

    return `${lines.join("\r\n")}\r\n`;
}

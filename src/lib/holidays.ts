import { isWeekend, format, differenceInCalendarDays, addDays } from "date-fns";

export const MAX_REQUEST_SPAN_DAYS = 60;

export interface ComputedHolidayItem {
    dateKey: string; // "YYYY-MM-DD"
    year: number;
    description: string;
    kind: "inamovible" | "trasladable" | "puente" | "no_laborable" | "empresa";
}

function isValidDate(date: Date): boolean {
    return date instanceof Date && !Number.isNaN(date.getTime());
}

function pad2(n: number): string {
    return String(n).padStart(2, "0");
}

export function toUtcDateKey(date: Date): string {
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function toLocalDateKey(date: Date): string {
    return format(date, "yyyy-MM-dd");
}

/**
 * Algoritmo de Computus gregoriano (Meeus/Jones/Butcher) para calcular Domingo de Pascua de cualquier año.
 * Permite calcular automáticamente Carnaval y Viernes Santo año tras año sin depender de listas fijas.
 */
function computeEasterSundayUtc(year: number): Date {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Marzo, 4=Abril
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

/**
 * Regla de traslado Ley 27.399 (Argentina):
 * - Martes o miércoles -> se traslada al lunes anterior.
 * - Jueves o viernes   -> se traslada al lunes siguiente.
 * - Sábado, domingo o lunes -> permanece en su día.
 */
function applyArgentinaMovableRule(year: number, month1Based: number, day: number): string {
    const dt = new Date(Date.UTC(year, month1Based - 1, day, 12, 0, 0));
    const dow = dt.getUTCDay(); // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
    let shifted = dt;
    if (dow === 2) shifted = addDays(dt, -1);
    else if (dow === 3) shifted = addDays(dt, -2);
    else if (dow === 4) shifted = addDays(dt, 4);
    else if (dow === 5) shifted = addDays(dt, 3);
    return toUtcDateKey(shifted);
}

/**
 * Motor determinístico de feriados nacionales de Argentina para cualquier año (fallback offline + base).
 */
export function computeAlgorithmicArgentinaHolidays(year: number): ComputedHolidayItem[] {
    const easter = computeEasterSundayUtc(year);
    const carnavalMonday = toUtcDateKey(addDays(easter, -48));
    const carnavalTuesday = toUtcDateKey(addDays(easter, -47));
    const holyThursday = toUtcDateKey(addDays(easter, -3));
    const goodFriday = toUtcDateKey(addDays(easter, -2));

    const fixed: Array<{ md: string; description: string; kind: ComputedHolidayItem["kind"] }> = [
        { md: "01-01", description: "Año Nuevo", kind: "inamovible" },
        { md: "03-24", description: "Día Nacional de la Memoria por la Verdad y la Justicia", kind: "inamovible" },
        { md: "04-02", description: "Día del Veterano y de los Caídos en la Guerra de Malvinas", kind: "inamovible" },
        { md: "05-01", description: "Día del Trabajador", kind: "inamovible" },
        { md: "05-25", description: "Día de la Revolución de Mayo", kind: "inamovible" },
        { md: "06-20", description: "Paso a la Inmortalidad del Gral. Manuel Belgrano", kind: "inamovible" },
        { md: "07-09", description: "Día de la Independencia", kind: "inamovible" },
        { md: "12-08", description: "Inmaculada Concepción de María", kind: "inamovible" },
        { md: "12-25", description: "Navidad", kind: "inamovible" },
    ];

    const movable: Array<{ m: number; d: number; description: string }> = [
        { m: 6, d: 17, description: "Paso a la Inmortalidad del Gral. Martín Miguel de Güemes" },
        { m: 8, d: 17, description: "Paso a la Inmortalidad del Gral. José de San Martín" },
        { m: 10, d: 12, description: "Día del Respeto a la Diversidad Cultural" },
        { m: 11, d: 20, description: "Día de la Soberanía Nacional" },
    ];

    const items: ComputedHolidayItem[] = [
        { dateKey: carnavalMonday, year, description: "Carnaval", kind: "inamovible" },
        { dateKey: carnavalTuesday, year, description: "Carnaval", kind: "inamovible" },
        { dateKey: holyThursday, year, description: "Jueves Santo (día no laborable)", kind: "no_laborable" },
        { dateKey: goodFriday, year, description: "Viernes Santo", kind: "inamovible" },
        ...fixed.map((f) => ({
            dateKey: `${year}-${f.md}`,
            year,
            description: f.description,
            kind: f.kind,
        })),
        ...movable.map((mv) => ({
            dateKey: applyArgentinaMovableRule(year, mv.m, mv.d),
            year,
            description: mv.description,
            kind: "trasladable" as const,
        })),
    ];

    const byDate = new Map<string, ComputedHolidayItem>();
    for (const item of items) {
        if (!byDate.has(item.dateKey)) {
            byDate.set(item.dateKey, item);
        }
    }
    return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

const algorithmicYearCache = new Map<number, Set<string>>();

function getDefaultHolidaySetForYear(year: number): Set<string> {
    let cached = algorithmicYearCache.get(year);
    if (!cached) {
        cached = new Set(computeAlgorithmicArgentinaHolidays(year).map((h) => h.dateKey));
        algorithmicYearCache.set(year, cached);
    }
    return cached;
}

export function isHoliday(date: Date, customHolidayKeys?: Set<string>): boolean {
    if (!isValidDate(date)) return false;
    const key = toLocalDateKey(date);
    if (customHolidayKeys && customHolidayKeys.size > 0) {
        return customHolidayKeys.has(key);
    }
    return getDefaultHolidaySetForYear(date.getFullYear()).has(key);
}

export function isBusinessDay(date: Date, customHolidayKeys?: Set<string>): boolean {
    return !isWeekend(date) && !isHoliday(date, customHolidayKeys);
}

export function calculateVacationDays(startDate: Date, endDate: Date): number {
    if (!isValidDate(startDate) || !isValidDate(endDate)) return 0;
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(0, 0, 0, 0);

    if (end < start) return 0;

    const diff = differenceInCalendarDays(end, start) + 1;
    if (diff > 366) return 0;
    return diff;
}

/**
 * Calcula días hábiles excluyendo fines de semana y los feriados del año correspondiente
 * (usa los feriados sincronizados en BD si se proveen en `holidayDateKeys`, o el motor algorítmico anual).
 */
export function calculateSpecialDays(
    startDate: Date,
    endDate: Date,
    holidayDateKeys?: Iterable<string>
): number {
    if (!isValidDate(startDate) || !isValidDate(endDate)) return 0;

    const curDate = new Date(startDate);
    curDate.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(0, 0, 0, 0);

    if (end < curDate) return 0;
    if (differenceInCalendarDays(end, curDate) > 366) return 0;

    const customSet = holidayDateKeys ? new Set(holidayDateKeys) : undefined;

    let days = 0;
    while (curDate <= end) {
        if (isBusinessDay(curDate, customSet)) {
            days++;
        }
        curDate.setDate(curDate.getDate() + 1);
    }
    return days;
}

/**
 * Calcula los días anuales correspondientes por antigüedad según Ley de Contrato de Trabajo (LCT Art. 150 Argentina)
 * computando la antigüedad al 31 de diciembre del año objetivo `targetYear`.
 */
export function calculateAnnualLctBalances(
    joinDate: Date | null,
    targetYear: number
): { corridos: number; habiles: number; seniorityYears: number } {
    if (!joinDate || !isValidDate(joinDate)) {
        return { corridos: 14, habiles: 5, seniorityYears: 0 };
    }

    const cutoff = new Date(Date.UTC(targetYear, 11, 31, 12, 0, 0));
    let years = cutoff.getUTCFullYear() - joinDate.getUTCFullYear();
    const m = cutoff.getUTCMonth() - joinDate.getUTCMonth();
    if (m < 0 || (m === 0 && cutoff.getUTCDate() < joinDate.getUTCDate())) {
        years--;
    }
    years = Math.max(0, years);

    if (years >= 20) return { corridos: 35, habiles: 10, seniorityYears: years };
    if (years >= 10) return { corridos: 28, habiles: 10, seniorityYears: years };
    if (years >= 5) return { corridos: 21, habiles: 5, seniorityYears: years };
    return { corridos: 14, habiles: 5, seniorityYears: years };
}

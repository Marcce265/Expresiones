/**
 * Plazo legal del Libro de Reclamaciones: 15 días hábiles (lunes a viernes, sin feriados).
 * Sin importaciones: también lo usan los datos de ejemplo de la vista previa (Node).
 */
export const COMPLAINT_DEADLINE_DAYS = 15;
/** Desde cuántos días hábiles restantes se avisa en rosa. */
export const COMPLAINT_SOON_DAYS = 3;
const limaZone = 'America/Lima';

// ── Días hábiles ────────────────────────────────────────────────────────────

const limaParts = new Intl.DateTimeFormat('en-CA', { timeZone: limaZone, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Día calendario en Lima como `yyyy-MM-dd`. */
export function limaKey(value: Date | string): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	const parts = Object.fromEntries(limaParts.formatToParts(date).map((part) => [part.type, part.value]));
	return `${parts['year']}-${parts['month']}-${parts['day']}`;
}

const toUtc = (key: string) => {
	const [y, m, d] = key.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d));
};
const toKey = (date: Date) => date.toISOString().slice(0, 10);
const shift = (key: string, days: number) => {
	const date = toUtc(key);
	date.setUTCDate(date.getUTCDate() + days);
	return toKey(date);
};

/** Domingo de Pascua (algoritmo de Meeus/Jones/Butcher). */
function easter(year: number): Date {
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
	const month = Math.floor((h + l - 7 * m + 114) / 31);
	const day = ((h + l - 7 * m + 114) % 31) + 1;
	return new Date(Date.UTC(year, month - 1, day));
}

const holidayCache = new Map<number, Set<string>>();

/** Feriados nacionales del Perú de un año (fijos más Jueves y Viernes Santo). */
export function holidaysOf(year: number): Set<string> {
	const cached = holidayCache.get(year);
	if (cached) return cached;
	const fixed = ['01-01', '05-01', '06-07', '06-29', '07-23', '07-28', '07-29', '08-30', '10-08', '11-01', '12-08', '12-09', '12-25'].map((md) => `${year}-${md}`);
	const pascua = toKey(easter(year));
	const set = new Set([...fixed, shift(pascua, -3), shift(pascua, -2)]);
	holidayCache.set(year, set);
	return set;
}

export function isBusinessDay(key: string): boolean {
	const weekday = toUtc(key).getUTCDay();
	if (weekday === 0 || weekday === 6) return false;
	return !holidaysOf(Number(key.slice(0, 4))).has(key);
}

/** Suma `count` días hábiles; el día de partida no se cuenta. */
export function addBusinessDays(key: string, count: number): string {
	let current = key;
	let left = count;
	while (left > 0) {
		current = shift(current, 1);
		if (isBusinessDay(current)) left -= 1;
	}
	return current;
}

/** Días hábiles después de `from` hasta `to` inclusive (0 si `to` no es posterior). */
export function businessDaysBetween(from: string, to: string): number {
	let count = 0;
	let current = from;
	while (current < to) {
		current = shift(current, 1);
		if (isBusinessDay(current)) count += 1;
	}
	return count;
}

/** Día límite para responder (hora de Lima). */
export function complaintDueKey(createdAt: string): string {
	return addBusinessDays(limaKey(createdAt), COMPLAINT_DEADLINE_DAYS);
}

/** `dd/MM/yyyy` de un día `yyyy-MM-dd`. */
export function formatDay(key: string): string {
	const [y, m, d] = key.split('-');
	return `${d}/${m}/${y}`;
}
export const formatLimaDay = (iso: string) => formatDay(limaKey(iso));


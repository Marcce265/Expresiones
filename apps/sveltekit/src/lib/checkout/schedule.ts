import {
	addCivilDays,
	civilWeekday,
	deliveryWeekdaysFor,
	isDeliveryDateSelectable,
	limaDateTime,
	normalizeCapacitySnapshot,
	parseCivilDate,
	pickupSlotsForDate,
	type CapacitySnapshot,
	type CivilDate,
	type DeliveryMethod,
} from '#lib/domain/capacity.ts';

const monthNames = [
	'enero',
	'febrero',
	'marzo',
	'abril',
	'mayo',
	'junio',
	'julio',
	'agosto',
	'septiembre',
	'octubre',
	'noviembre',
	'diciembre',
] as const;

const weekdayNames: Readonly<Record<number, string>> = {
	1: 'lunes',
	2: 'martes',
	3: 'miércoles',
	4: 'jueves',
	5: 'viernes',
	6: 'sábado',
	7: 'domingo',
};

/** Ventana del calendario: hoy más 365 días (`_firstDate` … `+365`). */
export const CALENDAR_SPAN_DAYS = 365;

/** `_formatDate`: «16 de diciembre de 2026». */
export function formatLongDate(date: CivilDate): string {
	const [year, month, day] = date.split('-').map(Number) as [number, number, number];
	return `${day} de ${monthNames[month - 1]} de ${year}`;
}

/** `formatMonthYear` de Material en español: «diciembre de 2026». */
export function formatMonthYear(year: number, month: number): string {
	return `${monthNames[month - 1]} de ${year}`;
}

/** `_formatWeekdays`: «lunes, martes y sábado». */
export function formatWeekdays(weekdays: readonly number[]): string {
	const labels = [...new Set(weekdays)]
		.sort((a, b) => a - b)
		.map((day) => weekdayNames[day])
		.filter((label): label is string => label !== undefined);
	if (labels.length === 0) return 'según disponibilidad';
	if (labels.length === 1) return `el ${labels[0]}`;
	return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

/** `_deliveryScheduleMessage`: texto de la tarjeta de fecha cuando el administrador no definió uno. */
export function deliveryScheduleMessage(method: DeliveryMethod, weekdays: readonly number[]): string {
	const days = formatWeekdays(weekdays);
	return method === 'shalom' ? `Los envíos por Shalom salen ${days}.` : `Puedes elegir recojo ${days}.`;
}

/** Rejilla de un mes: desplazamiento (lunes = 0) y cantidad de días. */
export function monthGrid(year: number, month: number): { offset: number; days: number } {
	const first = parseCivilDate(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`)!;
	const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return { offset: civilWeekday(first) - 1, days };
}

export function civilDate(year: number, month: number, day: number): CivilDate {
	return parseCivilDate(
		`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
	)!;
}

/** Instantánea de capacidad pública a partir de `snapshot.availability`. */
export function capacityFromAvailability(availability: Record<string, unknown> | null): CapacitySnapshot {
	return normalizeCapacitySnapshot(availability ?? {}, 'public');
}

/** Lógica de fechas de la pantalla de datos, con el reloj inyectable. */
export class DeliverySchedule {
	readonly #snapshot: CapacitySnapshot;
	readonly #now: () => Date;

	constructor(snapshot: CapacitySnapshot, now: () => Date = () => new Date()) {
		// El original no usa `horizonDays` en el calendario (`_isSelectable`: hoy + 365 días).
		this.#snapshot = { ...snapshot, horizonDays: CALENDAR_SPAN_DAYS };
		this.#now = now;
	}

	get today(): CivilDate {
		return limaDateTime(this.#now()).date;
	}

	get lastDate(): CivilDate {
		return addCivilDays(this.today, CALENDAR_SPAN_DAYS);
	}

	weekdays(method: DeliveryMethod): readonly number[] {
		return deliveryWeekdaysFor(this.#snapshot, method);
	}

	slotsFor(date: CivilDate): readonly string[] {
		return pickupSlotsForDate(this.#snapshot, date, this.#now());
	}

	isSelectable(method: DeliveryMethod, date: CivilDate): boolean {
		return (
			date <= this.lastDate && isDeliveryDateSelectable(this.#snapshot, method, date, this.#now(), this.today)
		);
	}

	firstSelectable(method: DeliveryMethod): CivilDate | null {
		for (let date = this.today; date <= this.lastDate; date = addCivilDays(date, 1)) {
			if (this.isSelectable(method, date)) return date;
		}
		return null;
	}
}

import { normalizeCapacitySnapshot } from '#lib/domain/capacity.ts';

export const weekdayNames: Readonly<Record<number, string>> = {
	1: 'Lunes',
	2: 'Martes',
	3: 'Miércoles',
	4: 'Jueves',
	5: 'Viernes',
	6: 'Sábado',
	7: 'Domingo'
};
export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;

const slotPattern = /^(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})$/;

export function formatMinutes(value: number): string {
	return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function parseClock(value: string): number | null {
	const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
	if (!match) return null;
	const minutes = Number(match[1]) * 60 + Number(match[2]);
	return Number(match[1]) > 23 || Number(match[2]) > 59 ? null : minutes;
}

export function slotStartMinutes(slot: string): number {
	const match = slotPattern.exec(slot);
	return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

/** `_hourlySlots`: franjas de una hora entre inicio y fin (la última puede ser más corta). */
export function hourlySlots(startMinutes: number, endMinutes: number): string[] {
	const slots: string[] = [];
	let current = startMinutes;
	while (current < endMinutes) {
		const next = Math.min(current + 60, endMinutes);
		slots.push(`${formatMinutes(current)} - ${formatMinutes(next)}`);
		current = next;
	}
	return slots;
}

/** `_rangeForSlots`: de la hora de la primera franja a la de la última (`null` si no hay). */
export function rangeForSlots(slots: readonly string[]): { start: number; end: number } | null {
	if (slots.length === 0) return null;
	const sorted = [...slots].sort((a, b) => slotStartMinutes(a) - slotStartMinutes(b));
	const first = slotPattern.exec(sorted[0]);
	const last = slotPattern.exec(sorted[sorted.length - 1]);
	if (!first || !last) return null;
	return { start: Number(first[1]) * 60 + Number(first[2]), end: Number(last[3]) * 60 + Number(last[4]) };
}

export function rangeLabel(slots: readonly string[]): string {
	const range = rangeForSlots(slots);
	return range === null ? 'Definir horario' : `${formatMinutes(range.start)} – ${formatMinutes(range.end)}`;
}

/** Mensaje de `_editPickupHours` si el fin no es posterior al inicio. */
export function validateRange(start: number, end: number): string | null {
	return end <= start ? 'La hora final debe ser posterior a la hora inicial.' : null;
}

export interface ScheduleForm {
	pickupDays: number[];
	shalomDays: number[];
	slotsByWeekday: Record<number, string[]>;
}

/** Lee `availability.data` con las mismas reglas y valores de respaldo que la tienda. */
export function scheduleFormFrom(data: Record<string, unknown>): ScheduleForm {
	const snapshot = normalizeCapacitySnapshot(data, 'legacy');
	const pickupDays = [...snapshot.deliveryWeekdays.pickup];
	const slotsByWeekday: Record<number, string[]> = {};
	for (const day of pickupDays) slotsByWeekday[day] = [...(snapshot.pickupTimeSlotsByWeekday[day] ?? snapshot.pickupTimeSlots)];
	return { pickupDays, shalomDays: [...snapshot.deliveryWeekdays.shalom], slotsByWeekday };
}

/** Unión ordenada de las franjas de los días de recojo elegidos (`_allPickupTimeSlots`). */
export function allPickupSlots(form: ScheduleForm): string[] {
	const all = new Set<string>();
	for (const day of form.pickupDays) for (const slot of form.slotsByWeekday[day] ?? []) all.add(slot);
	return [...all].sort((a, b) => slotStartMinutes(a) - slotStartMinutes(b));
}

/** Aplica días y horarios sobre lo guardado; capacidad, reservas, excepciones y zona horaria se conservan. */
export function applySchedule(data: Record<string, unknown>, form: ScheduleForm): Record<string, unknown> {
	const next: Record<string, unknown> = { ...data };
	delete next['updatedAt'];
	next['deliveryWeekdays'] = { pickup: [...form.pickupDays].sort((a, b) => a - b), shalom: [...form.shalomDays].sort((a, b) => a - b) };
	next['pickupTimeSlots'] = allPickupSlots(form);
	next['pickupTimeSlotsByWeekday'] = Object.fromEntries(
		[...form.pickupDays].sort((a, b) => a - b).map((day) => [String(day), [...(form.slotsByWeekday[day] ?? [])]])
	);
	return next;
}

/** Al marcar un día de recojo sin franjas propias, hereda las generales (`_onPickupWeekdayChanged`). */
export function slotsForNewPickupDay(data: Record<string, unknown>, day: number): string[] {
	const snapshot = normalizeCapacitySnapshot(data, 'legacy');
	return [...(snapshot.pickupTimeSlotsByWeekday[day] ?? snapshot.pickupTimeSlots)];
}

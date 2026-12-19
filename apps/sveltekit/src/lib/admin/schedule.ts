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

/** Fin propuesto sin horario previo: inicio + 60 min, sin pasar de las 23:59 (`_editPickupHours`). */
export function suggestedEnd(startMinutes: number): number {
	return Math.min(1439, Math.max(0, startMinutes + 60));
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

/** Tramos continuos de las franjas (unidos si se tocan o se solapan); más de uno = hay pausas. */
export function rangesForSlots(slots: readonly string[]): { start: number; end: number }[] {
	const parsed = slots
		.map((slot) => slotPattern.exec(slot))
		.filter((match): match is RegExpExecArray => match !== null)
		.map((match) => ({ start: Number(match[1]) * 60 + Number(match[2]), end: Number(match[3]) * 60 + Number(match[4]) }))
		.sort((a, b) => a.start - b.start || a.end - b.end);
	const merged: { start: number; end: number }[] = [];
	for (const range of parsed) {
		const last = merged[merged.length - 1];
		if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
		else merged.push({ ...range });
	}
	return merged;
}

/** ¿Las franjas tienen pausas (no son un solo tramo continuo)? */
export function hasGaps(slots: readonly string[]): boolean {
	return rangesForSlots(slots).length > 1;
}

/** Texto en 24 h, igual en la lista y en el diálogo: «12:00 – 17:00» o «09:00 – 13:00, 15:00 – 18:00». */
export function rangeLabel(slots: readonly string[]): string {
	const ranges = rangesForSlots(slots);
	return ranges.length === 0 ? 'Definir horario' : ranges.map((range) => `${formatMinutes(range.start)} – ${formatMinutes(range.end)}`).join(', ');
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

// ── Entregas (diseño aprobado): un horario de recojo común, hora límite de Shalom y cierres ──

export interface DeliveryView {
	/** Días 1 (lunes) a 7 (domingo). */
	pickup: number[];
	shalom: number[];
	/** Horario de recojo común (`HH:MM`); vacío si no hay franjas. */
	from: string;
	to: string;
	/** Hora límite de entrega en agencia Shalom (`shalomCutoff`); vacía si no está definida. */
	until: string;
	/** Fechas `AAAA-MM-DD` cerradas (`overridesByDate[fecha].isClosed`). */
	closed: string[];
}

function asObject(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function deliveryViewFrom(data: Record<string, unknown>): DeliveryView {
	const form = scheduleFormFrom(data);
	const range = rangeForSlots(allPickupSlots(form));
	const until = typeof data['shalomCutoff'] === 'string' && parseClock(data['shalomCutoff']) !== null ? data['shalomCutoff'] : '';
	const closed = Object.entries(asObject(data['overridesByDate']))
		.filter(([date, value]) => /^\d{4}-\d{2}-\d{2}$/.test(date) && asObject(value)['isClosed'] === true)
		.map(([date]) => date)
		.sort();
	return {
		pickup: [...form.pickupDays].sort((a, b) => a - b),
		shalom: [...form.shalomDays].sort((a, b) => a - b),
		from: range ? formatMinutes(range.start) : '',
		to: range ? formatMinutes(range.end) : '',
		until,
		closed
	};
}

/** Marca o quita un día de recojo o de envío. Un día de recojo nuevo toma el horario común. */
export function toggleWeekday(data: Record<string, unknown>, kind: 'pickup' | 'shalom', day: number): Record<string, unknown> {
	const form = scheduleFormFrom(data);
	const view = deliveryViewFrom(data);
	const list = kind === 'pickup' ? form.pickupDays : form.shalomDays;
	const next = list.includes(day) ? list.filter((item) => item !== day) : [...list, day];
	if (kind === 'shalom') return applySchedule(data, { ...form, shalomDays: next });
	const slots = { ...form.slotsByWeekday };
	if (!list.includes(day)) {
		const start = parseClock(view.from);
		const end = parseClock(view.to);
		slots[day] = start !== null && end !== null && end > start ? hourlySlots(start, end) : slotsForNewPickupDay(data, day);
	}
	return applySchedule(data, { ...form, pickupDays: next, slotsByWeekday: slots });
}

/** Aplica el mismo horario de recojo a todos los días de recojo. */
export function setPickupHours(data: Record<string, unknown>, from: string, to: string): Record<string, unknown> {
	const start = parseClock(from);
	const end = parseClock(to);
	if (start === null || end === null || end <= start) throw new Error(validateRange(start ?? 0, end ?? 0) ?? 'Horario no válido.');
	const form = scheduleFormFrom(data);
	const slots: Record<number, string[]> = {};
	for (const day of form.pickupDays) slots[day] = hourlySlots(start, end);
	return applySchedule(data, { ...form, slotsByWeekday: slots });
}

export function setShalomCutoff(data: Record<string, unknown>, value: string): Record<string, unknown> {
	if (parseClock(value) === null) throw new Error('Hora no válida.');
	const next: Record<string, unknown> = { ...data, shalomCutoff: value };
	delete next['updatedAt'];
	return next;
}

/** Cierra una fecha o la vuelve a abrir; conserva cualquier otro ajuste de ese día. */
export function toggleClosedDate(data: Record<string, unknown>, date: string): Record<string, unknown> {
	const overrides = { ...asObject(data['overridesByDate']) };
	const current = { ...asObject(overrides[date]) };
	if (current['isClosed'] === true) {
		delete current['isClosed'];
		if (Object.keys(current).length === 0) delete overrides[date];
		else overrides[date] = current;
	} else overrides[date] = { ...current, isClosed: true };
	const next: Record<string, unknown> = { ...data, overridesByDate: overrides };
	delete next['updatedAt'];
	return next;
}

/** Fecha de hoy en la tienda (America/Lima), sin desplazamientos por UTC. */
export function storeToday(now = new Date()): { year: number; month: number; day: number } {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
	const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	return { year: get('year'), month: get('month') - 1, day: get('day') };
}

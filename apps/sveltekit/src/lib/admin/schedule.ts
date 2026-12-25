import { normalizeCapacitySnapshot } from '#lib/domain/capacity.ts';
import { shalomCostFrom, shalomCostLimits, type ShalomCost } from '#lib/domain/shipping.ts';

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

// ── Entregas (diseño aprobado): días, turnos de recojo por día, Shalom y cierres por fecha ──

/** Un turno de atención en la tienda («09:00» a «13:00»). Un día puede tener varios (mañana y tarde). */
export interface Shift {
	from: string;
	to: string;
}

/** Cierre de una fecha: todo el día, solo el recojo o solo los envíos por Shalom. */
export type Closure = 'all' | 'pickup' | 'shalom';

export interface DeliveryView {
	/** Días 1 (lunes) a 7 (domingo). */
	pickup: number[];
	shalom: number[];
	/** Turnos de cada día de recojo. */
	shifts: Record<number, Shift[]>;
	/** ¿Todos los días de recojo tienen los mismos turnos? */
	uniform: boolean;
	/** Turnos comunes (o los del primer día si cambian por día). */
	common: Shift[];
	/** Fechas `AAAA-MM-DD` con algún cierre y su tipo. */
	closures: Record<string, Closure>;
	/** Fechas cerradas todo el día (compatibilidad). */
	closed: string[];
}

function asObject(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function cleanDays(value: unknown[]): number[] {
	return [...new Set(value.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort((a, b) => a - b);
}

/** Días de un tipo tal como los lee la tienda: una lista vacía guardada significa «ningún día». */
function readDays(data: Record<string, unknown>, kind: 'pickup' | 'shalom'): number[] {
	const raw = asObject(data['deliveryWeekdays'])[kind];
	if (Array.isArray(raw)) return cleanDays(raw);
	return [...normalizeCapacitySnapshot(data, 'legacy').deliveryWeekdays[kind]];
}

function validSlots(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((slot): slot is string => typeof slot === 'string' && slotPattern.test(slot)) : [];
}

/** Franjas de un día como la tienda: las propias del día o, si no tiene, las generales. */
function readSlots(data: Record<string, unknown>, day: number): string[] {
	const own = asObject(data['pickupTimeSlotsByWeekday'])[String(day)];
	if (Array.isArray(own)) return validSlots(own);
	const general = validSlots(data['pickupTimeSlots']);
	return general.length ? general : [...normalizeCapacitySnapshot(data, 'legacy').pickupTimeSlots];
}

export function shiftsFromSlots(slots: readonly string[]): Shift[] {
	return rangesForSlots(slots).map((range) => ({ from: formatMinutes(range.start), to: formatMinutes(range.end) }));
}

export function slotsFromShifts(shifts: readonly Shift[]): string[] {
	return shifts.flatMap((shift) => hourlySlots(parseClock(shift.from) ?? 0, parseClock(shift.to) ?? 0));
}

/** Cada turno empieza antes de terminar y no se cruza con el siguiente. Devuelve el problema o `null`. */
export function validateShifts(shifts: readonly Shift[]): string | null {
	if (shifts.length === 0) return 'Deja al menos un turno de atención.';
	const ranges = shifts.map((shift) => ({ start: parseClock(shift.from), end: parseClock(shift.to) }));
	if (ranges.some((range) => range.start === null || range.end === null)) return 'Completa las horas de cada turno.';
	if (ranges.some((range) => (range.end as number) <= (range.start as number))) return 'La hora de inicio debe ser anterior al cierre.';
	const sorted = [...ranges].sort((a, b) => (a.start as number) - (b.start as number));
	for (let index = 1; index < sorted.length; index++) {
		if ((sorted[index].start as number) < (sorted[index - 1].end as number)) return 'Los turnos no pueden cruzarse.';
	}
	return null;
}

function sortShifts(shifts: readonly Shift[]): Shift[] {
	return [...shifts].sort((a, b) => (parseClock(a.from) ?? 0) - (parseClock(b.from) ?? 0));
}

function readClosures(data: Record<string, unknown>): Record<string, Closure> {
	const closures: Record<string, Closure> = {};
	for (const [date, value] of Object.entries(asObject(data['overridesByDate']))) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
		const entry = asObject(value);
		const methods = Array.isArray(entry['closedMethods']) ? entry['closedMethods'] : [];
		if (entry['isClosed'] === true || (methods.includes('pickup') && methods.includes('shalom'))) closures[date] = 'all';
		else if (methods.includes('pickup')) closures[date] = 'pickup';
		else if (methods.includes('shalom')) closures[date] = 'shalom';
	}
	return closures;
}

export function deliveryViewFrom(data: Record<string, unknown>): DeliveryView {
	const pickup = readDays(data, 'pickup');
	const shalom = readDays(data, 'shalom');
	const shifts: Record<number, Shift[]> = {};
	for (const day of pickup) shifts[day] = shiftsFromSlots(readSlots(data, day));
	const keys = pickup.map((day) => JSON.stringify(shifts[day]));
	const general = shiftsFromSlots(validSlots(data['pickupTimeSlots']));
	const closures = readClosures(data);
	return {
		pickup,
		shalom,
		shifts,
		uniform: keys.every((key) => key === keys[0]),
		common: pickup.length ? shifts[pickup[0]] : general.length ? general : shiftsFromSlots(normalizeCapacitySnapshot(data, 'legacy').pickupTimeSlots),
		closures,
		closed: Object.keys(closures)
			.filter((date) => closures[date] === 'all')
			.sort()
	};
}

/** Escribe días y franjas; conserva capacidad, reservas, cierres y lo demás. */
function writeSchedule(data: Record<string, unknown>, pickup: number[], shalom: number[], slotsByDay: Record<number, string[]>): Record<string, unknown> {
	const next: Record<string, unknown> = { ...data };
	delete next['updatedAt'];
	next['deliveryWeekdays'] = { ...asObject(data['deliveryWeekdays']), pickup: cleanDays(pickup), shalom: cleanDays(shalom) };
	const byDay: Record<string, unknown> = { ...asObject(data['pickupTimeSlotsByWeekday']) };
	// Cada día de recojo guarda sus propias franjas: así cambiar un día nunca arrastra a los demás.
	for (const day of cleanDays(pickup)) if (!Array.isArray(byDay[String(day)])) byDay[String(day)] = readSlots(data, day);
	for (const [day, slots] of Object.entries(slotsByDay)) byDay[day] = [...slots];
	next['pickupTimeSlotsByWeekday'] = byDay;
	const union = new Set<string>();
	for (const day of cleanDays(pickup)) for (const slot of validSlots(byDay[String(day)])) union.add(slot);
	if (union.size) next['pickupTimeSlots'] = [...union].sort((a, b) => slotStartMinutes(a) - slotStartMinutes(b));
	return next;
}

/** Marca o quita un día de recojo o de envío. Un día de recojo nuevo toma los turnos comunes. */
export function toggleWeekday(data: Record<string, unknown>, kind: 'pickup' | 'shalom', day: number): Record<string, unknown> {
	const view = deliveryViewFrom(data);
	const list = kind === 'pickup' ? view.pickup : view.shalom;
	const next = list.includes(day) ? list.filter((item) => item !== day) : [...list, day];
	if (kind === 'shalom') return writeSchedule(data, view.pickup, next, {});
	const slots: Record<number, string[]> = {};
	if (!list.includes(day)) slots[day] = slotsFromShifts(view.common);
	return writeSchedule(data, next, view.shalom, slots);
}

/** Pone los mismos turnos en los días indicados (o en todos los de recojo). */
export function setShifts(data: Record<string, unknown>, days: readonly number[] | 'all', shifts: readonly Shift[]): Record<string, unknown> {
	const problem = validateShifts(shifts);
	if (problem) throw new Error(problem);
	const view = deliveryViewFrom(data);
	const targets = days === 'all' ? view.pickup : days.filter((day) => view.pickup.includes(day));
	const slots = slotsFromShifts(sortShifts(shifts));
	const byDay: Record<number, string[]> = {};
	for (const day of targets) byDay[day] = slots;
	return writeSchedule(data, view.pickup, view.shalom, byDay);
}

/** Un solo turno igual para todos los días de recojo. */
export function setPickupHours(data: Record<string, unknown>, from: string, to: string): Record<string, unknown> {
	return setShifts(data, 'all', [{ from, to }]);
}

/** Turno siguiente propuesto: una hora después del último, de 4 horas, sin pasar de las 23:59. `null` si no cabe. */
export function nextShift(shifts: readonly Shift[]): Shift | null {
	const last = sortShifts(shifts).at(-1);
	const start = last ? (parseClock(last.to) ?? 0) + 60 : 9 * 60;
	if (start > 22 * 60) return null;
	return { from: formatMinutes(start), to: formatMinutes(Math.min(start + 240, 23 * 60 + 59)) };
}

/** Cierra una fecha (todo, solo recojo o solo Shalom) o la vuelve a abrir; conserva otros ajustes del día. */
export function setClosure(data: Record<string, unknown>, date: string, closure: Closure | 'open'): Record<string, unknown> {
	const overrides = { ...asObject(data['overridesByDate']) };
	const current = { ...asObject(overrides[date]) };
	delete current['isClosed'];
	delete current['closedMethods'];
	if (closure === 'all') current['isClosed'] = true;
	else if (closure !== 'open') current['closedMethods'] = [closure];
	if (Object.keys(current).length === 0) delete overrides[date];
	else overrides[date] = current;
	const next: Record<string, unknown> = { ...data, overridesByDate: overrides };
	delete next['updatedAt'];
	return next;
}

/** Problema del transporte de Shalom o `null` si se puede guardar. */
export function validateShalomCost(cost: ShalomCost): string | null {
	const { maxSoles, minFrom, maxFrom } = shalomCostLimits;
	if ([cost.cents, cost.bulkCents].some((cents) => !Number.isInteger(cents) || cents < 0 || cents > maxSoles * 100)) return `Escribe un monto entre 0 y ${maxSoles} soles.`;
	if (!Number.isInteger(cost.bulkFrom) || cost.bulkFrom < minFrom || cost.bulkFrom > maxFrom) return 'Escribe desde cuántas unidades es un pedido grande (2 o más).';
	return null;
}

/** Cambia solo lo indicado del transporte; días, horarios y cierres se conservan. */
export function setShalomCost(data: Record<string, unknown>, change: Partial<ShalomCost>): Record<string, unknown> {
	const cost = { ...shalomCostFrom(data), ...change };
	const problem = validateShalomCost(cost);
	if (problem) throw new Error(problem);
	const next: Record<string, unknown> = { ...data, shalomCost: { price: cost.cents / 100, bulkPrice: cost.bulkCents / 100, bulkFrom: cost.bulkFrom } };
	delete next['updatedAt'];
	return next;
}

/** Cierra todo el día o lo vuelve a abrir. */
export function toggleClosedDate(data: Record<string, unknown>, date: string): Record<string, unknown> {
	return setClosure(data, date, readClosures(data)[date] === 'all' ? 'open' : 'all');
}

/** Fecha de hoy en la tienda (America/Lima), sin desplazamientos por UTC. */
export function storeToday(now = new Date()): { year: number; month: number; day: number } {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
	const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	return { year: get('year'), month: get('month') - 1, day: get('day') };
}

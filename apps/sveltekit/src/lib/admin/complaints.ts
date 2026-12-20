import { OpsError, type OpsDb } from './ops.ts';
import { humanError } from './errors.ts';
import type { DbError } from './data.ts';
import { businessDaysBetween, complaintDueKey, COMPLAINT_SOON_DAYS, formatDay, formatLimaDay, limaKey } from './complaint-days.ts';

/**
 * Libro de Reclamaciones: lógica pura del admin (plazos, validación y textos de respuesta).
 * La ley da 15 días hábiles (lunes a viernes, sin feriados) para responder cada hoja.
 */
export const RESPONSE_MAX = 3000;
export const businessName = 'Expresiones Eternas';

export interface Complaint {
	id: string;
	code: string;
	createdAt: string;
	kind: 'reclamo' | 'queja';
	consumerName: string;
	docType: string;
	docNumber: string;
	address: string;
	phone: string;
	email: string;
	isMinor: boolean;
	guardianName: string | null;
	goodType: 'producto' | 'servicio';
	amount: number | null;
	goodDescription: string;
	detail: string;
	request: string;
	status: 'pendiente' | 'respondido';
	response: string | null;
	respondedAt: string | null;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const orNull = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** Lee filas de `complaints`; ignora las que no tienen los datos mínimos. Más reciente primero. */
export function parseComplaints(rows: readonly unknown[]): Complaint[] {
	const list: Complaint[] = [];
	for (const raw of rows) {
		if (raw === null || typeof raw !== 'object') continue;
		const row = raw as Record<string, unknown>;
		const id = text(row['id']);
		const code = text(row['code']);
		const createdAt = text(row['created_at']);
		if (!id || !code || Number.isNaN(Date.parse(createdAt))) continue;
		const amount = row['amount'] === null || row['amount'] === undefined || row['amount'] === '' ? null : Number(row['amount']);
		list.push({
			id,
			code,
			createdAt,
			kind: row['kind'] === 'queja' ? 'queja' : 'reclamo',
			consumerName: text(row['consumer_name']),
			docType: text(row['doc_type']),
			docNumber: text(row['doc_number']),
			address: text(row['address']),
			phone: text(row['phone']),
			email: text(row['email']),
			isMinor: row['is_minor'] === true,
			guardianName: orNull(row['guardian_name']),
			goodType: row['good_type'] === 'servicio' ? 'servicio' : 'producto',
			amount: amount !== null && Number.isFinite(amount) ? amount : null,
			goodDescription: text(row['good_description']),
			detail: text(row['detail']),
			request: text(row['request']),
			status: row['status'] === 'respondido' ? 'respondido' : 'pendiente',
			response: orNull(row['response']),
			respondedAt: orNull(row['responded_at'])
		});
	}
	return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export * from './complaint-days.ts';

export type DeadlineState = 'done' | 'ok' | 'soon' | 'overdue';

export interface Deadline {
	dueKey: string;
	/** Días hábiles que faltan (0 = vence hoy); negativo si ya venció. */
	remaining: number;
	state: DeadlineState;
}

export function complaintDeadline(complaint: Pick<Complaint, 'createdAt' | 'status'>, now: Date = new Date()): Deadline {
	const dueKey = complaintDueKey(complaint.createdAt);
	const today = limaKey(now);
	const remaining = today <= dueKey ? businessDaysBetween(today, dueKey) : -businessDaysBetween(dueKey, today);
	let state: DeadlineState = 'ok';
	if (complaint.status === 'respondido') state = 'done';
	else if (today > dueKey) state = 'overdue';
	else if (remaining <= COMPLAINT_SOON_DAYS) state = 'soon';
	return { dueKey, remaining, state };
}

export const pendingCount = (list: readonly Complaint[]) => list.filter((item) => item.status === 'pendiente').length;

export type ComplaintFilter = 'pending' | 'answered' | 'all';
export const complaintFilters: { key: ComplaintFilter; label: string }[] = [
	{ key: 'pending', label: 'Pendientes' },
	{ key: 'answered', label: 'Respondidos' },
	{ key: 'all', label: 'Todos' }
];
export function filterComplaints(list: readonly Complaint[], filter: ComplaintFilter): Complaint[] {
	if (filter === 'all') return [...list];
	return list.filter((item) => item.status === (filter === 'pending' ? 'pendiente' : 'respondido'));
}

// ── Textos para la dueña ────────────────────────────────────────────────────

export const kindLabel = (kind: Complaint['kind']) => (kind === 'queja' ? 'Queja' : 'Reclamo');

export function dueText(complaint: Complaint, deadline: Deadline): string {
	if (deadline.state === 'done') return complaint.respondedAt ? `Respondido el ${formatLimaDay(complaint.respondedAt)}` : 'Respondido';
	return `Vence el ${formatDay(deadline.dueKey)}`;
}

export function remainingText(deadline: Deadline): string {
	if (deadline.state === 'done') return '';
	if (deadline.state === 'overdue') return 'Plazo vencido: responde cuanto antes';
	if (deadline.remaining === 0) return 'Vence hoy';
	return `Quedan ${deadline.remaining} ${deadline.remaining === 1 ? 'día hábil' : 'días hábiles'}`;
}

// ── Respuesta ───────────────────────────────────────────────────────────────

/** Mensaje de error en simple, o `null` si la respuesta sirve. */
export function validateResponse(value: string): string | null {
	const response = value.trim();
	if (response === '') return 'Escribe la respuesta para el cliente.';
	if (response.length > RESPONSE_MAX) return `La respuesta es muy larga (máximo ${RESPONSE_MAX} letras).`;
	if (/[<>{}]/.test(response)) return 'Quita los signos < > { } de la respuesta; no se pueden guardar.';
	return null;
}

/** Teléfono para wa.me: solo dígitos; un celular de 9 cifras recibe el 51 de Perú. */
export function whatsappNumber(phone: string): string {
	let digits = phone.replace(/\D/g, '');
	if (digits.startsWith('00')) digits = digits.slice(2);
	if (digits.length === 9 && digits.startsWith('9')) digits = `51${digits}`;
	return digits;
}

export function whatsappUrl(complaint: Pick<Complaint, 'phone' | 'code' | 'consumerName'>, response: string): string {
	const message = `Hola ${complaint.consumerName}, le escribimos de ${businessName} sobre su Hoja de Reclamación ${complaint.code}.\n\n${response.trim()}`;
	return `https://wa.me/${whatsappNumber(complaint.phone)}?text=${encodeURIComponent(message)}`;
}

export const mailSubject = (code: string) => `Respuesta a su Hoja de Reclamación ${code}`;

export function mailtoUrl(complaint: Pick<Complaint, 'email' | 'code' | 'consumerName'>, response: string): string {
	const body = `Estimado(a) ${complaint.consumerName}:\n\n${response.trim()}\n\nAtentamente,\n${businessName}`;
	return `mailto:${encodeURIComponent(complaint.email).replace('%40', '@')}?subject=${encodeURIComponent(mailSubject(complaint.code))}&body=${encodeURIComponent(body)}`;
}

// ── Base de datos ───────────────────────────────────────────────────────────

const columns =
	'id, code, created_at, kind, consumer_name, doc_type, doc_number, address, phone, email, is_minor, guardian_name, good_type, amount, good_description, detail, request, status, response, responded_at';

function fail(action: string, error: DbError): never {
	throw new OpsError(humanError(error, action), error.code === '42501' ? 'forbidden' : 'other', error.code ?? '');
}

export async function loadComplaints(db: OpsDb): Promise<Complaint[]> {
	const { data, error } = await db.from('complaints').select(columns).order('created_at', { ascending: false }).limit(500);
	if (error) fail('leer los reclamos', error);
	return parseComplaints(data ?? []);
}

/** Guarda la respuesta y marca la hoja como respondida. */
export async function saveComplaintResponse(db: OpsDb, id: string, response: string, now: Date = new Date()): Promise<Complaint> {
	const problem = validateResponse(response);
	if (problem) throw new OpsError(problem, 'other');
	const { data, error } = await db
		.from('complaints')
		.update({ status: 'respondido', response: response.trim(), responded_at: now.toISOString() })
		.eq('id', id)
		.select(columns);
	if (error) fail('guardar la respuesta', error);
	const [saved] = parseComplaints(data ?? []);
	if (!saved) throw new OpsError('No se pudo guardar la respuesta. Vuelve a entrar con tu código e inténtalo de nuevo.', 'forbidden');
	return saved;
}

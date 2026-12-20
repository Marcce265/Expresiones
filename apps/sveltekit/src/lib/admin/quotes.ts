import { OpsError, type OpsDb } from './ops.ts';
import { humanError } from './errors.ts';
import type { DbError } from './data.ts';
import { limaKey, formatDay } from './complaint-days.ts';
import { whatsappNumber } from './complaints.ts';

/**
 * Cotizaciones verificadas: lógica pura del admin (código, textos, fechas, agrupación) y acceso a `public.quotes`.
 * El mensaje de WhatsApp lo puede editar el cliente; lo guardado por la base no. Aquí solo se lee y se cambia el estado.
 */
export type QuoteStatus = 'pendiente' | 'confirmada' | 'entregada' | 'cancelada';
export const NOTE_MAX = 500;
export const PAGE_SIZE = 50;

export interface QuoteItem {
	productId: string;
	variantId: string | null;
	quantity: number;
	customization: string | null;
	familySlug: string;
	familyName: string;
	familySku: string | null;
	variantSlug: string | null;
	variantName: string | null;
	variantSku: string | null;
	colorHex: string | null;
	unitLabel: string;
	presentationLabel: string | null;
	thumbPath: string | null;
	detailPath: string | null;
	priceIsReference: boolean;
	unitPriceCents: number;
	totalCents: number;
	tierLabel: string | null;
	tierQuantity: number | null;
}

export interface QuoteAgency {
	id: string | null;
	name: string;
	locality: string | null;
	address: string | null;
	lat: number | null;
	lng: number | null;
}

export interface Quote {
	id: string;
	code: string;
	createdAt: string;
	status: QuoteStatus;
	statusNote: string | null;
	statusChangedAt: string | null;
	customer: { name: string; phone: string; dni: string | null; fields: { label: string; value: string }[] };
	delivery: {
		method: 'pickup' | 'shalom';
		destination: string | null;
		desiredDate: string | null;
		pickupSlot: string | null;
		note: string | null;
		agency: QuoteAgency | null;
	};
	items: QuoteItem[];
	subtotalCents: number;
	shippingCents: number;
	totalCents: number;
}

// ── Lectura segura de las filas ─────────────────────────────────────────────

const obj = (value: unknown): Record<string, unknown> => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const orNull = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value : null);
const num = (value: unknown, fallback = 0) => {
	const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};
const numOrNull = (value: unknown) => {
	const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const statuses: readonly QuoteStatus[] = ['pendiente', 'confirmada', 'entregada', 'cancelada'];

function parseItem(raw: unknown): QuoteItem | null {
	const row = obj(raw);
	const line = obj(row['line']);
	const familyName = str(row['family_name']);
	if (familyName === '') return null;
	return {
		productId: str(line['productId']),
		variantId: orNull(line['variantId']),
		quantity: num(row['quantity']),
		customization: orNull(row['customization']),
		familySlug: str(row['family_slug']) || str(line['productId']) || familyName,
		familyName,
		familySku: orNull(row['family_sku']),
		variantSlug: orNull(row['variant_slug']),
		variantName: orNull(row['variant_name']),
		variantSku: orNull(row['variant_sku']),
		colorHex: /^#[0-9a-f]{3,8}$/i.test(str(row['color_hex'])) ? str(row['color_hex']) : null,
		unitLabel: str(row['unit_label']),
		presentationLabel: orNull(row['presentation_label']),
		thumbPath: orNull(row['thumb_path']),
		detailPath: orNull(row['detail_path']),
		priceIsReference: row['price_is_reference'] === true,
		unitPriceCents: num(row['unit_price_cents']),
		totalCents: num(row['total_cents']),
		tierLabel: orNull(row['tier_label']),
		tierQuantity: numOrNull(row['tier_quantity'])
	};
}

/** Lee filas de `quotes`; ignora las que no tienen los datos mínimos. Más reciente primero. */
export function parseQuotes(rows: readonly unknown[]): Quote[] {
	const list: Quote[] = [];
	for (const raw of rows) {
		const row = obj(raw);
		const id = str(row['id']);
		const code = str(row['code']);
		const createdAt = str(row['created_at']);
		if (!id || !code || Number.isNaN(Date.parse(createdAt))) continue;
		const customer = obj(row['customer']);
		const delivery = obj(row['delivery']);
		const agency = obj(delivery['agency']);
		const fields = Object.entries(obj(customer['fields']))
			.map(([label, value]) => ({ label, value: typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value) }))
			.filter((field) => field.value.trim() !== '');
		const status = statuses.find((value) => value === row['status']) ?? 'pendiente';
		list.push({
			id,
			code,
			createdAt,
			status,
			statusNote: orNull(row['status_note']),
			statusChangedAt: orNull(row['status_changed_at']),
			customer: { name: str(customer['name']), phone: str(customer['phone']), dni: orNull(customer['dni']), fields },
			delivery: {
				method: delivery['method'] === 'shalom' ? 'shalom' : 'pickup',
				destination: orNull(delivery['destination']),
				desiredDate: /^\d{4}-\d{2}-\d{2}$/.test(str(delivery['desiredDate'])) ? str(delivery['desiredDate']) : null,
				pickupSlot: orNull(delivery['pickupSlot']),
				note: orNull(delivery['note']),
				agency: Object.keys(agency).length === 0 || str(agency['name']) === '' ? null : {
					id: orNull(agency['id']),
					name: str(agency['name']),
					locality: orNull(agency['locality']),
					address: orNull(agency['address']),
					lat: numOrNull(agency['lat']),
					lng: numOrNull(agency['lng'])
				}
			},
			items: (Array.isArray(row['items']) ? row['items'] : []).map(parseItem).filter((item): item is QuoteItem => item !== null),
			subtotalCents: num(row['subtotal_cents']),
			shippingCents: num(row['shipping_cents']),
			totalCents: num(row['total_cents'])
		});
	}
	return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

// ── Código ──────────────────────────────────────────────────────────────────

/** Letras y números del código (sin 0, O, 1, I ni L, para dictarlo sin errores). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Convierte lo que escribió la dueña en `COT-XXXX-XXXX`: mayúsculas, sin espacios ni guiones,
 * con o sin el «COT». Devuelve `null` si no puede ser un código de la tienda.
 */
export function normalizeQuoteCode(input: string): string | null {
	let value = input.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
	if (value.startsWith('COT') && value.length > 8) value = value.slice(3);
	if (value.length !== 8) return null;
	for (const char of value) if (!CODE_ALPHABET.includes(char)) return null;
	return `COT-${value.slice(0, 4)}-${value.slice(4)}`;
}

// ── Estados ─────────────────────────────────────────────────────────────────

export type QuoteFilter = QuoteStatus | 'todas';
export const quoteFilters: { key: QuoteFilter; label: string }[] = [
	{ key: 'pendiente', label: 'Pendientes' },
	{ key: 'confirmada', label: 'Confirmadas' },
	{ key: 'entregada', label: 'Entregadas' },
	{ key: 'cancelada', label: 'Canceladas' },
	{ key: 'todas', label: 'Todas' }
];
export const statusLabel: Record<QuoteStatus, string> = { pendiente: 'Pendiente', confirmada: 'Confirmada', entregada: 'Entregada', cancelada: 'Cancelada' };

export function countByStatus(statusList: readonly string[]): Record<QuoteFilter, number> {
	const counts: Record<QuoteFilter, number> = { pendiente: 0, confirmada: 0, entregada: 0, cancelada: 0, todas: 0 };
	for (const status of statusList) {
		if ((statuses as readonly string[]).includes(status)) counts[status as QuoteStatus] += 1;
		counts.todas += 1;
	}
	return counts;
}

export interface StatusAction {
	to: QuoteStatus;
	label: string;
	/** Pide confirmación antes de guardar. */
	confirm: boolean;
	primary: boolean;
}

/** Botones que se ofrecen según el estado actual: nunca el estado en el que ya está. */
export function statusActions(current: QuoteStatus): StatusAction[] {
	const all: StatusAction[] = [
		{ to: 'confirmada', label: 'Confirmar', confirm: false, primary: true },
		{ to: 'entregada', label: 'Marcar entregada', confirm: false, primary: true },
		{ to: 'cancelada', label: 'Cancelar', confirm: true, primary: false },
		{ to: 'pendiente', label: 'Volver a pendiente', confirm: false, primary: false }
	];
	return all.filter((action) => action.to !== current);
}

/** Mensaje de error en simple, o `null` si la nota sirve. */
export function validateNote(value: string): string | null {
	if (value.trim().length > NOTE_MAX) return `La nota es muy larga (máximo ${NOTE_MAX} letras).`;
	if (/[<>{}]/.test(value)) return 'Quita los signos < > { } de la nota; no se pueden guardar.';
	return null;
}

// ── Textos ──────────────────────────────────────────────────────────────────

/** `S/ 1,234.50` (precios en céntimos). */
export function formatSoles(cents: number): string {
	const sign = cents < 0 ? '-' : '';
	const abs = Math.abs(Math.round(cents));
	const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return `${sign}S/ ${whole}.${String(abs % 100).padStart(2, '0')}`;
}

const limaClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** `18:40` en hora de Lima. */
export const limaTime = (iso: string) => limaClock.format(new Date(iso));
/** `20/12/2026 18:40` en hora de Lima. */
export const formatLimaDateTime = (iso: string) => `${formatDay(limaKey(iso))} ${limaTime(iso)}`;

const toDays = (key: string) => {
	const [y, m, d] = key.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** «hace un momento», «hace 2 horas», «ayer 18:40», «hace 4 días» o la fecha. */
export function relativeTime(iso: string, now: Date = new Date()): string {
	const then = Date.parse(iso);
	const diffMs = now.getTime() - then;
	if (diffMs < 60_000) return 'hace un momento';
	const minutes = Math.floor(diffMs / 60_000);
	const dayGap = toDays(limaKey(now)) - toDays(limaKey(iso));
	if (minutes < 60) return `hace ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
	if (dayGap === 0) {
		const hours = Math.floor(minutes / 60);
		return `hace ${hours} ${hours === 1 ? 'hora' : 'horas'}`;
	}
	if (dayGap === 1) return `ayer ${limaTime(iso)}`;
	if (dayGap < 7) return `hace ${dayGap} días`;
	return formatDay(limaKey(iso));
}

const weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** `2026-12-26` → «sábado 26 de diciembre de 2026». */
export function formatLongDay(key: string): string {
	const [y, m, d] = key.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));
	return `${weekdays[date.getUTCDay()]} ${d} de ${months[m - 1]} de ${y}`;
}

// ── Productos ───────────────────────────────────────────────────────────────

export interface ItemGroup {
	key: string;
	name: string;
	lines: QuoteItem[];
	totalCents: number;
}

/** Junta las líneas del mismo producto (family_slug) manteniendo el orden de la primera aparición. */
export function groupItems(items: readonly QuoteItem[]): ItemGroup[] {
	const groups = new Map<string, ItemGroup>();
	for (const item of items) {
		const group = groups.get(item.familySlug) ?? { key: item.familySlug, name: item.familyName, lines: [], totalCents: 0 };
		group.lines.push(item);
		group.totalCents += item.totalCents;
		groups.set(item.familySlug, group);
	}
	return [...groups.values()];
}

/** Código que se lee en el producto: el de la opción (color o modelo) y, si no, el del producto. */
export const itemCode = (item: QuoteItem) => item.variantSku ?? item.familySku;

/** Unidad tal como se vende: «Paquete (100 unidades)», si la hay; si no, la unidad de venta. */
export function unitText(item: QuoteItem): string {
	const raw = item.presentationLabel ?? item.unitLabel;
	return raw === '' ? '' : raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

/** Cantidad de piezas pedidas en toda la cotización (para «3 productos»). */
export function productCount(quote: Pick<Quote, 'items'>): number {
	return groupItems(quote.items).length;
}

export const productCountText = (count: number) => `${count} ${count === 1 ? 'producto' : 'productos'}`;

// ── Cliente y entrega ───────────────────────────────────────────────────────

export const quoteWhatsappUrl = (phone: string, code: string, name: string) =>
	`https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(`Hola ${name}, le escribimos de Expresiones Eternas sobre su cotización ${code}.`)}`;
export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const mapUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

// ── Base de datos ───────────────────────────────────────────────────────────

const columns = 'id, code, created_at, status, status_note, status_changed_at, customer, delivery, items, subtotal_cents, shipping_cents, total_cents';

function fail(action: string, error: DbError): never {
	throw new OpsError(humanError(error, action), error.code === '42501' ? 'forbidden' : 'other', error.code ?? '');
}

/** Una página de cotizaciones (50), de la más nueva a la más antigua. */
export async function loadQuotes(db: OpsDb, filter: QuoteFilter, offset = 0): Promise<{ quotes: Quote[]; hasMore: boolean }> {
	let query = db.from('quotes').select(columns);
	if (filter !== 'todas') query = query.eq('status', filter);
	const { data, error } = await query.order('created_at', { ascending: false }).range(offset, offset + PAGE_SIZE - 1);
	if (error) fail('leer las cotizaciones', error);
	return { quotes: parseQuotes(data ?? []), hasMore: (data ?? []).length >= PAGE_SIZE };
}

/** Cuántas hay en cada estado (lectura liviana: solo el estado). */
export async function loadQuoteCounts(db: OpsDb): Promise<Record<QuoteFilter, number>> {
	const { data, error } = await db.from('quotes').select('status').order('created_at', { ascending: false }).limit(5000);
	if (error) fail('contar las cotizaciones', error);
	return countByStatus((data ?? []).map((row) => str(obj(row)['status'])));
}

/** Busca por código exacto (ya normalizado). `null` si no existe. */
export async function findQuoteByCode(db: OpsDb, code: string): Promise<Quote | null> {
	const { data, error } = await db.from('quotes').select(columns).eq('code', code).limit(1);
	if (error) fail('buscar la cotización', error);
	return parseQuotes(data ?? [])[0] ?? null;
}

/** Cambia el estado y la nota; la base solo deja actualizar esas tres columnas. */
export async function saveQuoteStatus(db: OpsDb, id: string, status: QuoteStatus, note: string, now: Date = new Date()): Promise<Quote> {
	const problem = validateNote(note);
	if (problem) throw new OpsError(problem, 'other');
	const { data, error } = await db
		.from('quotes')
		.update({ status, status_note: note.trim() === '' ? null : note.trim(), status_changed_at: now.toISOString() })
		.eq('id', id)
		.select(columns);
	if (error) fail('guardar el estado', error);
	const [saved] = parseQuotes(data ?? []);
	if (!saved) throw new OpsError('No se pudo guardar el estado. Vuelve a entrar con tu código e inténtalo de nuevo.', 'forbidden');
	return saved;
}

import { contentSections } from './settings.ts';
import { weekdayNames } from './schedule.ts';
import { OpsError, type OpsDb } from './ops.ts';

/** Fila de `admin_audit_logs` (un disparador por fila modificada). */
export interface AuditRow {
	id: number;
	occurredAt: string;
	actorId: string | null;
	table: string;
	rowId: string;
	action: 'insert' | 'update' | 'delete';
	before: Record<string, unknown> | null;
	after: Record<string, unknown> | null;
}

export type AuditKind = 'product' | 'content' | 'delivery' | 'other';
export type AuditAction = 'create' | 'update' | 'delete';

/** Una acción del administrador = todas las filas de la misma transacción. */
export interface AuditEntry {
	key: string;
	action: AuditAction;
	kind: AuditKind;
	label: string;
	actor: string;
	occurredAt: Date;
	sections: string[];
	rows: AuditRow[];
}

const rec = (value: unknown): Record<string, unknown> | null =>
	value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

export function parseAuditRows(rows: readonly unknown[]): AuditRow[] {
	return rows.flatMap((raw) => {
		const row = rec(raw);
		if (!row) return [];
		const action = String(row['action'] ?? '');
		if (action !== 'insert' && action !== 'update' && action !== 'delete') return [];
		return [
			{
				id: Number(row['id'] ?? 0),
				occurredAt: String(row['occurred_at'] ?? ''),
				actorId: typeof row['actor_id'] === 'string' ? row['actor_id'] : null,
				table: String(row['table_name'] ?? ''),
				rowId: String(row['row_id'] ?? ''),
				action,
				before: rec(row['before_data']),
				after: rec(row['after_data'])
			}
		];
	});
}

/** Filas por página; cada página se descarta de su última transacción parcial. */
export const auditRowLimit = 300;
/** Obsoleto: ya no se recorta el número de acciones (se pagina por filas). */
export const auditActionLimit = 100;

export interface AuditPage {
	rows: AuditRow[];
	/** `true` si probablemente hay filas más antiguas. */
	hasMore: boolean;
	/** `occurred_at` más antiguo de las filas devueltas: pásalo como `before` para pedir la página siguiente. */
	before: string | null;
}

const auditColumns = 'id, occurred_at, actor_id, table_name, row_id, action, before_data, after_data';

/**
 * Una página de `admin_audit_logs`, de la más reciente a la más antigua (orden por fecha y por `id`,
 * que es único). `before` es el `occurred_at` de la fila más antigua ya cargada. Si la página llega
 * llena, se quitan las filas del instante más antiguo para no partir una misma acción entre páginas
 * (esas filas vuelven en la página siguiente, porque `before` es estrictamente menor).
 */
export async function loadAuditPage(db: OpsDb, options: { before?: string | null; limit?: number } = {}): Promise<AuditPage> {
	const limit = options.limit ?? auditRowLimit;
	let query = db.from('admin_audit_logs').select(auditColumns);
	if (options.before) query = query.lt('occurred_at', options.before);
	const { data, error } = await query.order('occurred_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
	if (error) throw new OpsError(error.message, 'other');
	const raw = parseAuditRows(data ?? []);
	const full = (data ?? []).length >= limit;
	let rows = raw;
	if (full && raw.length > 0) {
		const oldest = raw[raw.length - 1].occurredAt;
		const trimmed = raw.filter((row) => row.occurredAt !== oldest);
		if (trimmed.length > 0) {
			rows = trimmed;
		} else {
			// Todo el lote pertenece al mismo instante. Completarlo por id antes
			// de avanzar la fecha para no perder ni dividir una operación grande.
			let lastId = raw[raw.length - 1].id;
			while (true) {
				const sameTime = db.from('admin_audit_logs').select(auditColumns).eq('occurred_at', oldest);
				const extra = await sameTime.lt('id', lastId).order('id', { ascending: false }).limit(limit);
				if (extra.error) throw new OpsError(extra.error.message, 'other');
				const next = parseAuditRows(extra.data ?? []);
				if (next.length === 0) break;
				if (next[0].id >= lastId) throw new OpsError('No se pudo continuar el historial.', 'other');
				rows.push(...next);
				if (next.length < limit) break;
				lastId = next[next.length - 1].id;
			}
		}
	}
	return { rows, hasMore: full, before: rows.length > 0 ? rows[rows.length - 1].occurredAt : null };
}

export async function loadAuditRows(db: OpsDb, options: { before?: string | null; limit?: number } = {}): Promise<AuditRow[]> {
	return (await loadAuditPage(db, options)).rows;
}

/** Une páginas ya cargadas sin repetir filas (por `id`) y las deja ordenadas de la más reciente a la más antigua. */
export function mergeAuditRows(current: readonly AuditRow[], next: readonly AuditRow[]): AuditRow[] {
	const seen = new Set<number>();
	return [...current, ...next]
		.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)))
		.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || b.id - a.id);
}

const ignoredKeys = new Set(['updated_at', 'updated_by', 'created_at', 'created_by', 'id', 'updatedAt']);

const familyGroups: Record<string, string> = {
	name: 'datos del producto',
	slug: 'datos del producto',
	description: 'datos del producto',
	sku: 'datos del producto',
	sale_unit: 'datos del producto',
	category_id: 'datos del producto',
	kind: 'datos del producto',
	tags: 'datos del producto',
	attributes: 'datos del producto',
	base_price: 'precio y disponibilidad',
	starting_at: 'precio y disponibilidad',
	price_is_reference: 'precio y disponibilidad',
	stock_count: 'precio y disponibilidad',
	stock_status: 'precio y disponibilidad',
	prep_days: 'precio y disponibilidad',
	production_points: 'precio y disponibilidad',
	cover_path: 'imagen',
	cover_thumb_path: 'imagen',
	cover_detail_path: 'imagen',
	active: 'publicación',
	featured: 'publicación',
	sort_order: 'orden'
};

const settingsGroups: Record<string, string> = {
	texts: 'portada y textos',
	whatsappNumber: 'contacto',
	pickupLocation: 'ubicación',
	checkoutFields: 'formulario'
};

const availabilityGroups: Record<string, string> = {
	deliveryWeekdays: 'días de entrega',
	pickupTimeSlots: 'días de entrega',
	pickupTimeSlotsByWeekday: 'días de entrega',
	shalomCost: 'costo de transporte',
	weeklyCapacityPoints: 'capacidad',
	horizonDays: 'calendario',
	timezone: 'calendario',
	overridesByDate: 'excepciones'
};

const sectionOrder = ['datos del producto', 'precio y disponibilidad', 'imagen', 'publicación', 'orden', 'variantes o precios', 'portada y textos', 'contacto', 'ubicación', 'formulario', 'días de entrega', 'costo de transporte', 'capacidad', 'calendario', 'excepciones'];

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Claves cuyo valor cambió entre `before` y `after` (sin marcas de auditoría). */
export function changedKeys(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
	const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
	return [...keys].filter((key) => !ignoredKeys.has(key) && !same(before?.[key], after?.[key]));
}

function rowSections(row: AuditRow): string[] {
	if (row.action !== 'update') return [];
	const keys = changedKeys(row.before, row.after);
	if (row.table === 'families') return keys.map((key) => familyGroups[key]).filter(Boolean);
	if (['variants', 'family_price_tiers', 'variant_price_tiers', 'family_presentations'].includes(row.table)) return keys.length > 0 ? ['variantes o precios'] : [];
	if (row.table === 'site_settings') return keys.flatMap((key) => settingsGroups[key] ?? []).concat(keys.includes('data') ? dataSections(row, settingsGroups) : []);
	if (row.table === 'availability') return dataSections(row, availabilityGroups);
	return [];
}

/** `site_settings` y `availability` guardan todo en `data`: se comparan sus claves internas. */
function dataSections(row: AuditRow, groups: Record<string, string>): string[] {
	const before = rec(row.before?.['data']);
	const after = rec(row.after?.['data']);
	return changedKeys(before, after).flatMap((key) => groups[key] ?? []);
}

export function kindOf(table: string): AuditKind {
	if (['families', 'variants', 'family_price_tiers', 'variant_price_tiers', 'family_presentations', 'categories'].includes(table)) return 'product';
	if (table === 'site_settings') return 'content';
	if (table === 'availability') return 'delivery';
	return 'other';
}

export const kindLabels: Record<AuditKind, string> = {
	product: 'Producto del catálogo',
	content: 'Contenido de la tienda',
	delivery: 'Fechas de entrega',
	other: 'Configuración'
};

/**
 * Agrupa las filas por transacción (mismo autor y mismo instante) en acciones legibles:
 * «Actualizó ALAMBRE FLORAL», con las secciones que cambiaron.
 */
export function buildEntries(rows: readonly AuditRow[], options: { familyNames: ReadonlyMap<string, string>; currentUserId: string | null; currentEmail: string; limit?: number }): AuditEntry[] {
	const names = new Map(options.familyNames);
	for (const row of rows) {
		if (row.table === 'families') {
			const name = row.after?.['name'] ?? row.before?.['name'];
			if (typeof name === 'string') names.set(row.rowId, name);
		}
	}
	const groups = new Map<string, AuditRow[]>();
	for (const row of rows) {
		const key = `${row.actorId ?? ''}|${row.occurredAt}`;
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	const entries: AuditEntry[] = [];
	for (const [key, group] of groups) {
		const kinds = new Set(group.map((row) => kindOf(row.table)));
		const kind: AuditKind = kinds.has('product') ? 'product' : kinds.has('content') ? 'content' : kinds.has('delivery') ? 'delivery' : 'other';
		const familyRows = group.filter((row) => row.table === 'families');
		const ownerIds = new Set(
			group
				.filter((row) => kindOf(row.table) === 'product')
				.map((row) => (row.table === 'families' ? row.rowId : String((row.after ?? row.before)?.['family_id'] ?? '')))
				.filter((id) => id !== '')
		);
		const sections = [...new Set(group.flatMap(rowSections))].sort((a, b) => sectionOrder.indexOf(a) - sectionOrder.indexOf(b));
		let label: string = kindLabels[kind];
		if (kind === 'product') {
			if (ownerIds.size === 1) label = names.get([...ownerIds][0]) ?? (options.familyNames.size > 0 ? 'Producto eliminado' : kindLabels.product);
			else if (ownerIds.size > 1) label = 'Orden del catálogo';
		}
		const created = familyRows.some((row) => row.action === 'insert');
		const deleted = familyRows.some((row) => row.action === 'delete');
		const first = group[0];
		entries.push({
			key,
			action: created ? 'create' : deleted ? 'delete' : 'update',
			kind,
			label,
			actor: first.actorId !== null && first.actorId === options.currentUserId && options.currentEmail !== '' ? options.currentEmail : 'Administrador',
			occurredAt: new Date(first.occurredAt),
			sections,
			rows: group
		});
	}
	return options.limit === undefined ? entries : entries.slice(0, options.limit);
}

export const actionLabels: Record<AuditAction, string> = { create: 'Creó', update: 'Actualizó', delete: 'Eliminó' };

export const auditTimeZone = 'America/Lima';

const limaFormat = new Intl.DateTimeFormat('es-PE', { timeZone: auditTimeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const limaLongDay = new Intl.DateTimeFormat('es-PE', { timeZone: auditTimeZone, day: 'numeric', month: 'long', year: 'numeric' });

function limaParts(date: Date): Record<string, string> {
	return Object.fromEntries(limaFormat.formatToParts(date).map((part) => [part.type, part.value]));
}

/** `dd/MM/yyyy · HH:mm` siempre en la hora de Lima, sin importar la zona del dispositivo. */
export function formatAuditDate(date: Date): string {
	const p = limaParts(date);
	return `${p['day']}/${p['month']}/${p['year']} · ${p['hour']}:${p['minute']}`;
}

/** `HH:mm` en la hora de Lima (p. ej. «Actualizado a las 14:05»). */
export function formatAuditClock(date: Date): string {
	const p = limaParts(date);
	return `${p['hour']}:${p['minute']}`;
}

/** Día en Lima como `yyyy-MM-dd`. */
export function limaDayKey(date: Date): string {
	const p = limaParts(date);
	return `${p['year']}-${p['month']}-${p['day']}`;
}

/** «Hoy», «Ayer» o la fecha larga, según el día en Lima (Lima no tiene horario de verano). */
export function auditDayHeading(date: Date, now: Date = new Date()): string {
	const key = limaDayKey(date);
	if (key === limaDayKey(now)) return 'Hoy';
	if (key === limaDayKey(new Date(now.getTime() - 86_400_000))) return 'Ayer';
	return limaLongDay.format(date);
}

export interface ChangeLine {
	field: string;
	before: string;
	after: string;
	/** Si existe, se muestra solo este texto (p. ej. «Foto cambiada»), sin antes/después. */
	text?: string;
}
export interface RowDetail {
	title: string;
	action: AuditAction;
	changes: ChangeLine[];
}

const tableTitles: Record<string, string> = {
	families: 'Producto',
	variants: 'Variante',
	family_price_tiers: 'Precio por cantidad del producto',
	variant_price_tiers: 'Precio por cantidad de variante',
	family_presentations: 'Presentación',
	categories: 'Categoría',
	site_settings: 'Contenido y carrito',
	availability: 'Días de entrega'
};

const fieldLabels: Record<string, string> = {
	name: 'Nombre',
	slug: 'Enlace web',
	description: 'Descripción',
	sku: 'Código (SKU)',
	sale_unit: 'Unidad de venta',
	kind: 'Tipo',
	tags: 'Etiquetas',
	attributes: 'Características',
	base_price: 'Precio base',
	starting_at: 'Precio «desde»',
	price_is_reference: 'Precio referencial',
	stock_count: 'Cantidad en stock',
	stock_status: 'Disponibilidad',
	prep_days: 'Días de preparación',
	production_points: 'Puntos de producción',
	active: 'Publicado',
	featured: 'Destacado',
	sort_order: 'Posición',
	color_hex: 'Color',
	price: 'Precio',
	unit_price: 'Precio por unidad',
	min_qty: 'Desde (unidades)',
	shalomCost: 'Transporte por Shalom',
	'shalomCost.price': 'Transporte por Shalom',
	'shalomCost.bulkPrice': 'Transporte por Shalom, pedido grande',
	'shalomCost.bulkFrom': 'Pedido grande desde (unidades)',
	label: 'Nombre visible',
	content_quantity: 'Cantidad por paquete',
	content_unit: 'Unidad del paquete',
	whatsappNumber: 'Número de WhatsApp',
	'pickupLocation.name': 'Nombre del local de recojo',
	'pickupLocation.address': 'Dirección de recojo',
	'pickupLocation.latitude': 'Latitud del local',
	'pickupLocation.longitude': 'Longitud del local',
	pickupLocation: 'Ubicación de recojo',
	checkoutFields: 'Campos del formulario',
	deliveryWeekdays: 'Días de entrega',
	pickupTimeSlots: 'Horarios de recojo',
	pickupTimeSlotsByWeekday: 'Horarios de recojo por día',
	weeklyCapacityPoints: 'Capacidad semanal',
	horizonDays: 'Días visibles en el calendario',
	timezone: 'Zona horaria',
	overridesByDate: 'Excepciones por fecha'
};

const photoKeys = new Set(['cover_path', 'cover_thumb_path', 'cover_detail_path', 'image_path', 'thumb_path', 'detail_path']);
const hiddenKeys = new Set(['key']);
const priceKeys = new Set(['base_price', 'price', 'unit_price', 'bulkPrice']);
const stockLabels: Record<string, string> = { in_stock: 'Disponible', low_stock: 'Pocas unidades', out_of_stock: 'Agotado', made_to_order: 'Bajo pedido', check_availability: 'Consultar disponibilidad' };
const kindValueLabels: Record<string, string> = { material: 'Material', bouquet: 'Ramo', gift: 'Regalo' };
const scopeNames: Record<string, string> = { pickup: 'recojo', shalom: 'Shalom' };

const textLabels: ReadonlyMap<string, string> = new Map(contentSections.flatMap((section) => section.fields.map((item) => [item.key, `${section.title} · ${item.label}`] as const)));

const isIdKey = (key: string) => key === 'id' || /(^|\.)[a-z_]*_id$/.test(key) || /Id$/.test(key);

/** Etiqueta en español de un campo (`base_price` → «Precio base»); lo desconocido es «Otro dato». */
export function fieldLabel(path: string): string {
	if (path.startsWith('texts.')) return textLabels.get(path.slice(6)) ?? 'Texto de la tienda';
	if (fieldLabels[path]) return fieldLabels[path];
	const [head, ...rest] = path.split('.');
	if (fieldLabels[head]) {
		const scope = rest.length > 0 ? scopeNames[rest[0]] : undefined;
		return scope ? `${fieldLabels[head]} (${scope})` : fieldLabels[head];
	}
	return 'Otro dato';
}

const money = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trim = (text: string) => (text.length > 140 ? `${text.slice(0, 137)}…` : text);

/** Valor legible: S/ con 2 decimales, Sí/No, listas separadas por comas, fechas en Lima. */
export function formatAuditValue(key: string, value: unknown): string {
	if (value === null || value === undefined || value === '') return '(vacío)';
	const leaf = key.split('.').pop() ?? key;
	if (typeof value === 'boolean') return value ? 'Sí' : 'No';
	if (typeof value === 'number') {
		if (priceKeys.has(leaf)) return `S/ ${money.format(value)}`;
		return new Intl.NumberFormat('es-PE', { maximumFractionDigits: 6 }).format(value);
	}
	if (typeof value === 'string') {
		if (leaf === 'stock_status') return stockLabels[value] ?? value;
		if (leaf === 'kind') return kindValueLabels[value] ?? value;
		if (/^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value))) return formatAuditDate(new Date(value));
		const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
		if (day) return `${day[3]}/${day[2]}/${day[1]}`;
		return trim(value);
	}
	if (Array.isArray(value)) {
		if (value.length === 0) return '(vacío)';
		if (value.every((item) => item === null || typeof item !== 'object')) {
			const days = key.startsWith('deliveryWeekdays');
			return trim(value.map((item) => (days && typeof item === 'number' && weekdayNames[item] ? weekdayNames[item] : formatAuditValue(leaf, item))).join(', '));
		}
		return `${value.length} ${value.length === 1 ? 'elemento' : 'elementos'}`;
	}
	const size = Object.keys(value as object).length;
	return size === 0 ? '(vacío)' : `${size} ${size === 1 ? 'dato' : 'datos'}`;
}

/** Aplana objetos anidados (`texts.home.title`) hasta dos niveles para comparar antes y después. */
function flatten(value: Record<string, unknown> | null, prefix = '', depth = 0): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(value ?? {})) {
		const path = prefix === '' ? key : `${prefix}.${key}`;
		const nested = rec(item);
		if (nested && depth < 1 && Object.keys(nested).length > 0) Object.assign(out, flatten(nested, path, depth + 1));
		else out[path] = item;
	}
	return out;
}

/** Detalle «antes → después» de cada fila de la acción (solo lo que cambió), con nombres y valores legibles. */
export function detailOf(entry: AuditEntry): RowDetail[] {
	return entry.rows.map((row) => {
		const isData = row.table === 'site_settings' || row.table === 'availability';
		const before = flatten(isData ? rec(row.before?.['data']) : row.before);
		const after = flatten(isData ? rec(row.after?.['data']) : row.after);
		const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !ignoredKeys.has(key) && !same(before[key], after[key]));
		const name = String((row.after ?? row.before)?.['name'] ?? '');
		const changes: ChangeLine[] = [];
		let photo = false;
		for (const key of keys) {
			if (photoKeys.has(key)) {
				if (!photo) changes.push({ field: 'Foto', before: '', after: '', text: 'Foto cambiada' });
				photo = true;
			} else if (key === 'category_id') changes.push({ field: 'Categoría', before: '', after: '', text: 'Categoría cambiada' });
			else if (isIdKey(key) || hiddenKeys.has(key)) continue;
			else changes.push({ field: fieldLabel(key), before: formatAuditValue(key, before[key]), after: formatAuditValue(key, after[key]) });
		}
		return {
			title: `${tableTitles[row.table] ?? 'Otro cambio'}${name !== '' ? ` · ${name}` : ''}`,
			action: row.action === 'insert' ? 'create' : row.action === 'delete' ? 'delete' : 'update',
			changes: row.action === 'update' ? changes : []
		};
	});
}

export type AuditFilter = 'all' | AuditKind;
export const filterLabels: readonly { key: AuditFilter; label: string }[] = [
	{ key: 'all', label: 'Todo' },
	{ key: 'product', label: 'Productos' },
	{ key: 'content', label: 'Contenido y carrito' },
	{ key: 'delivery', label: 'Entrega' }
];

export function filterEntries(entries: readonly AuditEntry[], filter: AuditFilter): AuditEntry[] {
	return filter === 'all' ? [...entries] : entries.filter((entry) => entry.kind === filter);
}

/** Cuántas acciones hay por filtro (para mostrarlo en los botones). */
export function countByFilter(entries: readonly AuditEntry[]): Record<AuditFilter, number> {
	return {
		all: entries.length,
		product: entries.filter((entry) => entry.kind === 'product').length,
		content: entries.filter((entry) => entry.kind === 'content').length,
		delivery: entries.filter((entry) => entry.kind === 'delivery').length,
		other: entries.filter((entry) => entry.kind === 'other').length
	};
}

import { fetchAll, type OpsDb } from './ops.ts';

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

/** Máximo de filas que se leen; se muestran como mucho 100 acciones. */
export const auditRowLimit = 300;
export const auditActionLimit = 100;

export async function loadAuditRows(db: OpsDb): Promise<AuditRow[]> {
	const rows = await fetchAll(
		() =>
			db
				.from('admin_audit_logs')
				.select('id, occurred_at, actor_id, table_name, row_id, action, before_data, after_data')
				.order('occurred_at', { ascending: false })
				.order('id', { ascending: false }),
		auditRowLimit,
		1
	);
	return parseAuditRows(rows);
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
	weeklyCapacityPoints: 'capacidad',
	horizonDays: 'calendario',
	timezone: 'calendario',
	overridesByDate: 'excepciones'
};

const sectionOrder = ['datos del producto', 'precio y disponibilidad', 'imagen', 'publicación', 'orden', 'variantes o precios', 'portada y textos', 'contacto', 'ubicación', 'formulario', 'días de entrega', 'capacidad', 'calendario', 'excepciones'];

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
export function buildEntries(rows: readonly AuditRow[], options: { familyNames: ReadonlyMap<string, string>; currentUserId: string | null; currentEmail: string }): AuditEntry[] {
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
			if (ownerIds.size === 1) label = names.get([...ownerIds][0]) ?? kindLabels.product;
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
	return entries.slice(0, auditActionLimit);
}

export const actionLabels: Record<AuditAction, string> = { create: 'Creó', update: 'Actualizó', delete: 'Eliminó' };

/** `dd/MM/yyyy · HH:mm` en la hora local. */
export function formatAuditDate(date: Date): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${p(date.getDate())}/${p(date.getMonth() + 1)}/${date.getFullYear()} · ${p(date.getHours())}:${p(date.getMinutes())}`;
}

export interface ChangeLine {
	field: string;
	before: string;
	after: string;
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

function show(value: unknown): string {
	if (value === null || value === undefined || value === '') return '—';
	if (typeof value === 'string') return value.length > 140 ? `${value.slice(0, 137)}…` : value;
	const text = JSON.stringify(value);
	return text.length > 140 ? `${text.slice(0, 137)}…` : text;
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

/** Detalle «antes → después» de cada fila de la acción (solo lo que cambió). */
export function detailOf(entry: AuditEntry): RowDetail[] {
	return entry.rows.map((row) => {
		const isData = row.table === 'site_settings' || row.table === 'availability';
		const before = flatten(isData ? rec(row.before?.['data']) : row.before);
		const after = flatten(isData ? rec(row.after?.['data']) : row.after);
		const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !ignoredKeys.has(key) && !same(before[key], after[key]));
		const name = String((row.after ?? row.before)?.['name'] ?? '');
		return {
			title: `${tableTitles[row.table] ?? row.table}${name !== '' ? ` · ${name}` : ''}`,
			action: row.action === 'insert' ? 'create' : row.action === 'delete' ? 'delete' : 'update',
			changes: row.action === 'update' ? keys.map((key) => ({ field: key, before: show(before[key]), after: show(after[key]) })) : []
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

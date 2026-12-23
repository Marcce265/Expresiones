import { resolveCategory } from '#lib/catalog/adapter.ts';
import type { DbError, DbResult } from './data.ts';
import { humanError, technicalDetail } from './errors.ts';
import { normalizeSearch } from './search.ts';
import { moduleLabels, type RawCategory } from './types.ts';

/** Categorías de la dueña: nombre de 1 a 60 caracteres, sin los signos < > { }. */
export const CATEGORY_NAME_MAX = 60;
const SLUG_MAX = 40;
const SORT_STEP = 10;
const SORT_LIMIT = 1_000_000;

/** Texto para comparar nombres: sin tildes, sin mayúsculas y con los espacios juntos. */
export function normalizeName(name: string): string {
	return normalizeSearch(name.normalize('NFC')).replace(/\s+/g, ' ').trim();
}

/** Mensaje de error del nombre, o `null` si es válido. `others` son los nombres de las demás categorías. */
export function validateCategoryName(name: string, others: readonly string[]): string | null {
	const clean = name.replace(/\s+/g, ' ').trim();
	if (clean === '') return 'Escribe el nombre de la categoría.';
	if (clean.length > CATEGORY_NAME_MAX) return `El nombre puede tener hasta ${CATEGORY_NAME_MAX} letras.`;
	if (/[<>{}]/.test(clean)) return 'El nombre no puede llevar los signos < > { }.';
	const key = normalizeName(clean);
	if (others.some((other) => normalizeName(other) === key)) return 'Ya tienes una categoría con ese nombre. Escribe otro.';
	return null;
}

/** «Cajas de regalo» → `cajas-de-regalo`: minúsculas, sin tildes, espacios a guion (2 a 40 caracteres). */
export function slugify(name: string): string {
	const base = name
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, SLUG_MAX)
		.replace(/-+$/g, '');
	if (base.length >= 2) return base;
	return base === '' ? 'categoria' : `categoria-${base}`;
}

/** Slug que no choca con ninguno de `taken`: añade -2, -3… sin pasar de 40 caracteres. */
export function uniqueSlug(name: string, taken: Iterable<string>): string {
	const used = new Set(taken);
	const base = slugify(name);
	if (!used.has(base)) return base;
	for (let n = 2; ; n += 1) {
		const suffix = `-${n}`;
		const candidate = `${base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/g, '')}${suffix}`;
		if (!used.has(candidate)) return candidate;
	}
}

/** Una pestaña del catálogo o una opción del editor: sale de la tabla de categorías. */
export interface CategoryTab {
	slug: string;
	name: string;
	active: boolean;
}

/** Pestañas del catálogo y opciones del editor: por su orden y con las ocultas al final. */
export function categoryTabs(categories: readonly RawCategory[]): CategoryTab[] {
	return sortedCategories(categories, true).map((item) => ({ slug: item.slug, name: item.name, active: item.active }));
}

/** Visibles primero (por su orden) y las ocultas al final. */
export function sortedCategories(categories: readonly RawCategory[], hiddenLast = false): RawCategory[] {
	const byOrder = (a: RawCategory, b: RawCategory) => a.sort_order - b.sort_order || (normalizeName(a.name) < normalizeName(b.name) ? -1 : 1);
	const list = [...categories].sort(byOrder);
	return hiddenLast ? [...list.filter((item) => item.active), ...list.filter((item) => !item.active)] : list;
}

/** Slug de la categoría de un producto: su `category_id`; si no hay, la regla antigua por `attributes.module`. */
export function familyCategorySlug(
	family: { category_id?: string | null; kind: string; attributes: Record<string, unknown> | null },
	categories: readonly RawCategory[]
): string {
	const found = family.category_id ? categories.find((item) => item.id === family.category_id) : undefined;
	return found ? found.slug : resolveCategory(family.kind, family.attributes);
}

/** Nombre a mostrar de una categoría por su slug (respaldo: etiquetas conocidas). */
export function categoryName(slug: string, categories: readonly RawCategory[]): string {
	return categories.find((item) => item.slug === slug)?.name ?? moduleLabels[slug] ?? slug.replace(/[_-]/g, ' ');
}

/** Cuántos productos (también los ocultos) tiene cada categoría, por slug. */
export function productCounts(
	families: readonly { category_id?: string | null; kind: string; attributes: Record<string, unknown> | null }[],
	categories: readonly RawCategory[]
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const family of families) {
		const slug = familyCategorySlug(family, categories);
		counts.set(slug, (counts.get(slug) ?? 0) + 1);
	}
	return counts;
}

export const lastVisibleMessage = 'Debe quedar al menos una categoría visible en la tienda.';
export const hasProductsMessage = 'Mueve o elimina sus productos primero.';

/** `true` si se puede ocultar (o eliminar) esta categoría sin dejar la tienda sin ninguna visible. */
export function canHide(categories: readonly RawCategory[], id: string, activeCounts: ReadonlyMap<string, number>): boolean {
	const target = categories.find((item) => item.id === id);
	if (!target || !target.active) return true;
	// Una categoría vacía no genera pestaña en la tienda. Si el catálogo ya está
	// vacío, permitir ordenar las categorías sin quitar la última activa.
	const hasProducts = (item: RawCategory) => (activeCounts.get(item.slug) ?? 0) > 0;
	return categories.some((item) =>
		item.id !== id && item.active && (!hasProducts(target) || hasProducts(item))
	);
}

/** Aviso antes de ocultar una categoría con productos, o `null` si no tiene. */
export function hideWarning(products: number): string | null {
	if (products <= 0) return null;
	return products === 1 ? 'Su 1 producto dejará de verse en la tienda.' : `Sus ${products} productos dejarán de verse en la tienda.`;
}

/**
 * Cambios de `sort_order` al mover la categoría `index` una posición (`delta`). Si los números son
 * distintos entre sí solo intercambia los de las dos vecinas; si hay repetidos vuelve a numerar todas.
 */
export function moveCategory(sorted: readonly RawCategory[], index: number, delta: -1 | 1): { id: string; sort_order: number }[] {
	const target = index + delta;
	if (index < 0 || target < 0 || target >= sorted.length || index >= sorted.length) return [];
	const orders = sorted.map((item) => item.sort_order);
	if (new Set(orders).size === orders.length) {
		return [
			{ id: sorted[index].id, sort_order: sorted[target].sort_order },
			{ id: sorted[target].id, sort_order: sorted[index].sort_order }
		];
	}
	const next = [...sorted];
	[next[index], next[target]] = [next[target], next[index]];
	return next
		.map((item, position) => ({ id: item.id, sort_order: (position + 1) * SORT_STEP }))
		.filter((change) => sorted.find((item) => item.id === change.id)?.sort_order !== change.sort_order);
}

/** Orden de una categoría nueva: al final. */
export function nextSortOrder(categories: readonly RawCategory[]): number {
	const top = categories.reduce((max, item) => Math.max(max, item.sort_order), 0);
	return Math.min(SORT_LIMIT, top + SORT_STEP);
}

// ── Base de datos ───────────────────────────────────────────────────────────

type Rows = PromiseLike<DbResult<unknown[]>>;
/** Subconjunto de `SupabaseClient` que usan las categorías (permite simularlo). */
export interface CategoryDb {
	from(table: string): {
		insert(values: Record<string, unknown>): { select(columns: string): Rows };
		update(values: Record<string, unknown>): { eq(column: string, value: unknown): { select(columns: string): Rows } };
		delete(): { eq(column: string, value: unknown): { select(columns: string): Rows } };
	};
}

const COLUMNS = 'id, slug, name, kind, description, active, sort_order, cover_path, updated_at';

export class CategoryError extends Error {
	constructor(
		message: string,
		readonly kind: 'has-products' | 'forbidden' | 'other',
		readonly detail: string = ''
	) {
		super(message);
	}
}

function fail(action: string, error: DbError): never {
	if (error.code === '23503') throw new CategoryError(hasProductsMessage, 'has-products', technicalDetail(error));
	throw new CategoryError(humanError(error, action), error.code === '42501' ? 'forbidden' : 'other', technicalDetail(error));
}

const noRows = (action: string) =>
	new CategoryError(`No se pudo ${action}: tu cuenta no tiene permiso para hacerlo. Si debería tenerlo, cierra sesión y vuelve a entrar.`, 'forbidden');

function first(data: unknown[] | null, action: string): RawCategory {
	const row = (data ?? [])[0] as RawCategory | undefined;
	if (!row) throw noRows(action);
	return row;
}

/** Crea una categoría: solo hace falta el nombre; el identificador se genera solo. */
async function findCategory(db: CategoryDb, slug: string, name: string): Promise<RawCategory | null> {
	try {
		const { data } = await (db as unknown as { from(table: string): { select(columns: string): { eq(column: string, value: string): Rows } } }).from('categories').select(COLUMNS).eq('slug', slug);
		return ((data ?? []) as RawCategory[]).find((item) => item.slug === slug && item.name === name) ?? null;
	} catch {
		return null;
	}
}

export async function createCategory(db: CategoryDb, name: string, existing: readonly RawCategory[]): Promise<RawCategory> {
	const clean = name.replace(/\s+/g, ' ').trim();
	const slug = uniqueSlug(clean, existing.map((item) => item.slug));
	const { data, error } = await db
		.from('categories')
		.insert({
			slug,
			name: clean,
			kind: 'material',
			description: '',
			active: true,
			sort_order: nextSortOrder(existing)
		})
		.select(COLUMNS);
	// Con mala señal el envío puede llegar dos veces: si ya está, con ese nombre, es la que se acaba de crear.
	const created = error?.code === '23505' ? await findCategory(db, slug, clean) : null;
	if (created) return created;
	if (error) fail('crear la categoría', error);
	return first(data, 'crear la categoría');
}

export async function updateCategory(db: CategoryDb, id: string, values: { name?: string; active?: boolean; sort_order?: number }, action = 'guardar la categoría'): Promise<RawCategory> {
	const { data, error } = await db.from('categories').update(values).eq('id', id).select(COLUMNS);
	if (error) fail(action, error);
	return first(data, action);
}

export async function deleteCategory(db: CategoryDb, id: string): Promise<void> {
	const { data, error } = await db.from('categories').delete().eq('id', id).select('id');
	if (error) fail('eliminar la categoría', error);
	if ((data ?? []).length === 0) throw noRows('eliminar la categoría');
}

import { fetchAll, type OpsDb } from './ops.ts';
import { adaptSnapshot } from '#lib/catalog/adapter.ts';
import type { CatalogProduct, StorefrontCatalog, StorefrontSnapshot } from '#lib/catalog/types.ts';
import { familyCategorySlug } from './categories.ts';
import type { AdminRaw } from './types.ts';
import type { SavePayload } from './form.ts';
import { errorKind, humanError, technicalDetail } from './errors.ts';

/** Subconjunto de `SupabaseClient` que usa el panel (permite simularlo en pruebas). */
export interface DbError {
	code?: string;
	message: string;
	details?: string | null;
}
export interface DbResult<T> {
	data: T | null;
	error: DbError | null;
}
export interface AdminDb {
	from(table: string): {
		select(columns: string): PromiseLike<DbResult<unknown[]>>;
	};
	rpc(name: string, args: Record<string, unknown>): PromiseLike<DbResult<unknown>>;
}

async function rows<T>(db: OpsDb, table: string): Promise<T[]> {
	return (await fetchAll(() => db.from(table).select('*').order('id'))) as T[];
}

/** Lee todo el catálogo (también lo oculto): las políticas RLS dejan leer todo a un administrador. */
export async function loadAdminRaw(db: OpsDb): Promise<AdminRaw> {
	const [categories, families, variants, familyPriceTiers, variantPriceTiers, presentations] = await Promise.all([
		rows<AdminRaw['categories'][number]>(db, 'categories'),
		rows<AdminRaw['families'][number]>(db, 'families'),
		rows<AdminRaw['variants'][number]>(db, 'variants'),
		rows<AdminRaw['familyPriceTiers'][number]>(db, 'family_price_tiers'),
		rows<AdminRaw['variantPriceTiers'][number]>(db, 'variant_price_tiers'),
		rows<AdminRaw['presentations'][number]>(db, 'family_presentations')
	]);
	return { categories, families, variants, familyPriceTiers, variantPriceTiers, presentations };
}

/** Catálogo con la misma forma que ve la tienda (para tarjetas y búsqueda), incluidos los ocultos. */
export function adminCatalog(raw: AdminRaw, supabaseUrl: string): StorefrontCatalog {
	const snapshot: StorefrontSnapshot = {
		version: 0,
		categories: [],
		families: raw.families,
		variants: raw.variants,
		familyPriceTiers: raw.familyPriceTiers,
		variantPriceTiers: raw.variantPriceTiers,
		presentations: raw.presentations,
		settings: null,
		availability: null
	};
	const catalog = adaptSnapshot(snapshot, { supabaseUrl });
	// La categoría de cada producto es la de la tabla `categories` (el adaptador de la tienda solo conoce las de siempre).
	const slugs = new Map(raw.families.map((family) => [family.slug, familyCategorySlug(family, raw.categories)]));
	return {
		...catalog,
		products: catalog.products.map((product) => ({
			...product,
			category: (slugs.get(product.id) ?? product.category) as CatalogProduct['category']
		}))
	};
}

export class AdminSaveError extends Error {
	constructor(
		message: string,
		readonly kind: 'conflict' | 'duplicate' | 'forbidden' | 'other',
		/** Texto técnico para soporte (código y mensaje original); no se muestra de entrada. */
		readonly detail: string = ''
	) {
		super(message);
	}
}

export const conflictMessage = 'Otro administrador modificó este producto. Recarga antes de guardar.';

/** `_duplicateSkuMessage`. */
export function duplicateMessage(error: DbError, slug: string, isNew: boolean): string {
	if (isNew && /identificador/i.test(error.message)) return `Ya existe un producto con el código ${slug}.`;
	const match = /lower\(sku\)\)\s*=\s*\(([^)]+)\)/i.exec(`${error.details ?? ''} ${error.message}`);
	const sku = match?.[1]?.trim();
	return `${sku ? `El código ${sku}` : 'Ese código'} ya está usado por otra opción del catálogo. Escribe un código diferente y vuelve a guardar.`;
}

export interface SaveResult {
	id: string;
	slug: string;
	updated_at: string;
}

/** Guarda un producto completo con una sola llamada atómica. */
/** Bloqueos transitorios de PostgreSQL: interbloqueo y bloqueo no disponible (`_transientSaveCodes`, sin 40001). */
export const transientSaveCodes: readonly string[] = ['40P01', '55P03'];

/**
 * Espera `promise` hasta `ms` o hasta que `signal` se cancele (botón «Dejar de esperar»).
 * No detiene la petición ya enviada: solo devuelve el control a la pantalla con un error `AbortError`/`TimeoutError`.
 */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, signal?: AbortSignal): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const fail = (name: string, message: string) => reject(Object.assign(new Error(message), { name }));
		const timer = setTimeout(() => fail('TimeoutError', 'timed out'), ms);
		const onAbort = () => fail('AbortError', 'aborted');
		if (signal?.aborted) onAbort();
		signal?.addEventListener('abort', onAbort, { once: true });
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener('abort', onAbort);
		};
		Promise.resolve(promise).then(
			(value) => (done(), resolve(value)),
			(caught) => (done(), reject(caught))
		);
	});
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Row = Record<string, unknown>;
const list = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);
const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());
const amount = (value: unknown): number | null => (value === null || value === undefined || value === '' ? null : Number(value));
/** JSON con las claves en orden: la base las devuelve en otro. */
const canonical = (value: unknown): string =>
	JSON.stringify(value, (_, item: unknown) => (item !== null && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1))) : item));
const tiersKey = (items: Row[], quantity: string, price: string): string =>
	canonical(items.map((item) => [amount(item[quantity]), amount(item[price]), text(item['label'])]).sort((a, b) => Number(a[0]) - Number(b[0])));

/** ¿Lo que hay en la base es exactamente lo que se quiso guardar? */
export function savedMatches(row: unknown, payload: SavePayload): boolean {
	const family = (row ?? {}) as Row;
	const sent = payload as Row;
	const same = (stored: Row, wanted: Row, pairs: [string, string, (value: unknown) => unknown][]) =>
		pairs.every(([column, key, read]) => !(key in wanted) || canonical(read(stored[column])) === canonical(read(wanted[key])));
	const flag = (value: unknown) => value === true;
	const json = (value: unknown) => value ?? {};
	const tags = (value: unknown) => value ?? [];
	if (text(family['slug']) !== text(sent['id'])) return false;
	if (text((family['category'] as Row | null)?.['slug']) !== text(sent['category'])) return false;
	if (!same(family, sent, [
		['name', 'name', text], ['description', 'description', (value) => value ?? ''], ['sku', 'sku', text], ['sale_unit', 'unitLabel', text], ['base_price', 'basePrice', amount],
		['price_is_reference', 'priceIsEstimate', flag], ['stock_count', 'stock', amount], ['stock_status', 'stockStatus', text], ['active', 'isActive', flag], ['featured', 'isFeatured', flag],
		['attributes', 'attributes', json], ['tags', 'tags', tags], ['cover_path', 'imageUrl', text]
	])) return false;
	if (tiersKey(list(family['family_price_tiers']), 'min_qty', 'unit_price') !== tiersKey(list(sent['priceTiers']), 'minQuantity', 'unitPrice')) return false;
	const ordered = (items: unknown) => [...list(items)].sort((a, b) => Number(a['sort_order']) - Number(b['sort_order']));
	if ('presentations' in sent) {
		const packs = ordered(family['family_presentations']);
		const wanted = list(sent['presentations']);
		if (packs.length !== wanted.length || !packs.every((pack, index) => same(pack, wanted[index]!, [
			['key', 'key', text], ['label', 'label', text], ['price', 'price', amount], ['content_quantity', 'contentQuantity', amount], ['content_unit', 'contentUnit', text], ['active', 'isActive', flag], ['sale_unit', 'saleUnit', text]
		]))) return false;
	}
	const variants = ordered(family['variants']);
	const wanted = list(sent['variants']);
	return variants.length === wanted.length && variants.every((variant, index) => {
		const other = wanted[index]!;
		return same(variant, other, [
			['slug', 'id', text], ['name', 'name', text], ['sku', 'sku', text], ['color_hex', 'colorHex', text], ['base_price', 'priceOverride', amount], ['stock_count', 'stock', amount],
			['stock_status', 'stockStatus', text], ['active', 'isActive', flag], ['attributes', 'attributes', json], ['sale_unit', 'saleUnit', text], ['image_path', 'imageUrl', text]
		]) && tiersKey(list(variant['variant_price_tiers']), 'min_qty', 'unit_price') === tiersKey(list(other['priceTiers']), 'minQuantity', 'unitPrice');
	});
}

/**
 * Con mala señal el guardado puede llegar dos veces: la primera se guarda, su respuesta se pierde y la segunda
 * choca con la primera. Se mira la base y, si ya tiene justo lo enviado, no es un error.
 */
async function alreadySaved(db: AdminDb, payload: SavePayload): Promise<SaveResult | null> {
	try {
		const query = db.from('families').select('*,category:categories(slug),family_price_tiers(*),family_presentations(*),variants(*,variant_price_tiers(*))') as unknown as {
			eq(column: string, value: string): PromiseLike<DbResult<unknown[]>>;
		};
		const { data } = await query.eq('slug', String(payload.id));
		const row = list(data).find((item) => savedMatches(item, payload));
		return row ? { id: text(row['id']), slug: text(row['slug']), updated_at: text(row['updated_at']) } : null;
	} catch {
		return null;
	}
}

/**
 * `_retryTransientSave`: hasta 3 intentos; un guardado normal es una sola llamada. Espera 120 y 240 ms ante un
 * bloqueo de la base, y 700 y 1400 ms si se cortó la señal.
 */
export async function saveFamily(
	db: AdminDb,
	payload: SavePayload,
	sleep: (ms: number) => Promise<void> = wait
): Promise<SaveResult | null> {
	let attempt = 0;
	let result = await db.rpc('admin_save_catalog_family', { payload });
	while (result.error && attempt < 2) {
		const locked = transientSaveCodes.includes(result.error.code ?? '');
		if (!locked && errorKind(result.error) !== 'network') break;
		await sleep(locked ? 120 << attempt : 700 * (attempt + 1));
		attempt += 1;
		result = await db.rpc('admin_save_catalog_family', { payload });
	}
	const { data, error } = result;
	if (error) {
		if (error.code === '40001' || error.code === '23505') {
			const saved = await alreadySaved(db, payload);
			if (saved) return saved;
		}
		if (error.code === '40001') throw new AdminSaveError(conflictMessage, 'conflict', technicalDetail(error));
		if (error.code === '23505') {
			throw new AdminSaveError(duplicateMessage(error, String(payload.id ?? ''), payload.isNew === true), 'duplicate', technicalDetail(error));
		}
		if (error.code === '42501') throw new AdminSaveError(humanError(error, 'guardar el producto'), 'forbidden', technicalDetail(error));
		throw new AdminSaveError(humanError(error, 'guardar el producto'), 'other', technicalDetail(error));
	}
	const first = Array.isArray(data) ? data[0] : data;
	return (first ?? null) as SaveResult | null;
}

export async function deleteFamily(db: AdminDb, slug: string): Promise<void> {
	const { error } = await db.rpc('admin_delete_catalog_family', { family_slug: slug });
	if (error) throw new AdminSaveError(humanError(error, 'eliminar el producto'), 'other', technicalDetail(error));
}

export async function reorderFamilies(db: AdminDb, slugs: readonly string[]): Promise<void> {
	const { error } = await db.rpc('admin_reorder_families', { family_slugs: [...slugs] });
	if (error) throw new Error(error.message);
}

/**
 * Orden global tras mover un producto dentro de su módulo: los productos del módulo ocupan
 * sus mismos huecos, en el nuevo orden; el resto del catálogo no cambia de sitio.
 */
export function globalOrderAfterMove(
	globalSlugs: readonly string[],
	moduleSlugsReordered: readonly string[]
): string[] {
	const moved = new Set(moduleSlugsReordered);
	const queue = [...moduleSlugsReordered];
	return globalSlugs.map((slug) => (moved.has(slug) ? (queue.shift() as string) : slug));
}

/** Mueve un elemento de `from` a `to` (flechas y arrastre de la grilla). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
	const next = [...items];
	const [item] = next.splice(from, 1);
	next.splice(to, 0, item);
	return next;
}

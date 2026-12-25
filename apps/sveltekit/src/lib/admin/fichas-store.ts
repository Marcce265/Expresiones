/**
 * Borradores de la ficha viva: productos nuevos y cambios sin publicar, con sus fotos, guardados en
 * este equipo (IndexedDB). Nada de esto llega a la tienda hasta pulsar «Publicar».
 */
import { applyRows, newRow, rowsFromDraft, withStoredContent, type PriceRow } from './ficha.ts';
import { buildPayload, emptyDraft, nextKey, variantUnitState } from './form.ts';
import { buildPreview, type PhotoFrame } from './images.ts';
import type { ProductDraft } from './types.ts';

/** Foto elegida y todavía no subida. Es inmutable: cada encuadre crea un objeto nuevo. */
export interface LocalPhoto extends PhotoFrame {
	readonly file: File;
	readonly preview: Blob;
	readonly width: number;
	readonly height: number;
}

export interface Ficha {
	id: string;
	/** Cuenta que lo creó: otra cuenta en el mismo equipo no lo ve. */
	user: string;
	draft: ProductDraft;
	rows: PriceRow[];
	cover: LocalPhoto | null;
	/** Fotos de los colores, por identificador de color. */
	colors: Record<string, LocalPhoto>;
	/** Lo que se guardaría sin tocar nada: sirve para saber si un producto publicado tiene cambios. */
	base: string;
	created: number;
	/** Identificador con el que ya se intentó publicar: un reintento no crea un duplicado. */
	tried: { name: string; slug: string } | null;
}

const fingerprint = (draft: ProductDraft, rows: readonly PriceRow[]) => JSON.stringify(buildPayload(applyRows(draft, rows), draft.slug || 'nuevo'));

function make(user: string, id: string, draft: ProductDraft, rows: PriceRow[], cover: LocalPhoto | null, created: number): Ficha {
	return { id, user, draft, rows, cover, colors: {}, base: fingerprint(draft, rows), created, tried: null };
}

export const productFichaId = (slug: string) => `producto:${slug}`;

export function newFicha(user: string, draft: ProductDraft, cover: LocalPhoto | null = null, created = Date.now()): Ficha {
	return make(user, `nuevo:${created}-${Math.random().toString(36).slice(2, 9)}`, draft, rowsFromDraft(draft), cover, created);
}

export function fichaOf(user: string, draft: ProductDraft): Ficha {
	return make(user, productFichaId(draft.slug), draft, rowsFromDraft(draft), null, Date.now());
}

/** ¿Tiene algo que valga la pena guardar? (un producto publicado sin cambios o una ficha vacía, no). */
export function worthKeeping(ficha: Ficha): boolean {
	if (ficha.cover !== null || Object.keys(ficha.colors).length > 0) return true;
	const { draft } = ficha;
	return fingerprint(draft, ficha.rows) !== (draft.isNew ? fingerprint(emptyDraft(draft.category), [newRow()]) : ficha.base);
}

/** Las claves de las listas se numeran en cada visita: al recuperar un borrador se renuevan para no repetirlas. */
export function revive(ficha: Ficha): Ficha {
	const draft = ficha.draft;
	return {
		...ficha,
		rows: withStoredContent(draft, ficha.rows).map((row) => ({ ...row, key: nextKey('precio') })),
		draft: {
			...draft,
			// «Destacar» y «Precio a consultar» ya no se eligen en el panel: vale lo que tenga guardado el producto.
			isFeatured: draft.raw?.family.featured ?? false,
			priceIsEstimate: draft.raw?.family.price_is_reference ?? false,
			tiers: draft.tiers.map((tier) => ({ ...tier, key: nextKey('tier') })),
			// La medida se elige una sola vez, en los precios: una elegida antes en la variante vuelve a la guardada.
			variants: draft.variants.map((variant) => {
				const { unit, other } = variantUnitState(variant.raw?.variant.sale_unit);
				return { ...variant, unit, unitOther: other, key: nextKey('variant') };
			})
		}
	};
}

export async function readPhoto(file: File): Promise<LocalPhoto> {
	return { file, ...(await buildPreview(file)), zoom: 1, x: 50, y: 50 };
}

/** ¿Es una foto que se puede leer? Los HEIC a veces llegan sin tipo. */
export const isPhotoFile = (file: File) => file.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(file.name);
export const carriesFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes('Files');

const urls = new WeakMap<Blob, string>();
/** Dirección temporal de una foto local. */
export function photoUrl(photo: LocalPhoto): string {
	let url = urls.get(photo.preview);
	if (url === undefined) {
		url = URL.createObjectURL(photo.preview);
		urls.set(photo.preview, url);
	}
	return url;
}

/** Estilo que muestra el encuadre elegido (el mismo recorte que `frameRect`). */
export const frameStyle = (photo: PhotoFrame) => `object-position:${photo.x}% ${photo.y}%;transform-origin:${photo.x}% ${photo.y}%;transform:scale(${photo.zoom})`;

const DB_NAME = 'expresiones-panel';
const STORE = 'fichas';

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
		request.onblocked = () => reject(new Error('IndexedDB'));
	});
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await openDb();
	try {
		return await new Promise<T>((resolve, reject) => {
			const transaction = db.transaction(STORE, mode);
			const request = action(transaction.objectStore(STORE));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB'));
			transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB'));
		});
	} finally {
		db.close();
	}
}

/** Borradores de esta cuenta, el más nuevo primero. */
export async function loadFichas(user: string): Promise<Ficha[]> {
	const all = (await run('readonly', (store) => store.getAll())) as Ficha[];
	return sortFichas(all.filter((ficha) => ficha.user === user).map(revive));
}
export const sortFichas = (fichas: readonly Ficha[]) => [...fichas].sort((a, b) => b.created - a.created);
export const storeFicha = (ficha: Ficha) => run('readwrite', (store) => store.put(ficha));
export const dropFicha = (id: string) => run('readwrite', (store) => store.delete(id));

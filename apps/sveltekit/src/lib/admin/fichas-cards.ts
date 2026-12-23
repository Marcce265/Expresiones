import type { CatalogProduct } from '#lib/catalog/types.ts';
import { tileImage } from '#lib/catalog/visual.ts';
import { catalogImageUrl } from '#lib/catalog/images.ts';
import { packUnitWord } from '#lib/catalog/sale-unit.ts';
import { unitWords } from './units.ts';
import { priceSummary } from './ficha.ts';
import { frameStyle, photoUrl, productFichaId, type Ficha } from './fichas-store.ts';

/** Lo que se ve de un producto en el catálogo y en la tira de miniaturas. */
export interface FichaCard {
	id: string;
	/** `null` = producto nuevo, todavía sin publicar. */
	slug: string | null;
	name: string;
	image: string | null;
	style: string;
	price: string | null;
	detail: string;
	badge: 'Borrador' | 'Sin publicar' | null;
}

function publishedPrice(product: CatalogProduct): { price: string; detail: string } | null {
	const packs = product.presentations;
	const [first] = packs;
	const cents = first ? first.priceCents : product.basePriceCents;
	// Un producto «por revisar» sin importe no tiene precio que mostrar.
	if (cents === 0 && product.priceIsReference) return null;
	const count = first ? packs.length : 1 + product.priceTiers.length;
	const unit = first ? packUnitWord(first.saleUnit) : unitWords(product.unitLabel).one;
	return { price: `S/ ${(cents / 100).toFixed(2)}`, detail: `${unit}${count > 1 ? ` · ${count} precios` : ''}` };
}

export function draftCard(ficha: Ficha, supabaseUrl: string, fallback: string | null = null): FichaCard {
	const { draft, cover } = ficha;
	const summary = priceSummary(ficha.rows);
	return {
		id: ficha.id,
		slug: draft.isNew ? null : draft.slug,
		name: draft.name.trim() || 'Sin nombre',
		image: cover ? photoUrl(cover) : (catalogImageUrl(draft.image.preview || draft.image.persisted, supabaseUrl) ?? fallback),
		style: cover ? frameStyle(cover) : '',
		price: summary?.price ?? null,
		detail: summary?.detail ?? '',
		badge: draft.isNew ? 'Borrador' : 'Sin publicar'
	};
}

export function productCard(product: CatalogProduct): FichaCard {
	const summary = publishedPrice(product);
	return { id: productFichaId(product.id), slug: product.id, name: product.name, image: tileImage(product, null), style: '', price: summary?.price ?? null, detail: summary?.detail ?? '', badge: null };
}

/** Productos de un catálogo: primero los borradores nuevos y luego los publicados, con sus cambios encima. */
export function cardsOf(category: string, products: readonly CatalogProduct[], fichas: readonly Ficha[], supabaseUrl: string): FichaCard[] {
	const edited = new Map(fichas.filter((ficha) => !ficha.draft.isNew).map((ficha) => [ficha.draft.slug, ficha]));
	return [
		...fichas.filter((ficha) => ficha.draft.isNew && ficha.draft.category === category).map((ficha) => draftCard(ficha, supabaseUrl)),
		...products
			.filter((product) => product.category === category)
			.map((product) => {
				const ficha = edited.get(product.id);
				return ficha ? draftCard(ficha, supabaseUrl, tileImage(product, null)) : productCard(product);
			})
	];
}

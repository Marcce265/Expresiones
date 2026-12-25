import { unitPriceFor, type StockStatus } from '#lib/domain/pricing.ts';
import { packUnitWord } from './sale-unit.ts';
import { nombre, unidades } from './texto';
import type { CatalogProduct, CatalogTile, CatalogVariant } from './types';

/** Etiquetas de disponibilidad (`StockStatus.label` de Flutter). */
export const stockStatusLabels: Record<StockStatus, string> = {
	in_stock: 'Disponible',
	low_stock: 'Pocas unidades',
	out_of_stock: 'Agotado',
	made_to_order: 'Hecho a pedido',
	check_availability: 'Consultar disponibilidad',
};

export function stockStatusFor(product: CatalogProduct, variant: CatalogVariant | null): StockStatus {
	return variant?.stockStatus ?? product.stockStatus ?? 'check_availability';
}

/** Texto de la píldora de disponibilidad (`_AvailabilityPill`). */
export function availabilityLabel(
	status: StockStatus,
	stock: number | null | undefined,
	unitLabel: string,
): string {
	const label = stockStatusLabels[status];
	if (stock === null || stock === undefined || status === 'out_of_stock') return label;
	return `${label} · ${stock} ${unidades(unitLabel, stock)}`;
}

export function activeVariants(product: CatalogProduct): CatalogVariant[] {
	return product.variants.filter((variant) => variant.isActive);
}

export function isSquareDetail(product: CatalogProduct): boolean {
	return (
		product.id === 'limpiapipas-premium-8mm' ||
		product.id === 'cinta-satinada-100m' ||
		product.category === 'korean_paper'
	);
}

const hiddenAttributeKeys = new Set([
	'cropbottom',
	'catalogindex',
	'palettenumber',
	'sourceimage',
	'imagesource',
	'sku',
	'codigo',
	'código',
	// Dato interno del catálogo (en inglés): la clienta ya está viendo el módulo.
	'module',
	// La sección y el número de tonos ya se ven en la propia ficha.
	'cataloggroup',
	'assetcount',
]);

/** Claves de sistema (`packRates`, `largeBag`, `packPrice_100`…): nunca se muestran al cliente. */
const internalKey = /_|[a-z][A-Z]/;

/** Datos del producto para la lista «Detalles» de la ficha: [nombre, valor]. */
export function productDetails(product: CatalogProduct): [string, string][] {
	const details: [string, string][] = [];
	for (const [key, value] of Object.entries(product.attributes)) {
		const lower = key.toLowerCase();
		if (internalKey.test(key) || lower.startsWith('merged') || hiddenAttributeKeys.has(lower) || value.trim() === '') continue;
		details.push([nombre(key.toUpperCase()), nombre(value)]);
	}
	return details;
}

export const defaultProductDescription =
	'Elaborado artesanalmente con materiales seleccionados de la más alta calidad para garantizar acabados impecables.';

/** Destino de una tarjeta: siempre la ficha, con la variante ya elegida si la tarjeta es de una. */
export function tileHref(tile: CatalogTile): string {
	const base = `/producto/${encodeURIComponent(tile.product.id)}`;
	return tile.variant ? `${base}?variante=${encodeURIComponent(tile.variant.id)}` : base;
}

/** «N.º 02»: número de la carta de colores, si la variante lo tiene. */
export function paletteLabel(variant: Pick<CatalogVariant, 'attributes' | 'name'> | null): string {
	const number = variant?.attributes.paletteNumber?.trim();
	// Un nombre sin «·» («N.°1 BLANCO») se muestra entero y ya lleva su número.
	return number && variant?.name.includes('·') ? `N.º ${number}` : '';
}

/** Clave de la foto de una tarjeta, para que crezca hasta su página y regrese. */
export function photoKey(slug: string, variantId: string | null | undefined): string {
	return variantId ? `${slug}/${variantId}` : slug;
}

/** Lo que cuesta una unidad de cada opción que se puede elegir (paquetes, variantes o el propio producto). */
export function priceOptions(product: CatalogProduct): { cents: number; unit: string }[] {
	const own = product.unitLabel.trim().toLowerCase() || 'unidad';
	const variants = activeVariants(product);
	if (product.presentations.length > 0) return product.presentations.map((item) => ({ cents: item.priceCents, unit: packUnitWord(item.saleUnit) }));
	if (variants.length === 0) return [{ cents: unitPriceFor(product, 1), unit: own }];
	return variants.map((item) => ({ cents: unitPriceFor(product, 1, item.id), unit: item.unitLabel?.trim().toLowerCase() || own }));
}

/** Precio de la tarjeta: el más bajo por una unidad, con su unidad; `from` si hay más de un precio para elegir. */
export function cardPrice(product: CatalogProduct): { cents: number; from: boolean; unit: string } {
	const prices = priceOptions(product);
	const best = prices.reduce((low, item) => (item.cents < low.cents ? item : low));
	return { ...best, from: product.startingAt || prices.some((item) => item.cents !== best.cents) };
}

/** Cómo se llama lo que se elige en la ficha: color, diseño, modelo o medida. */
export function optionWord(product: CatalogProduct): string {
	if (/frase|tiza|dise[nñ]o/i.test(product.name)) return 'Diseño';
	if (/mariposa|modelo/i.test(product.name)) return 'Modelo';
	const variants = activeVariants(product);
	return variants.length > 0 && variants.every((item) => /^\D{0,4}\d+([.,]\d+)?\s?(cm|mm|m|kg|g)\b/i.test(item.name)) ? 'Medida' : 'Color';
}

/** Sin nada que vender ahora: el producto (o todas sus opciones) está agotado. */
export function isSoldOut(product: CatalogProduct): boolean {
	const variants = activeVariants(product);
	if (!product.isActive) return true;
	return variants.length > 0
		? variants.every((item) => stockStatusFor(product, item) === 'out_of_stock')
		: product.stockStatus === 'out_of_stock';
}

/** Identificador de variante que añade el botón del carrito de una tarjeta, o `undefined` si no aplica. */
export function tileAddTarget(tile: CatalogTile): { variantId: string | null } | null {
	const variants = activeVariants(tile.product);
	const individual = tile.variant !== null || variants.length <= 1;
	// Las presentaciones se eligen en el detalle.
	if (!individual || tile.product.presentations.length > 0) return null;
	return { variantId: tile.variant?.id ?? variants[0]?.id ?? null };
}

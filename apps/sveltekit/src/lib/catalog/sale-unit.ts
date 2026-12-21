import { presentationFor, type PricingProduct } from '../domain/pricing.ts';

/**
 * Unidad con la que se vende cada precio (presentación) de una familia: `sale_unit` en la base.
 * Vacío o ausente = paquete (como antes). Solo cambia el texto que se muestra; el precio y la cotización no cambian.
 */
export function packUnitWord(saleUnit: string | null | undefined): string {
	const text = (saleUnit ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
	return text === '' ? 'paquete' : text;
}

/** `true` si la presentación se vende por una unidad distinta de «paquete». */
export function isOwnPackUnit(saleUnit: string | null | undefined): boolean {
	return packUnitWord(saleUnit) !== 'paquete';
}

/**
 * Unidad que se muestra junto al precio de una línea («S/ 35.00 por kilo»). Si la línea es de una presentación
 * con unidad propia usa esa; en los demás casos devuelve `fallback` (lo que se mostraba hasta ahora).
 */
export function lineUnitWord(product: PricingProduct | null | undefined, variantId: string | null, fallback: string): string {
	if (!product) return fallback;
	const pack = presentationFor(product, variantId);
	if (pack === null || !isOwnPackUnit(pack.saleUnit)) return fallback;
	return packUnitWord(pack.saleUnit);
}

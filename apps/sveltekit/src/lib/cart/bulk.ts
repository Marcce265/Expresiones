import { formatSoles } from '#lib/catalog/visual.ts';
import type { PriceTier, ResolvedQuoteLine } from '#lib/domain/pricing.ts';

export interface BulkHint {
	/** Unidades que faltan para llegar a la siguiente escala. */
	missing: number;
	/** Precio unitario de la siguiente escala, en céntimos. */
	unitPriceCents: number;
	/** Lo que se ahorra en todo el grupo al llegar a esa escala, en céntimos. */
	savingsCents: number;
	text: string;
}

/**
 * Aviso de precio por mayor de una línea ya resuelta. Mismas escalas que usa `resolveQuoteLines`
 * (las de la variante si tiene, si no las del producto) y misma cantidad de grupo (`tierQuantity`).
 * `null` si no hay escala siguiente o si no abarata el precio (presentaciones no tienen escalas).
 */
export function bulkHint(line: ResolvedQuoteLine): BulkHint | null {
	const tiers: readonly PriceTier[] =
		line.variant !== null && line.variant.priceTiers.length > 0 ? line.variant.priceTiers : line.product.priceTiers;
	let next: PriceTier | null = null;
	for (const tier of tiers) {
		if (tier.minQuantity > line.tierQuantity && tier.unitPriceCents < line.unitPriceCents) {
			if (next === null || tier.minQuantity < next.minQuantity) next = tier;
		}
	}
	if (next === null) return null;
	const missing = next.minQuantity - line.tierQuantity;
	const savingsCents = (line.unitPriceCents - next.unitPriceCents) * next.minQuantity;
	return {
		missing,
		unitPriceCents: next.unitPriceCents,
		savingsCents,
		text: `Agrega ${missing} más y paga ${formatSoles(next.unitPriceCents)} c/u (ahorras ${formatSoles(savingsCents)})`
	};
}

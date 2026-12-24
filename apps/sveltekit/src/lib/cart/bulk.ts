import { fullPriceCents } from '#lib/catalog/bulk-savings.ts';
import { cada, unidades } from '#lib/catalog/texto.ts';
import { formatSoles } from '#lib/catalog/visual.ts';
import { unitPriceFor, type PriceTier, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';

export interface BulkGoal {
	/** Unidades que faltan para la siguiente escala; 0 si ya tiene el mejor precio. */
	missing: number;
	/** Precio unitario por alcanzar (o el que ya tiene), en céntimos. */
	unitPriceCents: number;
	/** Avance hacia la siguiente escala, de 0 a 1. */
	progress: number;
	text: string;
}

/**
 * Meta de precio por mayor de una línea ya resuelta. Mismas escalas que usa `resolveQuoteLines`
 * (las de la variante si tiene, si no las del producto) y misma cantidad de grupo (`tierQuantity`).
 * `null` si no hay escalas que abaraten el precio (las presentaciones no tienen).
 */
export function bulkGoal(line: ResolvedQuoteLine): BulkGoal | null {
	const tiers: readonly PriceTier[] =
		line.variant !== null && line.variant.priceTiers.length > 0 ? line.variant.priceTiers : line.product.priceTiers;
	let next: PriceTier | null = null;
	for (const tier of tiers) {
		if (tier.minQuantity > line.tierQuantity && tier.unitPriceCents < line.unitPriceCents) {
			if (next === null || tier.minQuantity < next.minQuantity) next = tier;
		}
	}
	const unit = line.product.unitLabel;
	if (next === null) {
		if (line.unitPriceCents >= basePriceOf(line)) return null;
		return {
			missing: 0,
			unitPriceCents: line.unitPriceCents,
			progress: 1,
			text: `Ya tienes el mejor precio: ${formatSoles(line.unitPriceCents)} ${cada(unit)}.`
		};
	}
	const missing = next.minQuantity - line.tierQuantity;
	return {
		missing,
		unitPriceCents: next.unitPriceCents,
		progress: line.tierQuantity / next.minQuantity,
		text: `Te ${missing === 1 ? 'falta' : 'faltan'} ${missing} ${unidades(unit, missing)} para pagar ${formatSoles(next.unitPriceCents)} ${cada(unit)}.`
	};
}

/** Precio de llevar una sola, sin escalas ganadas. */
function basePriceOf(line: ResolvedQuoteLine): number {
	return unitPriceFor(line.product, 1, line.line.variantId);
}

/** Lo que se ahorra en todo el carrito por llevar más (escalas y paquetes grandes). */
export function bulkSaved(lines: readonly ResolvedQuoteLine[]): number {
	return lines.reduce((sum, line) => sum + Math.max(0, fullPriceCents(line.product, line.line.variantId) - line.unitPriceCents) * line.line.quantity, 0);
}

/** Líneas que suman juntas para la misma escala. */
export function bulkGroup(line: ResolvedQuoteLine): string {
	const own = line.variant !== null && line.variant.priceTiers.length > 0 ? line.variant.id : '';
	return `${line.product.id}|${line.product.unitLabel}|${own}`;
}

import type { PriceTier } from '#lib/domain/pricing.ts';
import type { CatalogProduct, CatalogVariant } from './types.ts';

export interface BulkSavings {
	/** Precio unitario sin escala (1 unidad). */
	baseCents: number;
	/** Mejor precio unitario por mayor. */
	bestCents: number;
	/** Cantidad mínima de la mejor escala. */
	bestMinQuantity: number;
	/** Ahorro máximo, en porcentaje entero (1–99). */
	percent: number;
	tiers: readonly PriceTier[];
}

/** Escalas válidas ordenadas por cantidad (las de la variante mandan; si no, las de la familia). */
export function tiersFor(product: CatalogProduct, variant: CatalogVariant | null = null): readonly PriceTier[] {
	// Con paquetes no hay escalas: el paquete se vende completo.
	if (product.presentations.length > 0) return [];
	const source = variant && variant.priceTiers.length > 0 ? variant.priceTiers : product.priceTiers;
	return [...source].sort((a, b) => a.minQuantity - b.minQuantity);
}

function basePriceFor(product: CatalogProduct, variant: CatalogVariant | null): number {
	return variant?.priceOverrideCents ?? product.basePriceCents;
}

function fromTiers(base: number, tiers: readonly PriceTier[]): BulkSavings | null {
	if (base <= 0) return null;
	let best: PriceTier | null = null;
	for (const tier of tiers) {
		if (tier.unitPriceCents < base && (best === null || tier.unitPriceCents < best.unitPriceCents)) best = tier;
	}
	if (!best) return null;
	const percent = Math.round(((base - best.unitPriceCents) / base) * 100);
	if (percent < 1) return null;
	return {
		baseCents: base,
		bestCents: best.unitPriceCents,
		bestMinQuantity: best.minQuantity,
		percent: Math.min(99, percent),
		tiers
	};
}

/**
 * Ahorro máximo por mayor. Con una variante concreta usa la suya; sin ella (tarjeta de familia)
 * toma el mejor ahorro entre la familia y sus variantes activas.
 */
export function bulkSavings(product: CatalogProduct, variant: CatalogVariant | null = null): BulkSavings | null {
	if (variant) return fromTiers(basePriceFor(product, variant), tiersFor(product, variant));
	const candidates = [
		fromTiers(basePriceFor(product, null), tiersFor(product, null)),
		...product.variants.filter((item) => item.isActive !== false).map((item) => bulkSavings(product, item))
	].filter((item): item is BulkSavings => item !== null);
	if (candidates.length === 0) return null;
	return candidates.reduce((best, item) => (item.percent > best.percent ? item : best));
}

/** Escala que aplica a esa cantidad (la mayor con `minQuantity <= qty`), o null si aún no llega a ninguna. */
export function activeTier(tiers: readonly PriceTier[], qty: number): PriceTier | null {
	let found: PriceTier | null = null;
	for (const tier of [...tiers].sort((a, b) => a.minQuantity - b.minQuantity)) {
		if (tier.minQuantity <= qty) found = tier;
	}
	return found;
}

/** Siguiente escala por alcanzar y cuántas unidades faltan; null si ya está en la última. */
export function nextTier(
	tiers: readonly PriceTier[],
	qty: number
): { tier: PriceTier; missing: number } | null {
	const next = [...tiers]
		.sort((a, b) => a.minQuantity - b.minQuantity)
		.find((tier) => tier.minQuantity > qty);
	return next ? { tier: next, missing: next.minQuantity - qty } : null;
}

/** Porcentaje de ahorro de una escala frente al precio base. */
export function tierPercent(baseCents: number, tier: PriceTier): number {
	if (baseCents <= 0) return 0;
	return Math.max(0, Math.round(((baseCents - tier.unitPriceCents) / baseCents) * 100));
}

/** Nombre de una cantidad con descuento: «MEDIO CAJÓN» → «Medio cajón». `null` si solo dice la cantidad («DESDE 3»). */
export function tierName(tier: Pick<PriceTier, 'label'>): string | null {
	const name = (tier.label ?? '').trim().toLowerCase();
	return name === '' || /^(desde\b|\d)/.test(name) ? null : name.replace(/^./, (letter) => letter.toUpperCase());
}

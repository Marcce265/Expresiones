import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPayload, draftFromRaw } from '../../src/lib/admin/form.ts';
import type { AdminRaw } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;

/** `nullif(btrim(x), '')` de la RPC. */
const blank = (value: unknown): string | null => {
	const text = String(value ?? '').trim();
	return text === '' ? null : text;
};
const num = (value: unknown): number | null => (value === null || value === undefined || value === '' ? null : Number(value));
const tiers = (list: { min_qty?: number; minQuantity?: number; unit_price?: unknown; unitPrice?: unknown; label?: string | null }[]) =>
	list
		.map((tier) => [tier.min_qty ?? tier.minQuantity, num(tier.unit_price ?? tier.unitPrice), blank(tier.label)] as const)
		.sort((a, b) => Number(a[0]) - Number(b[0]) || Number(a[1]) - Number(b[1]) || String(a[2]).localeCompare(String(b[2])));

/**
 * Ida y vuelta: leer → borrador → carga útil sin tocar nada. La RPC compara exactamente estas tuplas
 * con lo guardado; si difieren, un guardado sin cambios del usuario escribe filas de más.
 */
describe('ida y vuelta de la carga útil (sin escrituras falsas)', () => {
	for (const family of raw.families) {
		it(`${family.slug}: variantes, escalas y presentaciones idénticas a lo leído`, () => {
			const draft = draftFromRaw(raw, family.slug);
			const payload = buildPayload(draft) as Record<string, unknown> & {
				variants: Record<string, unknown>[];
				priceTiers: { minQuantity: number; unitPrice: number; label: string | null }[];
				presentations?: Record<string, unknown>[];
			};

			const storedVariants = raw.variants.filter((variant) => variant.family_id === family.id).sort((a, b) => a.sort_order - b.sort_order);
			expect(payload.variants).toHaveLength(storedVariants.length);
			payload.variants.forEach((sent, index) => {
				const stored = storedVariants[index];
				expect(sent.id).toBe(stored.slug);
				expect([sent.name, blank(sent.sku), blank(sent.colorHex), sent.attributes, num(sent.priceOverride), sent.priceIsEstimate, sent.stock, sent.stockStatus, sent.leadDays, sent.productionPoints, sent.isActive]).toEqual([
					String(stored.name).trim(),
					blank(stored.sku),
					blank(stored.color_hex),
					stored.attributes ?? {},
					num(stored.base_price),
					stored.price_is_reference,
					stored.stock_count,
					stored.stock_status,
					stored.prep_days,
					stored.production_points,
					stored.active
				]);
				// Las rutas de foto no viajan si no se cambió la foto.
				expect('imageUrl' in sent || 'thumbPath' in sent || 'detailPath' in sent).toBe(false);
				const storedTiers = raw.variantPriceTiers.filter((tier) => tier.variant_id === stored.id);
				expect(tiers(sent.priceTiers as never)).toEqual(tiers(storedTiers));
			});

			const storedFamilyTiers = raw.familyPriceTiers.filter((tier) => tier.family_id === family.id);
			expect(tiers(payload.priceTiers)).toEqual(tiers(storedFamilyTiers));

			const storedPacks = raw.presentations.filter((pack) => pack.family_id === family.id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
			if (payload.presentations) {
				expect(payload.presentations.map((pack) => [pack.key, pack.label, pack.contentQuantity, pack.contentUnit, num(pack.price), pack.isActive])).toEqual(
					storedPacks.map((pack) => [pack.key, String(pack.label).trim(), pack.content_quantity, blank(pack.content_unit), num(pack.price), pack.active ?? true])
				);
			}
			expect('imageUrl' in payload).toBe(false);
		});
	}
});

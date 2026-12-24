import { describe, expect, it } from 'vitest';
import { bulkSaved } from '../../src/lib/cart/bulk';
import { bestPack, fullPriceCents, packDeal } from '../../src/lib/catalog/bulk-savings';
import { formatEach } from '../../src/lib/catalog/visual';
import { packedVariantId, resolveQuoteLines, type PricingPresentation, type PricingProduct } from '../../src/lib/domain/pricing';

const pack = (n: number, priceCents: number, contentUnit = 'varillas'): PricingPresentation => ({ key: `pack-${n}`, label: `Paquete (${n} ${contentUnit})`, priceCents, contentQuantity: n, contentUnit });
const kilo: PricingPresentation = { key: 'kilo', label: '1 kg', priceCents: 3500, contentQuantity: null, contentUnit: 'kg', saleUnit: 'KILO' };
const alambre = [pack(25, 800), pack(50, 1300), pack(100, 2600), kilo];
const product: PricingProduct = { id: 'alambre', name: 'ALAMBRE', unitLabel: 'PAQUETE', basePriceCents: 3500, productionPoints: 0, isActive: true, priceTiers: [], variants: [], presentations: alambre };

describe('descuento de los paquetes', () => {
	it('compara cada varilla con la del paquete más chico', () => {
		expect(alambre.map((item) => packDeal(alambre, item)?.percent ?? null)).toEqual([0, 19, 19, null]);
		expect(packDeal(alambre, alambre[1]!)).toMatchObject({ content: 50, piece: 'varilla', eachCents: 26, compareCents: 1600 });
	});
	it('perlas: 100, 300 y 1800 unidades', () => {
		const perlas = [pack(1800, 3000, 'unidades'), pack(100, 300, 'unidades'), pack(300, 800, 'unidades')];
		expect(perlas.map((item) => packDeal(perlas, item)!.percent)).toEqual([44, 0, 11]);
		expect(packDeal(perlas, perlas[0]!)!.piece).toBe('unidad');
		expect(perlas.map((item) => formatEach(packDeal(perlas, item)!.eachCents))).toEqual(['S/ 0.017', 'S/ 0.03', 'S/ 0.027']);
	});
	it('un paquete grande más caro por pieza no anuncia descuento', () => {
		const caro = [pack(10, 100), pack(20, 260)];
		expect(packDeal(caro, caro[1]!)!.percent).toBe(0);
		expect(bestPack(caro)).toBeNull();
	});
	it('a igual descuento elige el más chico; sin medidas comparables no hay ninguno', () => {
		expect(bestPack(alambre)?.pack.key).toBe('pack-50');
		expect(bestPack([kilo])).toBeNull();
		expect(bestPack([pack(25, 800), pack(3, 100, 'rollos')])).toBeNull();
	});
	it('el precio cobrado no cambia; el ahorro se suma en el carrito', () => {
		const line = (item: PricingPresentation, quantity: number) => ({ productId: 'alambre', variantId: packedVariantId(null, item), quantity, customization: '' });
		const lines = resolveQuoteLines([line(alambre[1]!, 3), line(kilo, 1), line(alambre[0]!, 2)], new Map([[product.id, product]]));
		expect(lines.map((item) => item.totalCents)).toEqual([3900, 3500, 1600]);
		expect(bulkSaved(lines)).toBe(900);
		expect(fullPriceCents(product, packedVariantId(null, kilo))).toBe(3500);
	});
});

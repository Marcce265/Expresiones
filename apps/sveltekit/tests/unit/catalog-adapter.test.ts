import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot, priceCents, resolveCategory } from '../../src/lib/catalog/adapter';
import { catalogImageUrl, resolveHeroImage } from '../../src/lib/catalog/images';
import { featuredTiles, homeFeatured } from '../../src/lib/catalog/home';
import { unitPriceFor } from '../../src/lib/domain/pricing';
import { expandCatalogTiles, searchProducts } from '../../src/lib/domain/search';
import type { StorefrontSnapshot } from '../../src/lib/catalog/types';

const base = 'https://proyecto.example.supabase.co';
const catalog = adaptSnapshot(fixture as unknown as StorefrontSnapshot, { supabaseUrl: base });
const byId = (id: string) => {
	const product = catalog.products.find((p) => p.id === id);
	if (!product) throw new Error(`falta ${id}`);
	return product;
};

describe('adaptador snapshot → dominio', () => {
	it('convierte soles a céntimos exactos', () => {
		expect(priceCents(5)).toBe(500);
		expect(priceCents(5.5)).toBe(550);
		expect(priceCents('29.00')).toBe(2900);
		expect(priceCents(null)).toBe(0);
	});

	it('usa el slug como id y pone en mayúsculas nombres y unidades como Flutter', () => {
		const limpiapipas = byId('limpiapipas-premium-8mm');
		expect(limpiapipas.name).toBe('LIMPIAPIPAS PREMIUM');
		expect(limpiapipas.unitLabel).toBe('PAQUETE');
		expect(limpiapipas.basePriceCents).toBe(500);
		expect(limpiapipas.variants[0].id).toMatch(/^[a-z0-9-]+$/);
		expect(limpiapipas.attributes.catalogGroup).toBe('LIMPIAPIPAS');
	});

	it('resuelve la categoría por módulo y tipo', () => {
		expect(byId('papel-coreano-m-01').category).toBe('korean_paper');
		expect(byId('maquina-cortadora').category).toBe('materials');
		expect(resolveCategory('bouquet', {})).toBe('bouquets');
		expect(resolveCategory('gift', null)).toBe('personalized_gifts');
		expect(resolveCategory('material', { module: 'corona' })).toBe('crowns');
	});

	it('compone URLs públicas y respeta los recursos locales', () => {
		const floratape = byId('floratape');
		expect(floratape.thumbUrl).toBe('/images/module_covers/floratape_thumb.webp');
		const maquina = byId('maquina-cortadora');
		expect(maquina.thumbUrl?.startsWith(`${base}/storage/v1/object/public/catalog/products/`)).toBe(true);
		expect(catalogImageUrl(null, base)).toBeNull();
		expect(catalogImageUrl('catalog/a/b.webp', base)).toBe(`${base}/storage/v1/object/public/catalog/a/b.webp`);
	});

	it('la portada usa la local si está vacía y respeta la URL del Storage actual', () => {
		expect(resolveHeroImage('')).toBe('/images/catalog_hero.webp');
		expect(resolveHeroImage('assets/images/catalog_hero.webp')).toBe('/images/catalog_hero.webp');
		const url = `${base}/storage/v1/object/public/catalog/site/home/x.jpg`;
		expect(resolveHeroImage(url)).toBe(url);
	});

	it('las escalas por familia alimentan el cálculo de precios del dominio', () => {
		const withTiers = catalog.products.find((p) => p.priceTiers.length > 0);
		expect(withTiers).toBeDefined();
		const tier = withTiers!.priceTiers[0];
		expect(unitPriceFor(withTiers!, tier.minQuantity)).toBe(tier.unitPriceCents);
		expect(unitPriceFor(withTiers!, 1)).toBe(withTiers!.basePriceCents);
	});

	it('deja representables las presentaciones: paquete completo, desde el más barato', () => {
		const perlas = byId('perlas-decorativas');
		expect(perlas.presentations.map((p) => p.priceCents)).toEqual([3000, 300, 800]);
		expect(perlas.startingAt).toBe(true);
		expect(perlas.basePriceCents).toBe(300);
		expect(perlas.priceTiers).toEqual([]);
		expect(perlas.unitLabel).toBe('PAQUETE');
	});

	it('es compatible con la búsqueda del dominio', () => {
		const tiles = searchProducts(catalog.products, 'verde militar', { expandFamilyMatches: true });
		expect(tiles.length).toBeGreaterThan(0);
		expect(expandCatalogTiles(catalog.products).length).toBeGreaterThan(0);
	});

	it('parsea los textos de ajustes con valores por defecto', () => {
		expect(catalog.settings.texts['home.title']).toBe('Encuentra lo que necesitas');
		expect(catalog.settings.whatsappNumber).toBe('51956744914');
		expect(catalog.settings.pickupLocation.address).toContain('Huancayo');
	});
});

describe('Más consultados', () => {
	it('con popularidad vacía usa destacados y orden del catálogo (máximo seis tarjetas)', () => {
		const tiles = homeFeatured(catalog.products, []);
		expect(tiles.length).toBeGreaterThan(0);
		expect(tiles.length).toBeLessThanOrEqual(6);
		expect(new Set(tiles.map((t) => `${t.product.id}::${t.variant?.id}`)).size).toBe(tiles.length);
		expect(tiles[0].product.id).toBe('limpiapipas-premium-8mm');
	});

	it('la popularidad reordena las familias', () => {
		const tiles = homeFeatured(catalog.products, ['maquina-cortadora', 'floratape']);
		expect(tiles.slice(0, 2).map((t) => t.product.id)).toEqual(['maquina-cortadora', 'floratape']);
	});

	it('omite familias agotadas', () => {
		const maquina = { ...byId('maquina-cortadora'), stockStatus: 'out_of_stock' as const };
		const tiles = featuredTiles([maquina, byId('floratape')], []);
		expect(tiles.map((t) => t.product.id)).not.toContain('maquina-cortadora');
	});
});

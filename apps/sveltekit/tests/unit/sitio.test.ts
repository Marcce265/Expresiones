import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canonicalUrl, indexedPaths, isPersonalPath, sitemapXml, siteUrl } from '#lib/config/site.ts';
import type { StorefrontSnapshot } from '#lib/catalog/types.ts';
import { catalogSitemap, forgetSnapshot, productHead, productIn, snapshotFor } from '#lib/seo/borde.ts';
import { dataScript, homeDescription, homeTitle, storeData } from '#lib/seo/negocio.ts';

describe('datos para buscadores', () => {
	it('la dirección canónica no repite páginas por la barra final', () => {
		expect(canonicalUrl('/catalogo/')).toBe(`${siteUrl}/catalogo`);
		expect(canonicalUrl('/')).toBe(`${siteUrl}/`);
	});
	it('los pasos de compra quedan fuera y el catálogo dentro', () => {
		expect(isPersonalPath('/carrito/')).toBe(true);
		expect(isPersonalPath('/catalogo')).toBe(false);
	});
	it('el mapa lista las páginas públicas, nunca el panel ni la compra', () => {
		const xml = sitemapXml();
		for (const path of indexedPaths) expect(xml).toContain(`<loc>${canonicalUrl(path)}</loc>`);
		expect(xml).not.toMatch(/admin|carrito|coordinar|revisar/);
		expect(readFileSync('static/robots.txt', 'utf8')).toContain(`Sitemap: ${siteUrl}/sitemap.xml`);
	});
	it('quien visitó la tienda anterior en esta dirección recibe la de ahora', () => {
		const worker = readFileSync('static/flutter_service_worker.js', 'utf8');
		expect(worker).toContain('registration.unregister()');
		expect(worker).toContain("startsWith('flutter-')");
		expect(readFileSync('static/_redirects', 'utf8')).toContain('/privacy.html /privacidad 301');
	});
});

const base = 'https://proyecto.supabase.co';
const family = (extra: Record<string, unknown>) => ({
	id: 'f1', slug: 'limpiapipas', name: 'LIMPIAPIPAS PREMIUM', category_id: 'c1', kind: 'material', description: 'PAQUETE DE 100 CHENILES.',
	sku: null, sale_unit: 'PAQUETE', base_price: 5, starting_at: false, price_is_reference: false, stock_count: null, stock_status: 'in_stock',
	prep_days: 0, production_points: 0, tags: [], attributes: {}, cover_path: 'products/a/foto.webp', cover_thumb_path: null, cover_detail_path: null,
	active: true, featured: false, sort_order: 1, updated_at: '2026-12-23T05:02:28+00:00', ...extra
});
const snapshot = (families: unknown[], extra: Record<string, unknown> = {}): StorefrontSnapshot =>
	({
		schemaVersion: 1, version: 3, families, variants: [], familyPriceTiers: [], variantPriceTiers: [], presentations: [], settings: null, availability: null,
		categories: [{ id: 'c1', slug: 'materials', name: 'Materiales', sort_order: 1, active: true, cover_path: null }], ...extra
	}) as unknown as StorefrontSnapshot;
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map((found) => JSON.parse(found[1]!));

describe('lo que leen Google y WhatsApp', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		forgetSnapshot();
	});
	it('el inicio dice qué vende y dónde, y se identifica como tienda', () => {
		expect(homeTitle).toMatch(/flores eternas en Huancayo/);
		expect(homeDescription.length).toBeLessThanOrEqual(170);
		const [data] = ld(dataScript(storeData));
		expect(data['@graph'][0]).toMatchObject({ '@type': 'Store', name: 'Expresiones Eternas', address: { streetAddress: 'Pje. Porvenir 149', addressLocality: 'Huancayo' } });
		const hours = data['@graph'][0].openingHoursSpecification;
		expect(hours).toMatchObject({ opens: '11:00', closes: '17:00' });
		expect(hours.dayOfWeek).toHaveLength(6);
		expect(hours.dayOfWeek).not.toContain('Sunday');
	});
	it('un producto lleva su nombre, precio, foto y dirección', () => {
		const head = productHead(productIn(snapshot([family({})]), 'limpiapipas', base)!);
		expect(head).toContain('<title>Limpiapipas premium · Precio en Huancayo, Perú · Expresiones</title>');
		expect(head).toContain('S/ 5.00 por paquete');
		expect(head).toContain(`<link rel="canonical" href="${siteUrl}/producto/limpiapipas" data-previa>`);
		expect(head).toContain(`property="og:image" content="${base}/storage/v1/object/public/catalog/products/a/foto.webp"`);
		const [product, crumbs] = ld(head);
		expect(product.offers).toMatchObject({ '@type': 'Offer', price: '5.00', priceCurrency: 'PEN', availability: 'https://schema.org/InStock' });
		expect(crumbs.itemListElement).toHaveLength(3);
	});
	it('con precios distintos por paquete dice desde y hasta cuánto', () => {
		const packs = [
			{ family_id: 'f1', key: 'a', label: '50', price: 13, sale_unit: null, content_unit: null, content_quantity: 50 },
			{ family_id: 'f1', key: 'b', label: '100', price: 26, sale_unit: null, content_unit: null, content_quantity: 100 }
		];
		const [product] = ld(productHead(productIn(snapshot([family({})], { presentations: packs }), 'limpiapipas', base)!));
		expect(product.offers).toMatchObject({ '@type': 'AggregateOffer', lowPrice: '13.00', highPrice: '26.00', offerCount: 2 });
	});
	it('un texto del panel no puede meter código en la página', () => {
		const evil = '"><script>alert(1)</script>';
		const head = productHead(productIn(snapshot([family({ name: evil, description: evil })]), 'limpiapipas', base)!);
		expect(head).not.toContain('<script>alert');
		expect(head.match(/<\/script>/g)).toHaveLength(2);
	});
	it('lo oculto o inexistente no sale en la ficha ni en el mapa', () => {
		const data = snapshot([family({}), family({ id: 'f2', slug: 'oculto', active: false })]);
		expect(productIn(data, 'oculto', base)).toBeNull();
		expect(productIn(data, 'otro', base)).toBeNull();
		const xml = catalogSitemap(data);
		expect(xml).toContain(`<loc>${siteUrl}/producto/limpiapipas</loc><lastmod>2026-12-23</lastmod>`);
		expect(xml).not.toContain('oculto');
		expect(xml).toContain(`<loc>${siteUrl}/catalogo</loc>`);
	});
	it('usa la copia y, si la base falla, no inventa nada', async () => {
		const later: Promise<unknown>[] = [];
		const fetcher = vi.fn(async () => new Response(JSON.stringify(snapshot([family({})]))));
		vi.stubGlobal('fetch', fetcher);
		expect((await snapshotFor('https://a.co/x', 500, (work) => later.push(work)))?.version).toBe(3);
		await snapshotFor('https://a.co/x', 500, (work) => later.push(work));
		expect(fetcher).toHaveBeenCalledTimes(1);
		forgetSnapshot();
		vi.stubGlobal('fetch', vi.fn(async () => new Response('mal', { status: 500 })));
		expect(await snapshotFor('https://a.co/x', 500, () => undefined)).toBeNull();
		vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('sin red'))));
		expect(await snapshotFor('https://a.co/x', 500, () => undefined)).toBeNull();
	});
	it('una persona no espera a la base, y lo descargado sirve a la siguiente visita', async () => {
		const later: Promise<unknown>[] = [];
		vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(snapshot([family({})])))));
		expect(await snapshotFor('https://a.co/x', 0, (work) => later.push(work))).toBeNull();
		await Promise.all(later);
		expect((await snapshotFor('https://a.co/x', 0, (work) => later.push(work)))?.version).toBe(3);
	});
});

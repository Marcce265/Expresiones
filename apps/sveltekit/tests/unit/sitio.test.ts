import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalUrl, indexedPaths, isPersonalPath, sitemapXml, siteUrl } from '#lib/config/site.ts';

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
});

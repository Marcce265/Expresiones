/** Dirección pública de la tienda: enlaces canónicos, vista previa al compartir y mapa del sitio. */
export const siteUrl = 'https://expresiones-eternas.pages.dev';

/** Demuestra a Google Search Console que la web es de la tienda. Es público; si se quita, se pierde el acceso. */
export const googleVerification = 'tEdKpOHjNPhwmpyxi-nj1Zna1oAKQh77GF8e_rsUwc8';

/** Páginas fijas que conviene mostrar en buscadores. */
export const indexedPaths = [
	'/',
	'/catalogo',
	'/ayuda',
	'/terminos',
	'/privacidad',
	'/entrega-devolucion',
	'/cookies',
	'/libro-de-reclamaciones'
] as const;

/** Pasos personales de la compra: no aportan nada en un buscador. */
const personalPaths = new Set(['/carrito', '/coordinar', '/revisar']);

const normalize = (pathname: string): string => pathname.replace(/\/+$/, '') || '/';

export const isPersonalPath = (pathname: string): boolean => personalPaths.has(normalize(pathname));
export const canonicalUrl = (pathname: string): string => siteUrl + normalize(pathname);

export interface SitemapPage {
	path: string;
	/** Último cambio (fecha de la base). */
	modified?: string;
}

export function sitemapXml(pages: readonly SitemapPage[] = indexedPaths.map((path) => ({ path }))): string {
	const urls = pages
		.map(({ path, modified }) => {
			const day = /^\d{4}-\d{2}-\d{2}/.exec(modified ?? '')?.[0];
			return `\t<url><loc>${canonicalUrl(path).replaceAll('&', '&amp;')}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`;
		})
		.join('\n');
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

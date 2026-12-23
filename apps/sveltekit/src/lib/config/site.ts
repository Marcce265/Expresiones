/** Dirección pública de la tienda: enlaces canónicos, vista previa al compartir y mapa del sitio. */
export const siteUrl = 'https://expresiones-eternas.pages.dev';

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

export function sitemapXml(paths: readonly string[] = indexedPaths): string {
	const urls = paths.map((path) => `\t<url><loc>${canonicalUrl(path)}</loc></url>`).join('\n');
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

const publicCatalogMarker = '/storage/v1/object/public/catalog/';

/**
 * URL pública de una foto del bucket `catalog`. Acepta una ruta relativa, una URL
 * ya absoluta o los formatos `storage://catalog/…` y `catalog/…` heredados.
 */
export function catalogImageUrl(
	path: string | null | undefined,
	baseUrl: string,
): string | null {
	const raw = (path ?? '').trim();
	if (raw === '') return null;
	// Portadas editoriales incluidas con la tienda (`assets/images/...` en Flutter).
	if (raw.startsWith('assets/')) return `/${raw.slice('assets/'.length)}`;
	if (/^https?:\/\//i.test(raw)) return raw;
	let relative = raw;
	if (relative.startsWith('storage://catalog/')) relative = relative.slice('storage://catalog/'.length);
	else if (relative.startsWith('catalog/')) relative = relative.slice('catalog/'.length);
	relative = relative.replace(/^\/+/, '');
	const base = baseUrl.replace(/\/+$/, '');
	return `${base}${publicCatalogMarker}${relative
		.split('/')
		.map(encodeURIComponent)
		.join('/')}`;
}

/** Ruta comparable de una foto, sin prefijo de bucket ni URL pública. */
export function comparableImagePath(value: string): string {
	let path = value.trim();
	const markerIndex = path.indexOf(publicCatalogMarker);
	if (markerIndex >= 0) path = path.slice(markerIndex + publicCatalogMarker.length);
	else if (path.startsWith('storage://catalog/')) path = path.slice('storage://catalog/'.length);
	else if (path.startsWith('catalog/')) path = path.slice('catalog/'.length);
	return path.replace(/^\/+/, '');
}

/**
 * Elige miniatura y detalle de una fila. Una foto canónica nueva que no coincide
 * con su derivada invalida las derivadas (misma regla que el mapeador de Flutter).
 */
export function pickImagePaths(
	canonical: string | null,
	thumbnail: string | null,
	detail: string | null,
): { thumbnail: string | null; detail: string | null } {
	const c = clean(canonical);
	const t = clean(thumbnail);
	const d = clean(detail);
	if (c !== null && d !== null && comparableImagePath(c) !== comparableImagePath(d)) {
		return { thumbnail: c, detail: c };
	}
	return { thumbnail: t ?? c ?? d, detail: d ?? c ?? t };
}

function clean(value: string | null): string | null {
	return value === null || value.trim() === '' ? null : value;
}

const localHero = '/images/catalog_hero.webp';

/**
 * Imagen de la portada (`home.heroImage`). Vacía o la de assets usa la local; una
 * URL (el Storage del proyecto actual) se respeta tal cual.
 */
export function resolveHeroImage(value: string): string {
	const raw = value.trim();
	if (raw === '' || raw === 'assets/images/catalog_hero.webp') return localHero;
	if (raw.startsWith('assets/')) return `/${raw.slice('assets/'.length)}`;
	return raw;
}

export const fallbackHeroImage = localHero;

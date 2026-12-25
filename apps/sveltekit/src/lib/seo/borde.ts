import { adaptSnapshot } from '#lib/catalog/adapter.ts';
import type { CatalogProduct, SnapshotFamily, StorefrontSnapshot } from '#lib/catalog/types.ts';
import { canonicalUrl, indexedPaths, sitemapXml } from '#lib/config/site.ts';
import { dataScript } from './negocio.ts';
import { productData, productDescription, productImage, productPath, productTitle } from './producto.ts';

/**
 * Lo que Cloudflare agrega al entregar la web (`functions/`): WhatsApp, Facebook y los buscadores leen la página
 * sin ejecutar el código, así que el título, la foto y el precio de cada producto tienen que venir ya escritos.
 * Nunca frena ni tumba la tienda: si la base tarda o falla, sale la página de siempre.
 */
export interface EdgeContext {
	request: Request;
	env: { ASSETS: { fetch(request: Request | URL): Promise<Response> } };
	params: Record<string, string | string[]>;
	waitUntil(work: Promise<unknown>): void;
}

const escape = (text: string): string =>
	text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Solo la familia pedida: adaptar el catálogo entero en cada visita sería trabajo de más. */
export function productIn(snapshot: StorefrontSnapshot, slug: string, supabaseUrl: string): CatalogProduct | null {
	const family = snapshot.families.find((item) => item.slug === slug && item.active);
	if (!family) return null;
	const own = <T extends { family_id?: string }>(rows: T[] | undefined): T[] => (rows ?? []).filter((row) => row.family_id === family.id);
	return (
		adaptSnapshot(
			{
				...snapshot,
				families: [family],
				variants: own(snapshot.variants),
				familyPriceTiers: own(snapshot.familyPriceTiers),
				presentations: own(snapshot.presentations),
				settings: null
			},
			{ supabaseUrl }
		).products[0] ?? null
	);
}

/** Etiquetas de la ficha. `data-previa`: la tienda las retira al pasar a otra página. */
export function productHead(product: CatalogProduct): string {
	const title = escape(productTitle(product));
	const description = escape(productDescription(product));
	const url = escape(canonicalUrl(productPath(product.id)));
	const image = productImage(product);
	const meta = (kind: 'name' | 'property', key: string, content: string): string => `<meta ${kind}="${key}" content="${content}" data-previa>`;
	return [
		`<title>${title}</title>`,
		meta('name', 'description', description),
		`<link rel="canonical" href="${url}" data-previa>`,
		meta('property', 'og:site_name', 'Expresiones Eternas'),
		meta('property', 'og:type', 'product'),
		meta('property', 'og:locale', 'es_PE'),
		meta('property', 'og:title', title),
		meta('property', 'og:description', description),
		meta('property', 'og:url', url),
		...(image ? [meta('property', 'og:image', escape(image)), meta('name', 'twitter:card', 'summary_large_image')] : []),
		...productData(product).map((data) => dataScript(data, ' data-previa'))
	].join('');
}

/** Un producto que no existe (o se ocultó) no debe quedar en los buscadores. */
export const missingHead = '<meta name="robots" content="noindex" data-previa>';

export function catalogSitemap(snapshot: StorefrontSnapshot): string {
	const products = snapshot.families
		.filter((family) => family.active)
		.map((family: SnapshotFamily & { updated_at?: string }) => ({ path: productPath(family.slug), modified: family.updated_at }));
	return sitemapXml([...indexedPaths.map((path) => ({ path })), ...products]);
}

const FRESH = 5 * 60_000;
const USABLE = 60 * 60_000;
/** Copia en la memoria de Cloudflare: casi ninguna visita espera a la base. */
let copy: { at: number; url: string; snapshot: StorefrontSnapshot } | null = null;
export const forgetSnapshot = (): void => void (copy = null);

async function download(url: string): Promise<StorefrontSnapshot | null> {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(6_000), cf: { cacheEverything: true, cacheTtl: 300 } } as RequestInit);
		if (!response.ok) return null;
		const snapshot = (await response.json()) as StorefrontSnapshot;
		if (!Array.isArray(snapshot?.families) || snapshot.families.length === 0) return null;
		copy = { at: Date.now(), url, snapshot };
		return snapshot;
	} catch {
		return null;
	}
}

/** `patience`: lo que se espera por la base. Si no alcanza, la descarga sigue sola y sirve a la próxima visita. */
export async function snapshotFor(url: string, patience: number, later: (work: Promise<unknown>) => void): Promise<StorefrontSnapshot | null> {
	const age = copy?.url === url ? Date.now() - copy.at : Infinity;
	const ready = copy && age < USABLE ? copy.snapshot : null;
	if (ready && age <= FRESH) return ready;
	const work = download(url);
	later(work);
	if (ready || patience <= 0) return ready;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const tired = new Promise<null>((done) => (timer = setTimeout(done, patience, null)));
	return Promise.race([work, tired]).finally(() => clearTimeout(timer));
}

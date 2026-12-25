import { catalogSitemap, snapshotFor, type EdgeContext } from '../src/lib/seo/borde.ts';

/** Mapa para buscadores con los productos de ahora mismo; si la base no responde, el fijo que trae la web. */
export async function onRequestGet(context: EdgeContext): Promise<Response> {
	const { request, env } = context;
	try {
		const shell = await (await env.ASSETS.fetch(new URL('/200', request.url))).text();
		const url = /data-catalogo="([^"]+)"/.exec(shell)?.[1]?.replaceAll('&amp;', '&');
		const snapshot = url ? await snapshotFor(url, 6_000, (work) => context.waitUntil(work)) : null;
		if (snapshot) {
			return new Response(catalogSitemap(snapshot), {
				headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=900', 'x-content-type-options': 'nosniff' }
			});
		}
	} catch {
		// Se entrega el fijo.
	}
	return env.ASSETS.fetch(request);
}

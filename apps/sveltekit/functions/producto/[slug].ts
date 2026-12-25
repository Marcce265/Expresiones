import { missingHead, productHead, productIn, snapshotFor, type EdgeContext } from '../../src/lib/seo/borde.ts';

/** Partes de `HTMLRewriter` (Cloudflare) que se usan aquí. */
interface EndTag {
	before(content: string, options: { html: true }): void;
}
interface Tag {
	getAttribute(name: string): string | null;
	onEndTag(handler: (end: EndTag) => void | Promise<void>): void;
}
interface Rewriter {
	on(selector: string, handlers: { element(tag: Tag): void }): Rewriter;
	transform(response: Response): Response;
}
declare const HTMLRewriter: new () => Rewriter;

/** Quien no es un navegador (WhatsApp, Facebook, Google) sí espera por el título, la foto y el precio. */
const PATIENCE = 1_500;

export async function onRequestGet(context: EdgeContext): Promise<Response> {
	// Sin preguntar por «lo que ya tengo»: la página cambia cuando cambia el producto.
	const headers = new Headers(context.request.headers);
	headers.delete('if-none-match');
	headers.delete('if-modified-since');
	const shell = await context.env.ASSETS.fetch(new Request(context.request.url, { headers }));
	if (!shell.ok || !shell.headers.get('content-type')?.includes('text/html')) return shell;
	const page = new Response(shell.body, shell);
	page.headers.delete('etag');

	// A una persona no se la hace esperar: si los datos no están a la mano, el título lo pone su navegador.
	const patience = context.request.headers.get('sec-fetch-mode') === 'navigate' ? 0 : PATIENCE;
	let extra: Promise<string> = Promise.resolve('');
	const write = async (url: string): Promise<string> => {
		try {
			const snapshot = await snapshotFor(url, patience, (work) => context.waitUntil(work));
			if (!snapshot) return '';
			const product = productIn(snapshot, decodeURIComponent(String(context.params.slug)), new URL(url).origin);
			return product ? productHead(product) : missingHead;
		} catch {
			return '';
		}
	};
	return new HTMLRewriter()
		.on('script[data-catalogo]', {
			// La misma dirección que usa la página. El navegador sigue recibiendo lo de arriba mientras llega.
			element(tag) {
				const url = (tag.getAttribute('data-catalogo') ?? '').replaceAll('&amp;', '&');
				if (url) extra = write(url);
			}
		})
		.on('head', {
			element(tag) {
				tag.onEndTag(async (end) => end.before(await extra, { html: true }));
			}
		})
		.transform(page);
}

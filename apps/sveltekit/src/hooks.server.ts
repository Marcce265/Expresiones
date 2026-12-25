import type { Handle } from '@sveltejs/kit/hooks';
import nunito from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?url';
import { snapshotUrl } from '#lib/catalog/api.ts';
import { SEAL_ID, sealMarkup } from '#lib/components/seal-markup.ts';
import sealCss from '#lib/components/seal.css?inline';
import { supabaseCheck, supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';

/** De dónde pide el catálogo el guion de `app.html`, antes de que baje el resto del código. */
const catalog = supabaseCheck.ok ? snapshotUrl({ url: supabaseUrl, publishableKey: supabasePublishableKey }) : '';

/**
 * Los productos se arman en el navegador (`200.html`): sin esto, quien abre un enlace directo ve la pantalla en
 * blanco hasta que baja el código. El sello espera ahí (`--intro` largo) y `SealLoader.svelte` le da la salida.
 */
const seal =
	`<style>@font-face{font-family:'Nunito Variable';font-weight:200 1000;font-display:swap;src:url(${nunito}) format('woff2')}${sealCss}</style>` +
	`<div id="${SEAL_ID}" class="sello-tienda" style="--intro:60s" role="status" data-testid="store-loading">${sealMarkup}</div>`;

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) => {
			const page = html.replace('%catalogo%', catalog.replaceAll('&', '&amp;').replaceAll('"', '&quot;'));
			return event.url.pathname === '/[fallback]' ? page.replace('<div style="display: contents">', (root) => seal + root) : page;
		}
	});

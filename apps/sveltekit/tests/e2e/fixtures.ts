import { expect, test as base, type Page, type Request } from '@playwright/test';

export { expect, type Page, type Request } from '@playwright/test';

/** Escritura que la página envió a Supabase (base, Auth o Storage) durante la prueba. */
export interface SentWrite {
	method: string;
	url: string;
	body: unknown;
}

/** PNG transparente de 1x1 para las teselas de OpenStreetMap (los mapas no dependen de la red). */
const BLANK_TILE = Uint8Array.from(
	atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
	(char) => char.charCodeAt(0)
);

/**
 * Todas las pruebas E2E usan este `test`:
 * - intercepta las escrituras públicas (`rpc/record_*` y `legal_consents`) para que las pruebas
 *   nunca escriban métricas ni consentimientos en la base real. Una prueba puede registrar su
 *   propia ruta después; Playwright aplica primero la última registrada;
 * - falla si alguna escritura (no GET; las lecturas `rpc/get_*` son POST pero de solo lectura) a `/rest/v1/`, `/auth/v1/` o `/storage/v1/` salió sin pasar por una ruta interceptada;
 * - sirve teselas vacías de OpenStreetMap;
 * - marca la guía de Jashy como vista (salvo `showTour: true`) para que no tape la pantalla;
 * - `sent` lista las escrituras interceptadas, para comprobar su contenido.
 */
export const test = base.extend<{ firstVisit: boolean; showTour: boolean; sent: SentWrite[] }>({
	firstVisit: [false, { option: true }],
	showTour: [false, { option: true }],
	sent: async ({}, use) => {
		await use([]);
	},
	page: async ({ page, firstVisit, showTour, sent }, use) => {
		// Las pruebas funcionales simulan una visita recurrente salvo que pidan la primera.
		if (!firstVisit) {
			await page.addInitScript(() => {
				try {
					sessionStorage.setItem('exp-tienda-carga-vista', '1');
					sessionStorage.setItem('exp-carga-vista', '1');
				} catch {
					// Navegación sin almacenamiento.
				}
			});
		}
		const routed = new Set<Request>();
		const writes: Request[] = [];

		page.on('request', (request) => {
			const method = request.method();
			const url = request.url();
			// Escrituras a la base (`/rest/v1/`, salvo las RPC de lectura `get_*`), a Auth (`/auth/v1/`) y a
			// Storage (`/storage/v1/`): ninguna puede salir de una prueba sin pasar por una ruta simulada.
			const guarded =
				(url.includes('/rest/v1/') && !/\/rpc\/get_/.test(url)) ||
				url.includes('/auth/v1/') ||
				url.includes('/storage/v1/');
			if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && guarded) {
				writes.push(request);
				let body: unknown = null;
				try {
					body = request.postDataJSON();
				} catch {
					body = request.postData();
				}
				sent.push({ method, url: request.url(), body });
			}
		});

		// Toda ruta registrada (también las de cada prueba) cuenta como interceptación.
		const register = page.route.bind(page) as Page['route'];
		page.route = ((url, handler, options) =>
			register(
				url,
				(route, request) => {
					routed.add(request);
					return handler(route, request);
				},
				options
			)) as Page['route'];

		await page.route('**/rest/v1/{rpc/record_*,legal_consents*}', (route) => route.fulfill({ status: 204, body: '' }));
		await page.route('**/tile.openstreetmap.org/**', (route) =>
			route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_TILE })
		);
		// WhatsApp se abre de verdad en una pestaña nueva (sin simular `window.open`), pero sin salir a internet.
		await page.context().route('https://wa.me/**', (route) =>
			route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>WhatsApp</title>' })
		);
		if (!showTour) {
			await page.addInitScript(() => {
				try {
					window.localStorage.setItem('expresiones.guide.onboarding_seen.v2', 'true');
				} catch {
					// Sin almacenamiento.
				}
			});
		}

		await use(page);

		expect(
			writes.filter((request) => !routed.has(request)).map((request) => `${request.method()} ${request.url()}`),
			'escrituras a la base sin interceptar'
		).toEqual([]);
	}
});

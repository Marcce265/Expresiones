/**
 * Google Analytics 4 (gratis), solo con consentimiento y sin publicidad. Como `clarity.ts`, no importa nada
 * del entorno para poder probarse solo.
 *
 * Su «medición mejorada» lee la dirección de los enlaces que se tocan: ningún enlace de la tienda puede llevar
 * datos del cliente (el de la cotización se abre con un botón, ver `Gracias.svelte`).
 */
type GoogleWindow = Window & { dataLayer?: unknown[] } & Record<`ga-disable-${string}`, boolean | undefined>;

/** ID de medición (p. ej. `G-ABC123DEF4`). */
export function validGoogleId(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const id = raw.trim().toUpperCase();
	return /^G-[A-Z0-9]{6,14}$/.test(id) ? id : null;
}

/** `gtag` exige el objeto `arguments` tal cual: con un arreglo no reconoce la orden. */
const gtag = (win: GoogleWindow): ((...order: unknown[]) => void) =>
	function () {
		(win.dataLayer ??= []).push(arguments);
	};

export function loadGoogle(id: string, doc: Document = document, win = window as unknown as GoogleWindow): boolean {
	const valid = validGoogleId(id);
	if (valid === null) return false;
	win[`ga-disable-${valid}`] = false;
	if (doc.getElementById('google-script') !== null) {
		gtag(win)('consent', 'update', { analytics_storage: 'granted' });
		return true;
	}
	gtag(win)('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
	gtag(win)('js', new Date());
	gtag(win)('config', valid, { allow_google_signals: false, allow_ad_personalization_signals: false });
	const script = doc.createElement('script');
	script.id = 'google-script';
	script.async = true;
	script.src = `https://www.googletagmanager.com/gtag/js?id=${valid}`;
	(doc.head ?? doc.documentElement).appendChild(script);
	return true;
}

/** Al retirar el permiso deja de enviar y se borran sus cookies. */
export function stopGoogle(id: string, doc: Document = document, win = window as unknown as GoogleWindow): void {
	win[`ga-disable-${id}`] = true;
	if (win.dataLayer) gtag(win)('consent', 'update', { analytics_storage: 'denied' });
	const host = win.location?.hostname ?? '';
	for (const entry of doc.cookie.split(';')) {
		const name = entry.split('=')[0]!.trim();
		if (!/^_ga(_|$)/.test(name)) continue;
		for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) doc.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
	}
}

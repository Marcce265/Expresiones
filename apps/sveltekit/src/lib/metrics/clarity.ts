/**
 * Mapa de calor con Microsoft Clarity (gratis), solo con consentimiento. Este módulo no importa
 * nada del entorno ni de la tienda para poder probarse solo; el ID llega por parámetro.
 *
 * Clarity solo se carga si: (a) hay un ID de proyecto, (b) la persona aceptó y (c) no es /admin.
 */
export const ANALYTICS_CONSENT_KEY = 'expresiones.analytics_consent.v1';
/** Sube si cambia lo que se pide aceptar: así se vuelve a preguntar. 2: se sumó Google Analytics. */
export const ANALYTICS_CONSENT_VERSION = 2;

export type AnalyticsChoice = 'accepted' | 'necessary';

export interface AnalyticsConsent {
	choice: AnalyticsChoice;
	version: number;
	at: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Los ID de proyecto de Clarity son alfanuméricos cortos (p. ej. `abc123xyz9`). */
export function validClarityId(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const id = raw.trim();
	return /^[a-z0-9]{6,20}$/i.test(id) ? id : null;
}

/** `true` en rutas del panel: ahí Clarity nunca se carga. */
export function isAdminPath(pathname: string): boolean {
	return pathname === '/admin' || pathname.startsWith('/admin/');
}

/** Elección guardada y vigente (misma versión), o `null` si falta, es antigua o está dañada. */
export function readAnalyticsConsent(store: Store): AnalyticsConsent | null {
	try {
		const raw = store.getItem(ANALYTICS_CONSENT_KEY);
		if (raw === null) return null;
		const parsed = JSON.parse(raw) as Partial<AnalyticsConsent> | null;
		if (!parsed || parsed.version !== ANALYTICS_CONSENT_VERSION) return null;
		if (parsed.choice !== 'accepted' && parsed.choice !== 'necessary') return null;
		return { choice: parsed.choice, version: parsed.version, at: String(parsed.at ?? '') };
	} catch {
		return null;
	}
}

export function saveAnalyticsConsent(store: Store, choice: AnalyticsChoice, now = new Date()): AnalyticsConsent {
	const consent: AnalyticsConsent = { choice, version: ANALYTICS_CONSENT_VERSION, at: now.toISOString() };
	try {
		store.setItem(ANALYTICS_CONSENT_KEY, JSON.stringify(consent));
	} catch {
		// Sin almacenamiento la elección vale solo para esta visita.
	}
	return consent;
}

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };
type ClarityWindow = Window & { clarity?: ClarityFn };

/**
 * Carga el script oficial (`https://www.clarity.ms/tag/<ID>`), sin script en línea (la política de
 * seguridad no lo permite) y avisa del consentimiento con la API `consentv2` (la antigua
 * `clarity('consent')` está en desuso): analítica concedida, publicidad denegada. Es idempotente.
 */
export function loadClarity(id: string, doc: Document = document, win: ClarityWindow = window): boolean {
	const valid = validClarityId(id);
	if (valid === null) return false;
	if (doc.getElementById('clarity-script') !== null) {
		setClarityConsent(true, win);
		return true;
	}
	win.clarity =
		win.clarity ??
		function (...args: unknown[]) {
			(win.clarity!.q = win.clarity!.q ?? []).push(args);
		};
	setClarityConsent(true, win);
	const script = doc.createElement('script');
	script.id = 'clarity-script';
	script.async = true;
	script.src = `https://www.clarity.ms/tag/${valid}`;
	(doc.head ?? doc.documentElement).appendChild(script);
	return true;
}

/** Comunica la elección a Clarity; al retirar el permiso Clarity borra sus cookies. */
export function setClarityConsent(granted: boolean, win: ClarityWindow = window): void {
	if (typeof win.clarity !== 'function') return;
	win.clarity('consentv2', {
		ad_Storage: 'denied',
		analytics_Storage: granted ? 'granted' : 'denied'
	});
}

/**
 * ID que se usa: el configurado en el entorno. Solo en navegadores automatizados (pruebas,
 * `navigator.webdriver`) se acepta uno puesto por la prueba en `window.__CLARITY_TEST_ID__`;
 * así las pruebas verifican la carga sin llamar a Microsoft y sin cambiar el comportamiento real.
 */
export function resolveClarityId(configured: string | null, win: Window & { __CLARITY_TEST_ID__?: unknown } = window): string | null {
	if (configured !== null) return configured;
	return win.navigator?.webdriver ? validClarityId(win.__CLARITY_TEST_ID__) : null;
}

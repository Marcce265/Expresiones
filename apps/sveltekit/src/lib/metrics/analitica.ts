import { PUBLIC_CLARITY_ID, PUBLIC_GOOGLE_ID } from '$app/env/public';
import { loadClarity, resolveClarityId, setClarityConsent, validClarityId } from './clarity.ts';
import { loadGoogle, stopGoogle, validGoogleId } from './google.ts';

/** Herramientas de analítica configuradas; se activan y se retiran juntas, con un solo permiso. */
export interface Analytics {
	clarity: string | null;
	google: string | null;
}

/** En pruebas automáticas valen los ID que ponga la prueba: nunca se llama a Microsoft ni a Google. */
export function configuredAnalytics(win: Window & { __CLARITY_TEST_ID__?: unknown; __GOOGLE_TEST_ID__?: unknown } = window): Analytics | null {
	const clarity = resolveClarityId(validClarityId(PUBLIC_CLARITY_ID), win);
	const google = validGoogleId(PUBLIC_GOOGLE_ID) ?? (win.navigator?.webdriver ? validGoogleId(win.__GOOGLE_TEST_ID__) : null);
	return clarity === null && google === null ? null : { clarity, google };
}

export const toolNames = (tools: Analytics): string => [tools.google && 'Google Analytics', tools.clarity && 'Microsoft Clarity'].filter(Boolean).join(' y ');

/** Espera a que la tienda termine de cargar: medir no le quita velocidad a nadie. */
export function startAnalytics(tools: Analytics): void {
	const start = (): void => {
		if (tools.clarity) loadClarity(tools.clarity);
		if (tools.google) loadGoogle(tools.google);
	};
	if (document.readyState === 'complete') start();
	else addEventListener('load', start, { once: true });
}

export function stopAnalytics(tools: Analytics): void {
	setClarityConsent(false);
	if (tools.google) stopGoogle(tools.google);
}

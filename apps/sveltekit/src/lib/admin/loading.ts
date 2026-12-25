/** Decide cómo sale la pantalla de carga del admin. */
export const LOADING_SEEN_KEY = 'exp-carga-vista';
export const EXIT_FULL_MS = 1020; // fondo: 760 ms de retraso + 260 ms
export const EXIT_SHORT_MS = 200;
/** El panel conserva su entrada de 2,5 s; la de la tienda dura 1 s (`seal-timing.ts`). */
export const INTRO_MIN_MS = 2500 - EXIT_FULL_MS;

export type ExitKind = 'full' | 'short';

interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/**
 * Salida completa (letras que se van, ramo que se acerca) la primera vez de la sesión, también con
 * «reducir movimiento» (más suave por CSS). Al recargar en la misma sesión, fundido corto.
 */
export function chooseExit(storage: StorageLike | null, force = false): ExitKind {
	try {
		if (!force && storage?.getItem(LOADING_SEEN_KEY)) return 'short';
		storage?.setItem(LOADING_SEEN_KEY, '1');
	} catch {
		// Sin almacenamiento conservamos la duración de la primera visita.
	}
	return 'full';
}

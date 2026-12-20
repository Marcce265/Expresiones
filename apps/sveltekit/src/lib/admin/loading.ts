/** Decide cómo sale la pantalla de carga del admin. */
export const LOADING_SEEN_KEY = 'exp-carga-vista';
export const EXIT_FULL_MS = 1020; // fondo: 760 ms de retraso + 260 ms
export const EXIT_SHORT_MS = 200;
/** Una vuelta completa del anillo de letras: lo mínimo que se ve la precarga. */
export const INTRO_MIN_MS = 2600;

export type ExitKind = 'full' | 'short' | 'reduced';

interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/**
 * Salida completa (letras que se van, ramo que se acerca) la primera vez de la sesión, también con
 * «reducir movimiento» (más suave por CSS). Al recargar en la misma sesión, fundido corto.
 */
export function chooseExit(storage: StorageLike | null, reducedMotion: boolean): ExitKind {
	void reducedMotion;
	try {
		if (storage?.getItem(LOADING_SEEN_KEY)) return 'short';
		storage?.setItem(LOADING_SEEN_KEY, '1');
	} catch {
		return 'short';
	}
	return 'full';
}

export function exitDuration(kind: ExitKind): number {
	return kind === 'full' ? EXIT_FULL_MS : EXIT_SHORT_MS;
}

/** Decide cómo sale la pantalla de carga del admin. */
export const LOADING_SEEN_KEY = 'exp-carga-vista';
export const EXIT_FULL_MS = 1020; // fondo: 760 ms de retraso + 260 ms
export const EXIT_SHORT_MS = 200;

export type ExitKind = 'full' | 'short' | 'reduced';

interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/**
 * Salida completa (letras, ramo que crece) solo la primera vez de la sesión; después, fundido corto.
 * Con movimiento reducido siempre fundido de 200 ms. Marca la sesión como vista al elegir `full`.
 */
export function chooseExit(storage: StorageLike | null, reducedMotion: boolean): ExitKind {
	if (reducedMotion) return 'reduced';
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

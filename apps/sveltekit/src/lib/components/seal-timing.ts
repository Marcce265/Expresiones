/** Desde que aparece el sello hasta el final del fundido, incluida la salida. */
export const SEAL_TOTAL_MS = 2500;
export const STORE_INTRO_MS = SEAL_TOTAL_MS - 820;

/**
 * El CSS empieza con el primer render, incluso antes de la hidratación.
 * Observar la animación del fondo evita iniciar otro plazo al montar Svelte.
 */
export function watchSeal(node: HTMLElement, done: () => void) {
	const fade = node.getAnimations()[0];
	if (!fade) {
		done();
		return;
	}
	let mounted = true;
	const finish = () => {
		if (mounted) done();
	};
	void fade.finished.then(finish, finish);
	return () => { mounted = false; };
}

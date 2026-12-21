/**
 * Lleva la vista al primer elemento con error de un formulario (en orden visual del documento).
 * Busca `[data-invalid]` dentro de `root`; si es un campo (o contiene uno) lo enfoca sin saltar.
 * Deja margen arriba (aviso superior) y abajo (barra flotante). Sin animación con «reducir movimiento».
 */
export const ERROR_MARGIN_TOP = 96;
export const ERROR_MARGIN_BOTTOM = 120;

export function scrollToFirstError(root: ParentNode = document): HTMLElement | null {
	const target = root.querySelector<HTMLElement>('[data-invalid]');
	if (!target) return null;
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const rect = target.getBoundingClientRect();
	const viewport = window.innerHeight;
	const tooHigh = rect.top < ERROR_MARGIN_TOP;
	const tooLow = rect.bottom > viewport - ERROR_MARGIN_BOTTOM;
	if (tooHigh || tooLow) {
		const top = Math.max(0, window.scrollY + rect.top - ERROR_MARGIN_TOP);
		window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
	}
	const field = target.matches('input, textarea, select, button')
		? target
		: target.querySelector<HTMLElement>('input, textarea, select');
	field?.focus({ preventScroll: true });
	return target;
}

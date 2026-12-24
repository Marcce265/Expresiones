/** Comportamiento común de las capas (carrito y buscador): foco adentro y fondo quieto. */
export function trapTab(event: KeyboardEvent, panel: HTMLElement): void {
	const items = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')].filter(
		(el) => el.getClientRects().length > 0 && el.tabIndex >= 0
	);
	if (items.length === 0) return;
	const first = items[0]!;
	const last = items[items.length - 1]!;
	const active = document.activeElement;
	if (!panel.contains(active)) {
		event.preventDefault();
		first.focus();
	} else if (event.shiftKey && active === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && active === last) {
		event.preventDefault();
		first.focus();
	}
}

/** El fondo no se desplaza mientras haya una capa abierta. Devuelve cómo soltarlo. */
export function lockScroll(): () => void {
	const { body, documentElement } = document;
	const previous = { overflow: body.style.overflow, padding: body.style.paddingRight };
	const gap = window.innerWidth - documentElement.clientWidth;
	body.style.overflow = 'hidden';
	if (gap > 0) body.style.paddingRight = `${gap}px`;
	return () => {
		body.style.overflow = previous.overflow;
		body.style.paddingRight = previous.padding;
	};
}

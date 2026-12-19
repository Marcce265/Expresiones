/**
 * Diálogos modales del panel: una sola gestión de foco para todos.
 *
 * - Al abrir, el foco entra al diálogo (al elemento con `data-autofocus` o al primero enfocable).
 * - Tab y Shift+Tab quedan dentro del diálogo.
 * - Escape llama a `onclose` (solo el diálogo de más arriba, si hay varios abiertos).
 * - Al cerrar, el foco vuelve al control que lo abrió.
 */
export interface ModalOptions {
	/** Escape (y el botón atrás del teléfono, si quien lo usa lo conecta). Sin función, Escape no hace nada. */
	onclose?: () => void;
}

const FOCUSABLE = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])'
].join(',');

interface Entry {
	node: HTMLElement;
	options: () => ModalOptions;
}
const stack: Entry[] = [];

export function focusableIn(node: HTMLElement): HTMLElement[] {
	return [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
		(element) => !element.closest('[inert]') && element.getClientRects().length > 0
	);
}

/** ¿Hay algún diálogo abierto? (para que el panel no reaccione a Escape o al botón atrás por debajo). */
export function modalOpen(): boolean {
	return stack.length > 0;
}

/**
 * Botón atrás del teléfono: pide cerrar el diálogo de más arriba como si se pulsara Escape
 * (cada diálogo decide si pregunta antes de descartar). Devuelve `true` si había uno.
 */
export function closeTopModal(): boolean {
	const top = stack.at(-1);
	if (!top) return false;
	top.options().onclose?.();
	return true;
}

export function modal(node: HTMLElement, options: ModalOptions = {}) {
	let current = options;
	const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	const entry: Entry = { node, options: () => current };
	stack.push(entry);

	queueMicrotask(() => {
		if (!node.isConnected || node.contains(document.activeElement)) return;
		const target =
			node.querySelector<HTMLElement>('[data-autofocus]') ?? focusableIn(node)[0] ?? node;
		if (target === node && !node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
		target.focus({ preventScroll: target === node });
	});

	function keydown(event: KeyboardEvent) {
		if (stack.at(-1) !== entry) return;
		if (event.key === 'Escape' && current.onclose) {
			event.preventDefault();
			event.stopPropagation();
			current.onclose();
			return;
		}
		if (event.key !== 'Tab') return;
		const items = focusableIn(node);
		if (items.length === 0) {
			event.preventDefault();
			return;
		}
		const first = items[0];
		const last = items[items.length - 1];
		const active = document.activeElement;
		if (event.shiftKey && (active === first || !node.contains(active))) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && (active === last || !node.contains(active))) {
			event.preventDefault();
			first.focus();
		}
	}
	document.addEventListener('keydown', keydown, true);

	return {
		update(next: ModalOptions = {}) {
			current = next;
		},
		destroy() {
			document.removeEventListener('keydown', keydown, true);
			const index = stack.lastIndexOf(entry);
			if (index >= 0) stack.splice(index, 1);
			// Tras el cierre (cuando el fondo ya dejó de estar `inert`): al control que lo abrió o,
			// si ya no existe (p. ej. un menú que se cerró), al título de la sección actual.
			setTimeout(() => {
				const active = document.activeElement;
				// El foco ya está en otro sitio útil (p. ej. el título de la sección a la que se fue).
				if (active && active !== document.body && active.isConnected) return;
				const fallback = document.querySelector<HTMLElement>(
					'[data-testid="admin-main"] .admin-section-title'
				);
				const target = opener?.isConnected && !opener.closest('[inert]') ? opener : fallback;
				target?.focus({ preventScroll: true });
			}, 0);
		}
	};
}

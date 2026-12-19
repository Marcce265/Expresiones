import { modal } from '../../dialog.ts';

export interface SheetOptions {
	/** Escape, toque fuera del diálogo o botón atrás del teléfono. */
	onclose?: () => void;
}

/**
 * `<dialog>` nativo abierto con `showModal()` (como el HTML aprobado: capa superior, fondo con
 * desenfoque y página de fondo inerte). Se registra en la pila de `modal` para que Escape y el
 * botón atrás cierren solo el de más arriba y el foco vuelva al control que lo abrió.
 */
export function sheet(node: HTMLDialogElement, options: SheetOptions = {}) {
	let current = options;
	const stack = modal(node, { onclose: () => current.onclose?.() });
	if (!node.open) node.showModal();
	node.scrollTop = 0;

	const cancel = (event: Event) => {
		event.preventDefault();
		current.onclose?.();
	};
	const click = (event: MouseEvent) => {
		if (event.target !== node) return;
		const box = node.getBoundingClientRect();
		const outside =
			event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
		if (outside) current.onclose?.();
	};
	node.addEventListener('cancel', cancel);
	node.addEventListener('click', click);

	return {
		update(next: SheetOptions = {}) {
			current = next;
			stack.update({ onclose: () => current.onclose?.() });
		},
		destroy() {
			node.removeEventListener('cancel', cancel);
			node.removeEventListener('click', click);
			if (node.open) node.close();
			stack.destroy();
		}
	};
}

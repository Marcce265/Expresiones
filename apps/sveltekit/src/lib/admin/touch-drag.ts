/**
 * Arrastre con el dedo (`LongPressDraggable` de Flutter): mantener presionado ~250 ms y arrastrar sobre
 * otro elemento con `data-drop-id`. El ratón sigue usando el arrastre HTML5 de cada componente.
 */
export interface TouchDragOptions {
	enabled: boolean;
	delay?: number;
	onstart: () => void;
	ondrop: (targetId: string) => void;
}

export function touchDrag(node: HTMLElement, options: TouchDragOptions) {
	let current = options;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let active = false;
	let startX = 0;
	let startY = 0;
	let over: HTMLElement | null = null;

	const block = (event: Event) => {
		if (active) event.preventDefault();
	};
	const target = (x: number, y: number): HTMLElement | null => {
		const found = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-id]') ?? null;
		return found && found !== node.closest('[data-drop-id]') ? found : null;
	};
	const mark = (next: HTMLElement | null) => {
		if (over === next) return;
		over?.style.removeProperty('outline');
		next?.style.setProperty('outline', '2px solid var(--color-ink)');
		over = next;
	};
	const finish = () => {
		clearTimeout(timer);
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', cancel);
		window.removeEventListener('touchmove', block);
		node.style.removeProperty('opacity');
		mark(null);
		active = false;
	};
	const move = (event: PointerEvent) => {
		if (!active) {
			if (Math.hypot(event.clientX - startX, event.clientY - startY) > 8) finish();
			return;
		}
		mark(target(event.clientX, event.clientY));
	};
	const up = (event: PointerEvent) => {
		const wasActive = active;
		const id = wasActive ? target(event.clientX, event.clientY)?.dataset.dropId : undefined;
		finish();
		if (id) current.ondrop(id);
	};
	const cancel = () => finish();
	const down = (event: PointerEvent) => {
		if (!current.enabled || event.pointerType === 'mouse') return;
		startX = event.clientX;
		startY = event.clientY;
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
		timer = setTimeout(() => {
			active = true;
			node.style.opacity = '0.3';
			window.addEventListener('touchmove', block, { passive: false });
			navigator.vibrate?.(10);
			current.onstart();
		}, current.delay ?? 250);
	};
	const menu = (event: Event) => {
		if (current.enabled) event.preventDefault();
	};
	node.addEventListener('pointerdown', down);
	node.addEventListener('contextmenu', menu);
	return {
		update(next: TouchDragOptions) {
			current = next;
		},
		destroy() {
			finish();
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('contextmenu', menu);
		}
	};
}

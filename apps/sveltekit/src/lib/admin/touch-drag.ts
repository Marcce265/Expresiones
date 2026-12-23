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

const EDGE = 64;
const MAX_STEP = 18;

/** Velocidad de desplazamiento (px por fotograma) según lo cerca que está el dedo del borde; 0 si está lejos. */
export function autoScrollStep(pointerY: number, top: number, bottom: number, edge = EDGE, maxStep = MAX_STEP): number {
	if (pointerY < top + edge) return -Math.ceil((Math.min(edge, top + edge - pointerY) / edge) * maxStep);
	if (pointerY > bottom - edge) return Math.ceil((Math.min(edge, pointerY - (bottom - edge)) / edge) * maxStep);
	return 0;
}

export function touchDrag(node: HTMLElement, options: TouchDragOptions) {
	let current = options;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let active = false;
	let startX = 0;
	let startY = 0;
	let over: HTMLElement | null = null;
	let lastX = 0;
	let lastY = 0;
	let frame = 0;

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
	/** Contenedor que se desplaza: el del editor si se arrastra dentro de él, si no el panel principal. */
	const scroller = (): HTMLElement | null => {
		for (let box = node.closest<HTMLElement>('[data-drag-scroll]'); box; box = box.parentElement?.closest<HTMLElement>('[data-drag-scroll]') ?? null) {
			if (box.scrollHeight > box.clientHeight && getComputedStyle(box).overflowY !== 'visible') return box;
		}
		return node.closest<HTMLElement>('[data-testid="editor-scroll"]') ?? document.querySelector<HTMLElement>('[data-testid="admin-main"]');
	};
	const tick = () => {
		frame = 0;
		if (!active) return;
		const box = scroller();
		if (box) {
			const rect = box.getBoundingClientRect();
			const step = autoScrollStep(lastY, rect.top, rect.bottom);
			if (step !== 0) {
				box.scrollTop += step;
				mark(target(lastX, lastY));
			}
		}
		frame = requestAnimationFrame(tick);
	};
	const finish = () => {
		clearTimeout(timer);
		if (frame) cancelAnimationFrame(frame);
		frame = 0;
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
		lastX = event.clientX;
		lastY = event.clientY;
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
				lastX = startX;
				lastY = startY;
				frame = requestAnimationFrame(tick);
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

<script lang="ts">
	/**
	 * Foto que se mueve y se acerca en su propio sitio, como en Canva: se toca, se arrastra con un dedo y se
	 * acerca con dos dedos, la rueda o las esquinas. Lo que queda fuera del marco se ve más claro.
	 */
	import { maxZoom, movePhoto, photoBoxStyle, sameFrame, tightAxes, zoomPhoto, type Point } from '../../photo-move.ts';
	import { photoUrl, type LocalPhoto } from '../../fichas-store.ts';
	import type { PhotoFrame } from '../../images.ts';

	interface Props {
		photo: LocalPhoto;
		active: boolean;
		disabled?: boolean;
		/** Nombre accesible de la foto. */
		label: string;
		onopen: () => void;
		/** `fresh`: empieza un cambio nuevo, para que «Deshacer» lo quite de una sola vez. */
		onframe: (frame: PhotoFrame, fresh: boolean) => void;
		ondone: () => void;
	}
	let { photo, active, disabled = false, label, onopen, onframe, ondone }: Props = $props();

	/** Parte del recuadro que ocupa el marco al mover: alrededor se ve lo que sobra. */
	const FRAME = 0.75;
	/** Movimiento a partir del cual es un arrastre y no un toque. */
	const START = 6;
	/** Los pasos seguidos de rueda o teclado se deshacen juntos. */
	const BURST_MS = 600;

	let stage: HTMLElement | undefined = $state();
	/** Encuadre durante el gesto; al soltar pasa a la ficha. */
	let live = $state.raw<PhotoFrame | null>(null);
	const frame = $derived<PhotoFrame>(live ?? photo);

	const pointers = new Map<number, Point>();
	let gesture: { from: PhotoFrame; points: Point[]; corner: boolean; grow: { x: boolean; y: boolean } | null } | null = null;
	let lastStep = 0;

	/** Punto de la pantalla en marcos, desde el centro. */
	function pointOf(event: { clientX: number; clientY: number }): Point {
		const box = stage!.getBoundingClientRect();
		const side = box.width * FRAME;
		return { x: (event.clientX - box.left - box.width / 2) / side, y: (event.clientY - box.top - box.height / 2) / side };
	}
	const middle = (points: Point[]): Point => ({ x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 });
	const apart = (points: Point[]) => Math.max(0.01, Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y));

	/** Cada dedo que entra o sale empieza a contar desde donde quedó la foto. */
	function restart(corner: boolean) {
		const points = [...pointers.values()].slice(0, 2);
		gesture = points.length === 0 ? null : { from: frame, points, corner: corner && points.length === 1, grow: null };
	}
	function down(event: PointerEvent) {
		if (!active || disabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
		event.preventDefault();
		stage!.focus({ preventScroll: true });
		try {
			stage!.setPointerCapture(event.pointerId);
		} catch {
			// El dedo ya se levantó: no hay nada que seguir.
			return;
		}
		pointers.set(event.pointerId, pointOf(event));
		restart((event.target as HTMLElement).closest('[data-corner]') !== null);
	}
	function move(event: PointerEvent) {
		if (!gesture || !pointers.has(event.pointerId)) return;
		pointers.set(event.pointerId, pointOf(event));
		const { from, points } = gesture;
		const now = [...pointers.values()].slice(0, 2);
		if (now.length === 2 && points.length === 2) {
			const [start, end] = [middle(points), middle(now)];
			live = movePhoto(photo, zoomPhoto(photo, from, apart(now) / apart(points), start), { x: end.x - start.x, y: end.y - start.y });
			return;
		}
		const [start, end] = [points[0]!, now[0]!];
		if (gesture.corner) {
			live = zoomPhoto(photo, from, Math.hypot(end.x, end.y) / Math.max(0.01, Math.hypot(start.x, start.y)));
			return;
		}
		const moved = { x: end.x - start.x, y: end.y - start.y };
		if (!gesture.grow && Math.hypot(moved.x, moved.y) * stage!.clientWidth * FRAME >= START) gesture.grow = tightAxes(photo, from, moved);
		live = movePhoto(photo, from, moved, gesture.grow ?? undefined);
	}
	function up(event: PointerEvent) {
		if (!pointers.delete(event.pointerId)) return;
		restart(false);
		if (gesture) return;
		const next = live;
		live = null;
		if (next && !sameFrame(next, photo)) onframe(next, true);
	}
	/** Rueda y teclado: cada paso se guarda al momento. */
	function nudge(next: PhotoFrame) {
		if (gesture || sameFrame(next, photo)) return;
		const now = Date.now();
		onframe({ zoom: next.zoom, x: next.x, y: next.y }, now - lastStep > BURST_MS);
		lastStep = now;
	}
	function wheel(event: WheelEvent) {
		if (!active || disabled) return;
		event.preventDefault();
		const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
		// En un panel táctil, separar dos dedos llega como rueda con Ctrl y pasos pequeños.
		nudge(zoomPhoto(photo, frame, Math.exp(-pixels * (event.ctrlKey ? 0.01 : 0.0015)), pointOf(event)));
	}
	const arrows: Record<string, Point> = { ArrowLeft: { x: -0.03, y: 0 }, ArrowRight: { x: 0.03, y: 0 }, ArrowUp: { x: 0, y: -0.03 }, ArrowDown: { x: 0, y: 0.03 } };
	function key(event: KeyboardEvent) {
		if (!active || disabled || event.ctrlKey || event.metaKey || event.altKey) return;
		const arrow = arrows[event.key];
		if (arrow) nudge(movePhoto(photo, frame, arrow, tightAxes(photo, frame, arrow)));
		else if (event.key === '+' || event.key === '=') nudge(zoomPhoto(photo, frame, 1.1));
		else if (event.key === '-') nudge(zoomPhoto(photo, frame, 1 / 1.1));
		else if (event.key === 'Enter') ondone();
		else return;
		event.preventDefault();
	}

	/** Mientras se mueve la foto, ni la página baja ni Safari acerca toda la pantalla. */
	function still(node: HTMLElement) {
		const block = (event: Event) => {
			if (active && event.cancelable) event.preventDefault();
		};
		node.addEventListener('touchmove', block, { passive: false });
		node.addEventListener('gesturestart', block);
		return {
			destroy() {
				node.removeEventListener('touchmove', block);
				node.removeEventListener('gesturestart', block);
			}
		};
	}
	$effect(() => {
		if (active) stage?.focus({ preventScroll: true });
		else {
			pointers.clear();
			gesture = null;
			live = null;
		}
	});
	/** Tocar fuera de la foto también termina; «Deshacer» no. */
	function outside(event: MouseEvent) {
		const target = event.target as Element;
		if (active && stage && !stage.contains(target) && !target.closest('[data-keep-moving]')) ondone();
	}
</script>

<svelte:window onclickcapture={outside} />

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class={['mover', active && 'activo']}
	bind:this={stage}
	role="group"
	aria-label={active ? `Mover ${label}. Flechas para mover, más y menos para acercar` : label}
	tabindex={active ? 0 : undefined}
	data-testid="photo-mover"
	data-zoom={frame.zoom}
	data-x={frame.x}
	data-y={frame.y}
	style:--marco={FRAME}
	use:still
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	onwheel={wheel}
	onkeydown={key}
>
	<div class="capa"><img src={photoUrl(photo)} alt="" draggable="false" style={photoBoxStyle(photo, frame)} /></div>
	<div class="marco" aria-hidden="true">
		{#if active}
			{#each ['no', 'ne', 'so', 'se'] as corner (corner)}<i class={['esquina', corner, frame.zoom >= maxZoom && 'tope']} data-corner={corner}></i>{/each}
		{/if}
	</div>
	{#if !active}<button type="button" class="tocar" aria-label="Mover {label}" data-testid="photo-move" {disabled} onclick={onopen}></button>{/if}
</div>

<style>
	.mover {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: inherit;
		outline: none;
	}
	.activo {
		touch-action: none;
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.activo:active {
		cursor: grabbing;
	}
	.capa,
	.marco {
		position: absolute;
		inset: 0;
		transition: transform 0.2s cubic-bezier(0.23, 1, 0.32, 1);
	}
	.activo .capa {
		transform: scale(var(--marco));
	}
	img {
		position: absolute;
		max-width: none;
		pointer-events: none;
		user-select: none;
	}
	/* El marco oscurece hacia fuera; al terminar crece hasta el borde y desaparece. */
	.marco {
		pointer-events: none;
		inset: 12.5%;
		transform: scale(calc(1 / var(--marco)));
		box-shadow: 0 0 0 400px #fff3f3a6;
		outline: 2px solid var(--rosa);
		opacity: 0;
		transition: transform 0.2s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.2s ease-out;
	}
	.activo .marco {
		transform: none;
		opacity: 1;
	}
	.activo:focus-visible .marco {
		outline-width: 3px;
	}
	.esquina {
		position: absolute;
		width: 44px;
		height: 44px;
		pointer-events: auto;
		display: grid;
		place-items: center;
		touch-action: none;
	}
	.esquina::after {
		content: '';
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: #fff;
		border: 2.5px solid var(--rosa);
		box-shadow: 0 1px 4px #3b252955;
	}
	.esquina.tope::after {
		background: var(--pastel);
	}
	.no { left: -22px; top: -22px; cursor: nwse-resize; }
	.ne { right: -22px; top: -22px; cursor: nesw-resize; }
	.so { left: -22px; bottom: -22px; cursor: nesw-resize; }
	.se { right: -22px; bottom: -22px; cursor: nwse-resize; }
	.tocar {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border-radius: inherit;
		cursor: grab;
	}
	.tocar:focus-visible {
		outline: 3px solid var(--rosa);
		outline-offset: -3px;
	}
	@media (prefers-reduced-motion: reduce) {
		.capa,
		.marco {
			transition: none;
		}
	}
</style>

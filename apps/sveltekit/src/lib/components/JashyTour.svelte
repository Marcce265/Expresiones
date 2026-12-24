<script lang="ts">
	import { tick } from 'svelte';
	import Trazo from './Trazo.svelte';
	import { trapTab } from '#lib/ui/capa.ts';
	import { cardPlacement, spotlightRect, type Rect } from '#lib/ui/guide.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';

	let screen = $state({ width: 0, height: 0 });
	let rect = $state<Rect | null>(null);
	let card = $state<HTMLDivElement | null>(null);

	const step = $derived(tour.open ? (tour.steps[tour.index] ?? null) : null);

	/** Primer elemento visible con la marca `data-guide` (los ocultos por CSS miden cero). */
	function measure(): void {
		const width = window.innerWidth;
		const height = window.innerHeight;
		screen = { width, height };
		const key = step?.target;
		if (!key) {
			rect = null;
			return;
		}
		let found: Rect | null = null;
		for (const element of document.querySelectorAll<HTMLElement>(`[data-guide="${key}"]`)) {
			const box = element.getBoundingClientRect();
			if (box.width > 0 && box.height > 0) {
				found = { left: box.left, top: box.top, width: box.width, height: box.height };
				break;
			}
		}
		rect = spotlightRect(found, { width, height });
	}

	$effect(() => {
		void step;
		if (!tour.open) return;
		measure();
		void tick().then(() => card?.focus());
	});

	const placement = $derived(cardPlacement(rect, screen));
	function onkeydown(event: KeyboardEvent): void {
		if (!tour.open) return;
		if (event.key === 'Escape') tour.close();
		else if (event.key === 'Tab' && card) trapTab(event, card);
	}
</script>

<svelte:window onresize={() => tour.open && measure()} {onkeydown} />

{#if tour.open && step}
	<div class="guia" data-testid="jashy-tour" role="presentation">
		{#if rect}
			<!-- Sombra con un hueco sobre lo que se señala. -->
			<div
				class="hueco"
				style:left={`${rect.left}px`}
				style:top={`${rect.top}px`}
				style:width={`${rect.width}px`}
				style:height={`${rect.height}px`}
				data-testid="jashy-tour-spotlight"
			></div>
		{:else}
			<div class="fondo" data-testid="jashy-tour-spotlight"></div>
		{/if}
		<div
			bind:this={card}
			class={['carta', placement.mobile && 'cel']}
			style:left={placement.mobile || !placement.onRight ? `${placement.horizontalInset}px` : undefined}
			style:right={placement.mobile || placement.onRight ? `${placement.horizontalInset}px` : undefined}
			style:top={placement.atTop ? `${placement.verticalInset}px` : undefined}
			style:bottom={placement.atTop ? undefined : `${placement.verticalInset}px`}
			role="dialog"
			aria-modal="true"
			aria-label={`Jashy. Paso ${tour.index + 1} de ${tour.steps.length}. ${step.title}. ${step.message}`}
			tabindex="-1"
			data-testid="jashy-guide"
		>
			<img src={step.image} alt="Jashy, asistente de Expresiones" />
			<div>
				<p class="apunte num" data-testid="jashy-tour-counter">{tour.index + 1} de {tour.steps.length}</p>
				<h2 class="subtitulo">{step.title}</h2>
				<p>{step.message}</p>
				<div class="botones">
					<button type="button" class="boton" onclick={() => tour.next()}>{tour.index === tour.steps.length - 1 ? 'Listo' : 'Siguiente'}</button>
					{#if tour.index > 0}<button type="button" class="enl" onclick={() => tour.previous()}>Atrás</button>{/if}
				</div>
			</div>
			<button type="button" class="equis" aria-label="Cerrar guía de Jashy" title="Cerrar guía de Jashy" onclick={() => tour.close()}><Trazo name="x" size={20} /></button>
		</div>
	</div>
{/if}

<style>
	.guia {
		position: fixed;
		z-index: 80;
		inset: 0;
	}
	.fondo {
		position: absolute;
		inset: 0;
		background: #3b1621a8;
	}
	.hueco {
		position: absolute;
		border: 3px solid var(--marfil);
		border-radius: 22px;
		box-shadow: 0 0 0 9999px #3b1621a8;
		transition:
			left 0.26s var(--mueve),
			top 0.26s var(--mueve),
			width 0.26s var(--mueve),
			height 0.26s var(--mueve);
	}
	.carta {
		position: absolute;
		display: grid;
		grid-template-columns: 128px minmax(0, 1fr);
		align-items: end;
		gap: 18px;
		max-width: 500px;
		padding: 22px 24px 22px 18px;
		border-radius: var(--r);
		background: var(--marfil);
		outline: 0;
	}
	.cel {
		grid-template-columns: 84px minmax(0, 1fr);
		gap: 12px;
		padding: 16px 16px 16px 12px;
	}
	img {
		width: 100%;
		aspect-ratio: 1;
		object-fit: contain;
		object-position: bottom;
	}
	h2 {
		margin: 2px 32px 4px 0;
	}
	.botones {
		display: flex;
		align-items: center;
		gap: 20px;
		margin-top: 14px;
	}
	.boton {
		min-height: 46px;
		padding: 0 26px;
	}
	.equis {
		position: absolute;
		top: 4px;
		right: 4px;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
	}
	@media (prefers-reduced-motion: reduce) {
		.hueco {
			transition: none;
		}
	}
</style>

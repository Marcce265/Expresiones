<script lang="ts">
	import type { CatalogFilter } from '#lib/catalog/filtros.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import { calmado } from '#lib/ui/motion.ts';

	interface Props {
		filters: readonly CatalogFilter[];
		selected: string;
		onSelect: (filter: CatalogFilter) => void;
	}
	let { filters, selected, onSelect }: Props = $props();

	let scroller = $state<HTMLElement | null>(null);
	let track = $state<HTMLElement | null>(null);
	let width = $state(0);
	let clip = $state('inset(0 100% 0 0 round 999px)');
	let ready = $state(false);

	// La capa vino, igual a la de abajo, deja ver solo el botón elegido y se desliza hasta él.
	$effect(() => {
		void width;
		void filters;
		const button = track?.querySelector<HTMLElement>(`[data-f="${CSS.escape(selected)}"]`);
		if (!button || !track || !scroller) return;
		clip = `inset(0 ${track.offsetWidth - button.offsetLeft - button.offsetWidth}px 0 ${button.offsetLeft}px round 999px)`;
		scroller.scrollTo({
			left: button.offsetLeft - (scroller.clientWidth - button.offsetWidth) / 2,
			behavior: ready && !calmado() ? 'smooth' : 'auto'
		});
		const frame = requestAnimationFrame(() => (ready = true));
		return () => cancelAnimationFrame(frame);
	});
</script>

<div class="filtros" bind:this={scroller}>
	<div class="capa" bind:this={track} bind:clientWidth={width} role="group" aria-label="Secciones del catálogo">
		{#each filters as filter (filter.key)}
			<button type="button" data-f={filter.key} aria-pressed={filter.key === selected} onclick={() => onSelect(filter)}>{nombre(filter.label)}</button>
		{/each}
		<div class={['cima', ready && 'lista']} style:clip-path={clip} aria-hidden="true">
			{#each filters as filter (filter.key)}<span>{nombre(filter.label)}</span>{/each}
		</div>
	</div>
</div>

<style>
	.filtros {
		position: relative;
		width: max-content;
		max-width: 100%;
		border-radius: 999px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.capa {
		position: relative;
		display: flex;
		width: max-content;
		border-radius: 999px;
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	button,
	span {
		display: inline-flex;
		align-items: center;
		min-height: 46px;
		padding: 0 20px;
		border-radius: 999px;
		font-size: 15px;
		font-weight: 800;
		white-space: nowrap;
	}
	button:focus-visible {
		outline-offset: -3px;
	}
	.cima {
		position: absolute;
		inset: 0;
		display: flex;
		background: var(--vino);
		color: #fff;
		pointer-events: none;
	}
	.lista {
		transition: clip-path 0.26s var(--sale);
	}
	@media (max-width: 760px) {
		.filtros {
			width: 100%;
		}
		.capa {
			width: auto;
			min-width: max-content;
		}
		button,
		span {
			flex: 1 0 auto;
			justify-content: center;
			padding: 0 9px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.lista {
			transition: none;
		}
	}
</style>

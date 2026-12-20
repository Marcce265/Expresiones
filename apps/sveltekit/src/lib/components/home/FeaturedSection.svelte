<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ProductCard from '#lib/components/ProductCard.svelte';
	import type { CatalogTile } from '#lib/catalog/types.ts';

	interface Props {
		title: string;
		tiles: readonly CatalogTile[];
		loading: boolean;
		failed: boolean;
	}
	let { title, tiles, loading, failed }: Props = $props();

	let width = $state(0);
	const compact = $derived(width > 0 && width < 620);

	// Última palabra en cursiva (sin color), como `_FeaturedHeader` de Flutter.
	const heading = $derived.by(() => {
		const trimmed = title.trim();
		const lastSpace = trimmed.lastIndexOf(' ');
		return lastSpace > 0 && lastSpace < trimmed.length - 1
			? { before: trimmed.slice(0, lastSpace + 1), italic: trimmed.slice(lastSpace + 1) }
			: { before: trimmed, italic: '' };
	});

	function hrefFor(tile: CatalogTile): string {
		const base = `/producto/${tile.product.id}`;
		return tile.variant ? `${base}?variante=${encodeURIComponent(tile.variant.id)}` : base;
	}
</script>

<section class="featured" aria-labelledby="featured-title" bind:clientWidth={width}>
	<div class="featured-head">
		<div>
			<div class="flex items-center gap-[10px]">
				<span class="text-[10px] leading-[1.22] font-semibold tracking-[1.8px] text-muted">DESTACADOS</span>
				<span class="h-px w-[34px] bg-border"></span>
			</div>
			<h2 id="featured-title" class="mt-[5px] font-display text-[27px] leading-[1.2] font-medium tracking-[-0.2px]">
				{#if loading}
					Más consultados
				{:else}
					{heading.before}{#if heading.italic}<em>{heading.italic}</em>{/if}
				{/if}
			</h2>
			<p class="mt-[3px] text-[12px] leading-[1.45] text-muted">Los favoritos de nuestros artesanos y decoradores</p>
		</div>
		<a
			href="/catalogo?categoria=materials"
			class="btn-all inline-flex h-11 items-center justify-center gap-2 rounded-full bg-rose px-5 py-[11px] text-[13px] font-semibold tracking-[0.15px] text-crema transition-colors hover:bg-rose-deep"
		>
			<Icon name="grid_view_rounded" size={17} />
			Ver todo el catálogo
		</a>
	</div>

	<div class="grid-wrap mt-3">
		{#if loading}
			<ul class="grid-cards" aria-hidden="true">
				{#each Array(6) as _, index (index)}
					<li class="card-skeleton animate-pulse rounded-[18px] surface-sunken"></li>
				{/each}
			</ul>
		{:else if tiles.length === 0}
			<div class="rounded-card border border-border bg-surface px-6 py-10 text-center">
				<p class="text-title-md">
					{failed ? 'No pudimos cargar el catálogo' : 'El catálogo se está preparando'}
				</p>
				<p class="mt-1 text-body-sm">
					{failed
						? 'Revisa tu conexión e inténtalo de nuevo en unos segundos.'
						: 'Los productos aparecerán aquí cuando estén disponibles.'}
				</p>
			</div>
		{:else}
			<ul class="grid-cards" data-testid="featured-grid">
				{#each tiles as tile, index (`${tile.product.id}::${tile.variant?.id ?? ''}`)}
					<li class="card-cell">
						<ProductCard
							product={tile.product}
							variant={tile.variant}
							href={hrefFor(tile)}
							showCategory
							{compact}
							eager={index < 2}
						/>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>

<style>
	.featured {
		container-type: inline-size;
	}
	.featured-head {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.btn-all {
		width: 100%;
	}
	/* Ancho útil >= 520 px: título a la izquierda y botón a la derecha, alineados abajo. */
	@container (min-width: 520px) {
		.featured-head {
			flex-direction: row;
			align-items: flex-end;
			justify-content: space-between;
		}
		.btn-all {
			width: auto;
			flex-shrink: 0;
		}
	}
	.grid-cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0 18px;
	}
	.card-skeleton {
		height: 288px;
		margin-bottom: 12px;
	}
	/* Nombre, foto y precio alineados con las tarjetas vecinas (como en el panel). */
	.card-cell {
		min-width: 0;
		display: grid;
		grid-row: span 3;
		grid-template-rows: subgrid;
	}
	/* Cuatro y cinco columnas muestran solo una fila (4 o 5 tarjetas). */
	@container (min-width: 860px) {
		.grid-cards {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			column-gap: 27px;
		}
		.card-skeleton {
			height: 304px;
		}
	}
	@container (min-width: 900px) {
		.grid-cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 0 28px;
		}
		.card-cell:nth-child(n + 5),
		.card-skeleton:nth-child(n + 5) {
			display: none;
		}
	}
	@container (min-width: 1060px) {
		.grid-cards {
			grid-template-columns: repeat(5, minmax(0, 1fr));
		}
		.card-cell:nth-child(5) {
			display: grid;
		}
		.card-skeleton:nth-child(5) {
			display: block;
		}
	}
</style>

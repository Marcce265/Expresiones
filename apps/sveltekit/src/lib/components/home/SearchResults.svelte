<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ProductCard from '#lib/components/ProductCard.svelte';
	import type { CatalogTile } from '#lib/catalog/types.ts';

	interface Props {
		results: readonly CatalogTile[];
		total: number;
		onLoadMore: (() => void) | null;
	}
	let { results, total, onLoadMore }: Props = $props();

	let width = $state(0);
	const compact = $derived(width < 600);

	function hrefFor(tile: CatalogTile): string {
		const activeVariants = tile.product.variants.filter((variant) => variant.isActive);
		if (tile.variant === null && activeVariants.length > 1) {
			return `/catalogo?familia=${encodeURIComponent(tile.product.id)}`;
		}
		const base = `/producto/${tile.product.id}`;
		return tile.variant ? `${base}?variante=${encodeURIComponent(tile.variant.id)}` : base;
	}
</script>

<div class="results-box" bind:clientWidth={width}>
	{#if results.length === 0}
		<div class="flex flex-col items-center rounded-card border border-border bg-surface px-6 py-10 text-center" data-testid="search-empty">
			<Icon name="search_off_rounded" size={40} class="text-muted" />
			<p class="mt-3 text-title-md">No encontramos coincidencias</p>
			<p class="mt-1 text-body-sm">Prueba con un color, modelo o nombre de producto.</p>
		</div>
	{:else}
		<ul
			class="cards"
			data-testid="search-results"
		>
			{#each results as tile (`${tile.product.id}::${tile.variant?.id ?? ''}`)}
				<li class="cell">
					<ProductCard product={tile.product} variant={tile.variant} href={hrefFor(tile)} {compact} />
				</li>
			{/each}
		</ul>
		{#if onLoadMore}
			<div class="mt-[18px] flex justify-center">
				<button
					type="button"
					class="inline-flex min-h-12 items-center gap-2 rounded-full border-[1.2px] border-border px-[22px] py-3 text-[13.5px] font-semibold"
					onclick={onLoadMore}
				>
					<Icon name="expand_more_rounded" size={24} />
					Mostrar más resultados ({results.length} de {total})
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.results-box {
		container-type: inline-size;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 18px;
	}
	@container (min-width: 900px) {
		.cards {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			column-gap: 27px;
		}
	}
	@container (min-width: 1100px) {
		.cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			column-gap: 28px;
		}
	}
	.cell {
		min-width: 0;
		display: grid;
		grid-row: span 3;
		grid-template-rows: subgrid;
	}
</style>

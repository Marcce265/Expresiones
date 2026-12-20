<script lang="ts">
	import ProductCard from '#lib/components/ProductCard.svelte';
	import type { CatalogTile } from '#lib/catalog/types.ts';
	import { tileAddTarget, tileHref } from '#lib/catalog/view.ts';

	interface Props {
		tiles: readonly CatalogTile[];
		category: string;
		insideFamily: boolean;
		/** Precio compartido por toda la familia: las tarjetas no lo repiten. */
		sharedPricing: boolean;
		showCategory: boolean;
		onAdd: (tile: CatalogTile, target: { variantId: string | null }) => void;
	}
	let { tiles, category, insideFamily, sharedPricing, showCategory, onAdd }: Props = $props();

	// Como el panel: 2 columnas en celular y tableta chica; 3, 4 y 5 al ganar ancho (ver estilos).
	let viewport = $state(0);
	const compact = $derived(viewport < 640);
</script>

<div class="grid-box" bind:clientWidth={viewport}>
	<ul class="cards mx-auto max-w-storefront px-5 pb-[14px]" data-testid="catalog-grid">
		{#each tiles as tile, index (`${tile.product.id}::${tile.variant?.id ?? ''}`)}
			{@const target = tileAddTarget(tile)}
			<li class="cell">
				<ProductCard
					product={tile.product}
					variant={tile.variant}
					href={tileHref(tile, category, insideFamily)}
					{compact}
					showCategory={showCategory && tile.product.category === 'materials'}
					showPrice={!sharedPricing}
					onAdd={target ? () => onAdd(tile, target) : null}
					addVariantId={target?.variantId ?? null}
					eager={index < 4}
				/>
			</li>
		{/each}
	</ul>
</div>

<style>
	.grid-box {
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
	@container (min-width: 1340px) {
		.cards {
			grid-template-columns: repeat(5, minmax(0, 1fr));
		}
	}
	/* Cada tarjeta ocupa 3 filas (nombre, foto, precio) alineadas con sus vecinas: el nombre puede usar más líneas. */
	.cell {
		min-width: 0;
		display: grid;
		grid-row: span 3;
		grid-template-rows: subgrid;
	}
</style>

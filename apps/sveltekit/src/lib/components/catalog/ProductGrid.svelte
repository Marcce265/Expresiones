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

	// Misma geometría que `SliverGridDelegateWithMaxCrossAxisExtent` de Flutter.
	let viewport = $state(0);
	const compact = $derived(viewport < 640);
	const spacing = $derived(compact ? 12 : 16);
	const maxExtent = $derived(compact ? 210 : 260);
	// El relleno lateral crece con pantallas más anchas que el contenido (1180 + 2×20).
	const inset = $derived(viewport > 1180 ? (viewport - 1180) / 2 + 20 : 20);
	const gridWidth = $derived(Math.max(0, viewport - inset * 2));
	const columns = $derived(
		viewport === 0 ? 2 : Math.max(1, Math.ceil(gridWidth / (maxExtent + spacing)))
	);
</script>

<div bind:clientWidth={viewport}>
	<ul
		class="mx-auto grid max-w-storefront px-5 pb-[14px]"
		style:grid-template-columns={`repeat(${columns}, minmax(0, 1fr))`}
		style:grid-auto-rows={compact ? '250px' : '304px'}
		style:gap={`${spacing}px`}
		data-testid="catalog-grid"
	>
		{#each tiles as tile, index (`${tile.product.id}::${tile.variant?.id ?? ''}`)}
			{@const target = tileAddTarget(tile)}
			<li class="min-w-0">
				<ProductCard
					product={tile.product}
					variant={tile.variant}
					href={tileHref(tile, category, insideFamily)}
					{compact}
					showCategory={showCategory && tile.product.category === 'materials'}
					showPrice={!sharedPricing}
					onAdd={target ? () => onAdd(tile, target) : null}
					eager={index < 4}
				/>
			</li>
		{/each}
	</ul>
</div>

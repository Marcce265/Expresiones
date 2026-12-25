<script lang="ts">
	import ProductCard from '#lib/components/ProductCard.svelte';
	import type { CatalogProduct, CatalogTile } from '#lib/catalog/types.ts';
	import { photoKey } from '#lib/catalog/view.ts';
	import { acomoda, asoma } from '#lib/ui/motion.ts';

	interface Props {
		products?: readonly CatalogProduct[];
		/** Variantes de una familia, cada una como un producto. */
		tiles?: readonly CatalogTile[];
		/** Vitrina corta: a tres columnas se muestran solo filas completas. */
		filas?: boolean;
		eager?: number;
		testid?: string;
	}
	let { products = [], tiles, filas = false, eager = 0, testid = 'catalog-grid' }: Props = $props();
	const items = $derived<readonly CatalogTile[]>(tiles ?? products.map((product) => ({ product, variant: null })));
</script>

<ul class={['rejilla', filas && 'filas']} data-testid={testid}>
	{#each items as { product, variant }, index (photoKey(product.id, variant?.id))}
		<li animate:acomoda in:asoma><ProductCard {product} {variant} eager={index < eager} /></li>
	{/each}
</ul>

<style>
	.rejilla {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 30px 16px;
	}
	@media (min-width: 761px) and (max-width: 1080px) {
		.rejilla {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.filas li:last-child:nth-child(3n + 1),
		.filas li:last-child:nth-child(3n + 2),
		.filas li:nth-last-child(2):nth-child(3n + 1) {
			display: none;
		}
	}
	@media (max-width: 760px) {
		.rejilla {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 22px 10px;
		}
	}
</style>

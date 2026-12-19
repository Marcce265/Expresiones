<script lang="ts" module>
	import type { EeIconName } from './ee/EeIcon.svelte';

	export const stateIcons: readonly EeIconName[] = ['star', 'check', 'minus', 'eye'];
	export const stateClass = ['star', 'check', 'minus', 'eye'] as const;
</script>

<script lang="ts">
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import { priceSize, stateLabels, statusFor } from '../catalog-view.ts';
	import { tileImage } from '#lib/catalog/visual.ts';
	import EeIcon from './ee/EeIcon.svelte';
	import Photo, { productLook } from './ee/Photo.svelte';

	interface Props {
		product: CatalogProduct;
		/** Nombre que se muestra (puede omitir el prefijo del módulo); el dato guardado no cambia. */
		displayName?: string;
		onedit: () => void;
	}
	let { product, displayName, onedit }: Props = $props();

	const status = $derived(statusFor(product));
	const cents = $derived(unitPriceFor(product, 1, null));
	/** «Sin precio» solo cuando no hay importe (precio por revisar en 0); un cero real se muestra. */
	const missing = $derived(product.priceIsReference && cents === 0);
	const cost = $derived((cents / 100).toFixed(2));
	const size = $derived(priceSize(cost));
	const shownName = $derived(displayName ?? product.name);
	const look = $derived(productLook(product));
</script>

<article data-product={product.id} data-slug={product.id} data-testid="admin-product-card">
	<h3>{shownName}</h3>
	<Photo src={tileImage(product, null)} label={product.name} emoji={look.emoji} tone={look.tone} />
	<div class="info">
		<div class="details">
			<div class="state {stateClass[status]}" data-testid="admin-product-badges"><EeIcon name={stateIcons[status]} />{stateLabels[status]}</div>
			{#if missing}
				<span class="missing" data-testid="admin-product-price">Sin precio</span>
			{:else}
				<div class={['price', size]} data-testid="admin-product-price"><small>S/</small>{cost}</div>
			{/if}
		</div>
		<button type="button" class="edit" data-edit={product.id} aria-label="Editar {product.name}" onclick={onedit}><EeIcon name="pencil" /></button>
	</div>
</article>

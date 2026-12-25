<script lang="ts" module>
	import type { EeIconName } from './ee/EeIcon.svelte';

	export const stateIcons: Record<1 | 2 | 3, EeIconName> = { 1: 'check', 2: 'minus', 3: 'eye' };
	export const stateClass = { 1: 'check', 2: 'minus', 3: 'eye' } as const;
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
		/** Modo reordenar: posición actual y total; las flechas llaman a `onmove(-1 | 1)`. */
		reorder?: { index: number; count: number; touch: boolean; onmove: (delta: -1 | 1) => void };
	}
	let { product, displayName, onedit, reorder }: Props = $props();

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
	<div class="stage">
		<Photo src={tileImage(product, null)} label={product.name} emoji={look.emoji} tone={look.tone} />
		{#if reorder}
			<div class="order-pill" role="group" aria-label="Mover {product.name}">
				<button type="button" class="step" data-d="-1" aria-label="Subir {product.name}" disabled={reorder.index === 0} onclick={() => reorder.onmove(-1)}><EeIcon name="up" /></button>
				<button type="button" class="step" data-d="1" aria-label="Bajar {product.name}" disabled={reorder.index === reorder.count - 1} onclick={() => reorder.onmove(1)}><EeIcon name="down" /></button>
			</div>
			<span class="order-grip" data-testid="admin-reorder-grip" title={reorder.touch ? 'Mantén presionado y arrastra' : 'Arrastra para reordenar'}><EeIcon name="grip" /></span>
		{/if}
	</div>
	<div class="info">
		<div class="details">
			<div class="state {stateClass[status]}" data-testid="admin-product-badges"><EeIcon name={stateIcons[status]} />{stateLabels[status]}</div>
			{#if missing}
				<span class="missing" data-testid="admin-product-price">Sin precio</span>
			{:else}
				<div class={['price', size]} data-testid="admin-product-price"><small>S/</small>{cost}</div>
			{/if}
		</div>
		<button type="button" class="edit" data-edit={product.id} aria-label="Editar {product.name}" onclick={onedit} inert={!!reorder} style:visibility={reorder ? 'hidden' : undefined}><EeIcon name="pencil" /></button>
	</div>
</article>

<script lang="ts">
	import Icon from './Icon.svelte';
	import ProductVisual from './ProductVisual.svelte';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import { variantDisplayName } from '#lib/domain/search.ts';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import {
		categoryLabels,
		formatSoles,
		productImageCropBottom,
		productImageFit,
		tileImage
	} from '#lib/catalog/visual.ts';

	interface Props {
		product: CatalogProduct;
		variant: CatalogVariant | null;
		href: string;
		compact?: boolean;
		showCategory?: boolean;
		/** Dentro de una familia con precio compartido el precio va en el panel, no en la tarjeta. */
		showPrice?: boolean;
		/** Botón «Añadir al carrito» de la tarjeta; sin él se muestra la flecha. */
		onAdd?: (() => void) | null;
		eager?: boolean;
	}
	let {
		product,
		variant,
		href,
		compact = false,
		showCategory = false,
		showPrice = true,
		onAdd = null,
		eager = false
	}: Props = $props();

	const status = $derived(variant?.stockStatus ?? product.stockStatus);
	const unavailable = $derived(!product.isActive || status === 'out_of_stock');
	const title = $derived(variant === null ? product.name : variantDisplayName(variant));
	const price = $derived(unitPriceFor(product, 1, variant?.id ?? null));
	const priceText = $derived(`${product.startingAt ? 'Desde ' : ''}${formatSoles(price)}`);
	const category = $derived(
		(variant === null ? (product.attributes.catalogGroup ?? categoryLabels[product.category]) : product.name).toUpperCase()
	);
</script>

{#snippet action()}
	{#if unavailable}
		<span class="block h-[39px] w-[39px] shrink-0"></span>
	{:else if onAdd}
		<button
			type="button"
			class="relative z-10 flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[14px] bg-pink-soft text-rose-deep"
			aria-label={`Añadir ${title} al carrito`}
			title={`Añadir ${title} al carrito`}
			onclick={onAdd}
		>
			<Icon name="add_shopping_cart_rounded" size={17} />
		</button>
	{:else}
		<span class="flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[14px] bg-pink-soft text-rose-deep" aria-hidden="true">
			<Icon name="arrow_forward_rounded" size={17} />
		</span>
	{/if}
{/snippet}

<div
	class={[
		'group relative flex h-full flex-col overflow-hidden rounded-card border bg-surface',
		'border-card-edge shadow-[0_5px_12px_rgba(0,0,0,0.055)]',
		'transition-[transform,box-shadow,border-color] duration-160 ease-out',
		unavailable ? '' : 'hover:scale-[1.012] hover:border-border hover:shadow-[0_9px_22px_rgba(0,0,0,0.11)]'
	]}
	data-testid="product-card"
>
	<div class="relative min-h-0 flex-1 bg-white">
		<ProductVisual
			src={tileImage(product, variant)}
			label={title}
			fit={productImageFit(product, variant)}
			cropBottom={productImageCropBottom(product, variant)}
			colorHex={variant?.colorHex ?? null}
			category={product.category}
			{eager}
		/>
		{#if unavailable}
			<div class="absolute inset-0 flex items-center justify-center bg-white/80">
				<span class="rounded-full border border-border bg-surface px-[10px] py-[6px] text-body-md">Agotado</span>
			</div>
		{/if}
	</div>
	<div class={compact ? 'px-3 pt-[10px] pb-3' : 'px-[15px] pt-3 pb-[15px]'}>
		{#if showCategory}
			<p class="mb-1 truncate text-[9px] leading-[1.22] font-semibold tracking-[0.75px] text-muted">{category}</p>
		{/if}
		<div class="flex items-center gap-2">
			<div class="min-w-0 flex-1">
				<p
					class={[
						'line-clamp-2 leading-[1.22] font-semibold',
						compact ? 'text-[13px]' : 'text-[14px]'
					]}
				>
					{#if unavailable}
						<span>{title}</span>
					{:else}
						<!-- Enlace extendido: toda la tarjeta navega, el botón del carrito queda por encima. -->
						<a {href} class="after:absolute after:inset-0 after:z-0 after:content-['']">{title}</a>
					{/if}
				</p>
				<p class={['mt-[3px] truncate leading-[1.45] text-muted', compact ? 'text-[10px]' : 'text-[11px]']}>
					Por {product.unitLabel}
				</p>
			</div>
			{#if !showPrice}
				{@render action()}
			{/if}
		</div>
		{#if showPrice}
			<div class="mt-[5px] flex items-center gap-2">
				<p
					class={[
						'min-w-0 flex-1 truncate font-display leading-[1.2] font-semibold',
						compact ? 'text-[16px]' : 'text-[17px]'
					]}
				>
					{priceText}
				</p>
				{@render action()}
			</div>
		{/if}
	</div>
</div>

<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import QuantityInput from '#lib/components/QuantityInput.svelte';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import { bulkHint } from '#lib/cart/bulk.ts';
	import { lineUnitWord } from '#lib/catalog/sale-unit.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { productImageCropBottom, productImageFit, formatSoles } from '#lib/catalog/visual.ts';
	import { MAX_LINE_QUANTITY } from '#lib/domain/cart.ts';
	import {
		canRequest,
		groupQuoteLines,
		quoteAmounts,
		sharesQuoteUnitPrice,
		type ResolvedQuoteLine
	} from '#lib/domain/pricing.ts';

	interface Props {
		resolved: readonly ResolvedQuoteLine[];
		productsById: ReadonlyMap<string, CatalogProduct>;
	}
	let { resolved, productsById }: Props = $props();

	const families = $derived(groupQuoteLines([...resolved]));
	const amounts = $derived(quoteAmounts([...resolved]));

	/** `_unitPriceText`: `S/ 5.00 por paquete · docena`. */
	function unitPriceText(line: ResolvedQuoteLine): string {
		const unit = lineUnitWord(productsById.get(line.product.id), line.line.variantId, line.product.unitLabel.toLowerCase());
		const tier = line.appliedPriceTierLabel?.toLowerCase();
		const price = `${formatSoles(line.unitPriceCents)} por ${unit}`;
		return tier ? `${price} · ${tier}` : price;
	}
	/** Producto y variante del catálogo público (con fotos) de una línea resuelta. */
	function visualOf(line: ResolvedQuoteLine): { product: CatalogProduct | null; variant: CatalogVariant | null } {
		const product = productsById.get(line.product.id) ?? null;
		const variant = product?.variants.find((item) => item.id === line.variant?.id) ?? null;
		return { product, variant };
	}
	function image(line: ResolvedQuoteLine): string | null {
		const { product, variant } = visualOf(line);
		return variant?.thumbUrl ?? variant?.detailUrl ?? product?.thumbUrl ?? product?.detailUrl ?? null;
	}
	function changeQuantity(line: ResolvedQuoteLine, quantity: number): void {
		cartStore.setQuantity(line.line, line.product, Math.min(MAX_LINE_QUANTITY, quantity));
	}
	function setEntered(line: ResolvedQuoteLine, quantity: number): void {
		if (canRequest(line.product, quantity, line.line.variantId)) changeQuantity(line, quantity);
	}
</script>

{#snippet hint(line: ResolvedQuoteLine)}
	{@const bulk = bulkHint(line)}
	{#if bulk}
		<p
			class="mt-[5px] inline-block rounded-[10px] bg-pink-soft px-[9px] py-[5px] text-[12px] leading-[1.3] font-bold text-rose-deep"
			data-testid="bulk-hint"
		>
			{bulk.text}
		</p>
	{/if}
{/snippet}

<div class="mt-1">
	{#each families as family (`${family[0]!.product.id}:${family[0]!.product.unitLabel}`)}
		{@const first = family[0]!}
		{@const grouped = family.length > 1}
		{@const shared = grouped && sharesQuoteUnitPrice(family)}
		<div>
			{#if grouped}
				<p class="mt-[10px] text-title-sm">{first.product.name}</p>
				{#if shared}
					<p class="text-body-sm text-muted">{unitPriceText(first)}</p>
					{@render hint(first)}
				{/if}
				<div class="h-1"></div>
			{/if}
			{#each family as item (item.line.productId + '::' + (item.line.variantId ?? '') + '::' + item.line.customization)}
				{@const variantName = (item.variant as { name: string } | null)?.name}
				{@const visual = visualOf(item)}
				<div class="flex items-start py-2" data-testid="cart-line">
					<div class="relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[10px]">
						<ProductVisual
							src={image(item)}
							label={item.displayName}
							fit={visual.product ? productImageFit(visual.product, visual.variant) : 'cover'}
							cropBottom={visual.product ? productImageCropBottom(visual.product, visual.variant) : 0}
							colorHex={visual.variant?.colorHex ?? null}
							category={visual.product?.category}
						/>
					</div>
					<div class="mx-2 min-w-0 flex-1">
						<p class="text-label-lg">
							{grouped ? (variantName ?? 'Presentación estándar') : item.displayName}
						</p>
						{#if !shared}
							<p class="mt-[3px] text-body-sm text-muted">{unitPriceText(item)}</p>
						{/if}
						{#if item.line.customization.trim() !== ''}
							<p class="text-body-sm text-muted">{item.line.customization.trim()}</p>
						{/if}
						<div class="mt-1 w-[84px]">
							<QuantityInput
								compact
								value={item.line.quantity}
								label={`Cantidad de ${item.displayName}`}
								onChange={(value) => setEntered(item, value)}
								onDecrease={() =>
									item.line.quantity > 1 ? changeQuantity(item, item.line.quantity - 1) : cartStore.remove(item.line)}
								onIncrease={item.line.quantity < MAX_LINE_QUANTITY &&
								canRequest(item.product, item.line.quantity + 1, item.line.variantId)
									? () => changeQuantity(item, item.line.quantity + 1)
									: null}
							/>
						</div>
						{#if !shared}{@render hint(item)}{/if}
					</div>
					<div class="flex flex-col items-end">
						<p class="font-display text-[17px] leading-[1.2] font-semibold">{formatSoles(item.totalCents)}</p>
						<button
							type="button"
							class="mt-1 flex h-11 w-11 items-center justify-center rounded-[13px]"
							aria-label={`Quitar ${item.displayName}`}
							title={`Quitar ${item.displayName}`}
							onclick={() => cartStore.remove(item.line)}
						>
							<Icon name="delete_outline_rounded" size={19} />
						</button>
					</div>
				</div>
				<hr class="h-px border-0 bg-[#e6d8cf]" />
			{/each}
		</div>
	{/each}
</div>
<div class="mt-2 flex items-center py-[3px]">
	<span class="flex-1 text-title-sm">Subtotal</span>
	<span class="font-display text-[21px] leading-[1.2] font-semibold" data-testid="cart-subtotal">
		{formatSoles(amounts.subtotalCents)}
	</span>
</div>

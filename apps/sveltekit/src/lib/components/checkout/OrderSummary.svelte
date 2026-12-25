<script lang="ts">
	import type { Snippet } from 'svelte';
	import Contar from '#lib/components/Contar.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { bulkSaved } from '#lib/cart/bulk.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { pastelPhoto } from '#lib/catalog/pastel.ts';
	import { familyCoverImage, formatSoles, productImageCropBottom, productImageFit } from '#lib/catalog/visual.ts';
	import { cartLineKey } from '#lib/domain/cart.ts';
	import { groupQuoteLines, quoteAmounts, usesPresentations, type QuoteDeliveryMethod, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';
	import { variantDisplayName } from '#lib/domain/search.ts';
	import type { ShalomCost } from '#lib/domain/shipping.ts';

	/** Resumen del pedido: el mismo en Entrega y en Revisión. */
	interface Props {
		lines: readonly ResolvedQuoteLine[];
		productsById: ReadonlyMap<string, CatalogProduct>;
		method: QuoteDeliveryMethod;
		/** Transporte vigente (Entregas, en el panel). */
		shalomCost: ShalomCost;
		children?: Snippet;
	}
	let { lines, productsById, method, shalomCost, children }: Props = $props();
	const amounts = $derived(quoteAmounts(lines, method, shalomCost));
	const saved = $derived(bulkSaved(lines));
	const rows = $derived(
		groupQuoteLines(lines).flat().map((line) => {
			const product = productsById.get(line.product.id)!;
			const variant = product.variants.find((item) => item.id === line.variant?.id) ?? null;
			return {
				line,
				product,
				variant,
				option: [variant ? nombre(variantDisplayName(variant)) : '', usesPresentations(product) ? nombre(line.product.unitLabel) : ''].filter(Boolean).join(', ')
			};
		})
	);
</script>

<aside class="resu" data-testid="order-summary">
	<h2 class="letrero">Tu pedido</h2>
	<ul>
		{#each rows as { line, product, variant, option } (cartLineKey(line.line))}
			<li data-testid="review-line">
				<span class="mini">
					<ProductVisual
						src={variant?.thumbUrl ?? variant?.detailUrl ?? pastelPhoto(product) ?? familyCoverImage(product)}
						label=""
						fit={productImageFit(product, variant)}
						cropBottom={productImageCropBottom(product, variant)}
						colorHex={variant?.colorHex ?? null}
						category={product.category}
					/>
				</span>
				<span class="n">
					{nombre(line.product.name)}
					<small class="num">{line.line.quantity} × {formatSoles(line.unitPriceCents)}{option ? `, ${option}` : ''}</small>
					{#if line.line.customization.trim() !== ''}<small>{line.line.customization.trim()}</small>{/if}
				</span>
				<span class="num">{formatSoles(line.totalCents)}</span>
			</li>
		{/each}
	</ul>
	<dl class="num">
		<div><dt>Productos</dt><dd data-testid="review-subtotal">{formatSoles(amounts.subtotalCents)}</dd></div>
		<div>
			<dt>{method === 'shalom' ? 'Transporte y embalaje' : 'Recojo en Huancayo'}</dt>
			<dd data-testid="review-transport">{method === 'shalom' && amounts.transportAndPackingCents > 0 ? formatSoles(amounts.transportAndPackingCents) : 'Gratis'}</dd>
		</div>
		<div class="tot"><dt>Total</dt><dd><Contar cents={amounts.totalCents} data-testid="review-total" /></dd></div>
	</dl>
	{#if saved > 0}<p class="ahorro num" data-testid="review-saved">Ahorras <b>{formatSoles(saved)}</b> por llevar más</p>{/if}
	{@render children?.()}
</aside>

<style>
	.resu {
		position: sticky;
		top: 90px;
		padding: 26px;
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	h2 {
		margin-bottom: 12px;
		font-size: 25px;
		line-height: 1.15;
	}
	ul {
		max-height: 46svh;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--oro) transparent;
	}
	li {
		display: grid;
		grid-template-columns: 54px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		padding: 9px 0;
		line-height: 1.35;
	}
	.mini {
		position: relative;
		width: 54px;
		height: 54px;
		overflow: hidden;
		border-radius: 14px;
	}
	.n {
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		font-size: 15px;
		color: var(--suave);
	}
	dl {
		margin-top: 10px;
		padding-top: 12px;
		border-top: 1px solid var(--linea);
	}
	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 3px 0;
	}
	.tot dd {
		font: 650 30px/1.2 var(--font-display);
	}
	.ahorro {
		margin-top: 8px;
		padding: 8px 14px;
		border-radius: 999px;
		background: var(--rebajafondo);
		color: var(--rebaja);
		text-align: center;
	}
	.ahorro b {
		font-weight: 800;
	}
	@media (max-width: 900px) {
		.resu {
			position: static;
			padding: 22px 18px;
		}
		ul {
			max-height: none;
		}
	}
</style>

<script lang="ts">
	import { bestPack, bulkSavings } from '#lib/catalog/bulk-savings.ts';
	import { nombre, unidades } from '#lib/catalog/texto.ts';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import { cardPrice, isSoldOut, paletteLabel, photoKey, stockStatusFor, stockStatusLabels, tileAddTarget, tileHref } from '#lib/catalog/view.ts';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import { variantDisplayName } from '#lib/domain/search.ts';
	import { pastelPhoto, pastelTone } from '#lib/catalog/pastel.ts';
	import { formatSoles, familyCoverImage, productImageCropBottom, productImageFit, tileImage } from '#lib/catalog/visual.ts';
	import { rememberPhoto } from '#lib/ui/motion.ts';
	import ProductVisual from './ProductVisual.svelte';
	import { productLook } from './productLook.ts';
	import Sumar from './Sumar.svelte';
	import Trazo from './Trazo.svelte';

	interface Props {
		product: CatalogProduct;
		/** Dentro de su familia, cada variante es una tarjeta: sin repetir el precio que ya se dijo arriba. */
		variant?: CatalogVariant | null;
		/** Primera pantalla: la foto no espera. */
		eager?: boolean;
	}
	let { product, variant = null, eager = false }: Props = $props();

	const title = $derived(nombre(variant ? variantDisplayName(variant) : product.name));
	const key = $derived(photoKey(product.id, variant?.id));
	const href = $derived(tileHref({ product, variant }));
	const price = $derived(cardPrice(product));
	/** Descuento mayor: por cantidad o, si se vende en paquetes, por llevar el más conveniente. */
	const percent = $derived(variant ? 0 : (bulkSavings(product)?.percent ?? bestPack(product.presentations)?.deal.percent ?? 0));
	const soldOut = $derived(variant ? stockStatusFor(product, variant) === 'out_of_stock' : isSoldOut(product));
	/** Lo propio de una variante: su número de carta, su precio si es distinto y si hay. */
	const note = $derived.by(() => {
		if (!variant) return '';
		const unit = variant.unitLabel?.trim().toLowerCase() || price.unit;
		const cents = unitPriceFor(product, 1, variant.id);
		const ownPrice = product.presentations.length === 0 && (cents !== price.cents || unit !== price.unit);
		const left = variant.stock !== null && variant.stock !== undefined ? `Quedan ${variant.stock} ${unidades(unit, variant.stock)}` : null;
		return [
			paletteLabel(variant),
			ownPrice ? `${formatSoles(cents)} por ${unit}` : '',
			soldOut ? '' : (left ?? stockStatusLabels[stockStatusFor(product, variant)])
		]
			.filter(Boolean)
			.join(' · ');
	});
	/** Sin nada que elegir se agrega aquí mismo; con colores o presentaciones, la flecha lleva a la ficha. */
	const target = $derived(soldOut ? null : tileAddTarget({ product, variant }));

	let photo = $state<HTMLElement | null>(null);
	const remember = (): void => rememberPhoto(key, photo);
</script>

<article class="prod" data-testid="product-card">
	<a class="abre" {href} onclick={remember}>
		<span class="zoom" style:background={pastelTone(product)} bind:this={photo} data-photo={key} data-fly-source>
			<ProductVisual
				src={variant ? tileImage(product, variant) : (pastelPhoto(product) ?? familyCoverImage(product))}
				label=""
				fit={productImageFit(product, variant)}
				cropBottom={productImageCropBottom(product, variant)}
				colorHex={variant?.colorHex ?? null}
				category={product.category}
				look={productLook(product)}
				{eager}
			/>
			{#if soldOut}<span class="agotado">Agotado</span>{:else if percent > 0}<span class="rebaja num" data-testid="card-deal">Hasta −{percent}%</span>{/if}
		</span>
		<h3>{title}</h3>
		{#if !variant}
			<p class="precio"><b class="num">{price.from ? 'Desde ' : ''}{formatSoles(price.cents)}</b> <small>por {price.unit}</small></p>
		{:else if note}
			<p class="num"><small>{note}</small></p>
		{/if}
	</a>
	{#if target}
		<div class="mas"><Sumar {product} variantId={target.variantId} {title} /></div>
	{:else if !soldOut}
		<a class="mas entra-a" {href} aria-label={`Elegir opciones de ${title}`} tabindex="-1" onclick={remember}><Trazo name="der" /></a>
	{/if}
</article>

<style>
	.prod {
		position: relative;
		container-type: inline-size;
	}
	.abre {
		display: block;
		border-radius: var(--r);
	}
	.zoom {
		aspect-ratio: 1;
	}
	h3 {
		margin: 12px 6px 0;
		font-size: 17px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	p {
		margin: 0 6px;
	}
	.precio {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 6px;
	}
	b {
		font: 650 20px/1.45 var(--font-display);
		white-space: nowrap;
	}
	small {
		font-size: 14px;
		color: var(--suave);
	}
	.agotado,
	.rebaja {
		position: absolute;
		top: 12px;
		left: 12px;
		padding: 4px 12px;
		border-radius: 999px;
		background: var(--marfil);
		font-size: 14px;
		font-weight: 800;
	}
	.rebaja {
		background: var(--vino);
		color: #fff;
	}
	.mas {
		position: absolute;
		top: calc(100cqi - 58px);
		right: 12px;
	}
	/* Con colores o presentaciones no se suma: la flecha entra a elegir. */
	.entra-a {
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		border-radius: 50%;
		background: var(--marfil);
		color: var(--vino);
		transition:
			background-color 0.2s,
			color 0.2s,
			transform 0.16s var(--sale);
	}
	.entra-a:active {
		transform: scale(0.94);
	}
	@media (hover: hover) {
		.entra-a:hover {
			background: var(--vino2);
			color: #fff;
		}
	}
	@media (max-width: 760px) {
		h3 {
			margin-top: 10px;
			font-size: 16px;
		}
		b {
			font-size: 19px;
		}
		.agotado,
		.rebaja {
			top: 9px;
			left: 9px;
			padding: 3px 10px;
			font-size: 13px;
		}
		.mas {
			top: calc(100cqi - 53px);
			right: 9px;
		}
		.entra-a {
			width: 44px;
			height: 44px;
		}
	}
</style>

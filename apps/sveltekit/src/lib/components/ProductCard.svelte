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
	const amount = $derived(formatSoles(price.cents).replace(/^S\/\s*/, ''));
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

<!-- Nombre arriba, foto cuadrada y, abajo, unidad y precio junto al botón. -->
<article class="prod" data-testid="product-card">
	<!-- Enlace extendido: toda la tarjeta abre la ficha; el botón queda por encima. -->
	<h3><a {href} onclick={remember}>{title}</a></h3>
	<div class="zoom" style:background={pastelTone(product)} bind:this={photo} data-photo={key} data-fly-source>
		<ProductVisual
			src={variant ? tileImage(product, variant) : (pastelPhoto(product, 480) ?? familyCoverImage(product))}
			label=""
			fit={productImageFit(product, variant)}
			cropBottom={productImageCropBottom(product, variant)}
			colorHex={variant?.colorHex ?? null}
			category={product.category}
			look={productLook(product)}
			{eager}
		/>
		{#if soldOut}<span class="agotado">Agotado</span>{:else if percent > 0}<span class="rebaja num" data-testid="card-deal">Hasta −{percent}%</span>{/if}
	</div>
	<div class="pie">
		{#if variant}
			<p class="nota num">{note}</p>
		{:else}
			<p class="datos">
				<span class="unidad">{price.from ? `${price.unit} desde` : `Por ${price.unit}`}</span>
				<b class={['num', amount.length > 5 && 'largo']}><small>S/</small> {amount}</b>
			</p>
		{/if}
		{#if target}
			<div class="accion"><Sumar {product} variantId={target.variantId} {title} /></div>
		{:else if !soldOut}
			<span class="entra-a" aria-hidden="true"><Trazo name="der" /></span>
		{/if}
	</div>
</article>

<style>
	/* Tres filas compartidas con sus vecinas: aunque un nombre ocupe dos líneas, las fotos quedan parejas. */
	.prod {
		position: relative;
		display: grid;
		grid-row: span 3;
		grid-template-rows: subgrid;
		grid-template-columns: minmax(0, 1fr);
		border-radius: var(--r2);
	}
	h3 {
		align-self: end;
		margin: 0 1px 9px;
		font-size: 15px;
		font-weight: 400;
		line-height: 1.26;
		letter-spacing: 0.023em;
		text-transform: uppercase;
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}
	h3 a::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	h3 a:focus-visible {
		outline: 0;
	}
	.prod:has(h3 a:focus-visible) {
		outline: 3px solid var(--vino);
		outline-offset: 4px;
	}
	.zoom {
		aspect-ratio: 1;
		/* Deja pasar el toque al enlace extendido. */
		pointer-events: none;
	}
	.pie {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 5px;
		align-content: start;
		padding: 10px 1px 0;
	}
	.datos,
	.nota {
		flex: 1 1 0;
		min-width: min-content;
	}
	.nota {
		font-size: 14px;
		line-height: 1.35;
		color: var(--suave);
	}
	.unidad {
		display: block;
		font-size: 11px;
		font-weight: 800;
		line-height: 15px;
		letter-spacing: 0.045em;
		text-transform: uppercase;
		color: var(--suave);
	}
	b {
		font: 700 24px/1.1 var(--font-display);
		letter-spacing: -0.026em;
		white-space: nowrap;
	}
	small {
		font-size: 0.67em;
		letter-spacing: -0.015em;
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
	.accion {
		position: relative;
		margin-left: auto;
	}
	/* Con colores o presentaciones no se suma: la flecha entra a elegir. */
	.entra-a {
		display: grid;
		flex: none;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--marfil);
		color: var(--vino);
		transition:
			background-color 0.2s,
			color 0.2s;
	}
	@media (hover: hover) {
		.prod:hover .zoom :global(img) {
			transform: scale(1.035);
		}
		.prod:hover .entra-a {
			background: var(--vino);
			color: #fff;
		}
	}
	@media (max-width: 760px) {
		h3 {
			font-size: 13.5px;
		}
		b {
			font-size: 21px;
		}
		/* Con más cifras se achica un poco: el «− 1 +» cabe a su lado. */
		.largo {
			font-size: 18px;
		}
		.agotado,
		.rebaja {
			top: 9px;
			left: 9px;
			padding: 3px 10px;
			font-size: 13px;
		}
	}
	@media (max-width: 374px) {
		.unidad {
			font-size: 10.5px;
			letter-spacing: 0.02em;
		}
		.largo {
			font-size: 17px;
		}
	}
</style>

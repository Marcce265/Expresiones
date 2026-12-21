<script lang="ts">
	import Icon from './Icon.svelte';
	import ProductVisual from './ProductVisual.svelte';
	import { productLook } from './productLook.ts';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { variantDisplayName } from '#lib/domain/search.ts';
	import { bulkSavings } from '#lib/catalog/bulk-savings.ts';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import {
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
		/** Variante que agrega el botón del carrito: con ella la tarjeta muestra el selector − cantidad +. */
		addVariantId?: string | null;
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
		addVariantId = null,
		eager = false
	}: Props = $props();

	const status = $derived(variant?.stockStatus ?? product.stockStatus);
	const unavailable = $derived(!product.isActive || status === 'out_of_stock');
	const title = $derived(variant === null ? product.name : variantDisplayName(variant));
	const price = $derived(unitPriceFor(product, 1, variant?.id ?? null));
	const pricePrefix = $derived(product.startingAt ? 'Desde ' : '');
	const priceNumber = $derived(formatSoles(price).replace(/^S\/\s*/, ''));
	const look = $derived(productLook(product));
	const savings = $derived(unavailable ? null : bulkSavings(product, variant));
	/** Línea del carrito de este producto (sin personalización): si existe, se ve el selector de cantidad. */
	const inCart = $derived(
		onAdd
			? (cartStore.lines.find(
					(line) => line.productId === product.id && line.variantId === addVariantId && line.customization.trim() === ''
				) ?? null)
			: null
	);
	function step(delta: number): void {
		if (!inCart) return;
		cartStore.setQuantity(inCart, product, inCart.quantity + delta);
	}
	/** Igual que el panel: el precio se achica un poco cuando tiene más cifras, nunca se corta. */
	const priceClass = $derived(priceNumber.length > 7 ? 'verylong' : priceNumber.length > 5 ? 'long' : '');
</script>

{#snippet action()}
	{#if unavailable}
		<span class="block h-[38px] w-[38px] shrink-0" aria-hidden="true"></span>
	{:else if onAdd && inCart}
		<div class="stepper relative z-10" role="group" aria-label={`Cantidad de ${title} en el carrito`} data-testid="card-stepper">
			<button type="button" aria-label={`Quitar uno de ${title}`} onclick={() => step(-1)}>
				<Icon name="remove_rounded" size={16} />
			</button>
			<span class="qty" aria-live="polite" data-testid="card-qty">{inCart.quantity}</span>
			<button type="button" class="plus" aria-label={`Agregar uno de ${title}`} onclick={() => step(1)}>
				<Icon name="add_rounded" size={16} />
			</button>
		</div>
	{:else if onAdd}
		<button
			type="button"
			class="add relative z-10 flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full"
			aria-label={`Añadir ${title} al carrito`}
			title={`Añadir ${title} al carrito`}
			onclick={onAdd}
		>
			<Icon name="add_shopping_cart_rounded" size={17} />
		</button>
	{:else}
		<span class="go flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full" aria-hidden="true">
			<Icon name="arrow_forward_rounded" size={17} />
		</span>
	{/if}
{/snippet}

<!-- Tarjeta del HTML aprobado (como la del panel): nombre arriba, foto cuadrada con tono, unidad y precio. -->
<article class={['card', compact && 'compact', unavailable && 'off']} data-testid="product-card">
	<h3>
		{#if unavailable}
			<span>{title}</span>
		{:else}
			<!-- Enlace extendido: toda la tarjeta navega; el botón del carrito queda por encima. -->
			<a {href}>{title}</a>
		{/if}
	</h3>
	<div class="photo" data-fly-source>
		<ProductVisual
			src={tileImage(product, variant)}
			label={title}
			fit={productImageFit(product, variant)}
			cropBottom={productImageCropBottom(product, variant)}
			colorHex={variant?.colorHex ?? null}
			category={product.category}
			{eager}
			{look}
		/>
		{#if unavailable}
			<div class="sold"><span>Agotado</span></div>
		{/if}
		{#if savings}
			<span class="bulk" data-testid="bulk-badge" title={`Desde ${formatSoles(savings.bestCents)} c/u comprando ${savings.bestMinQuantity} o más`}>
				Por mayor −{savings.percent}%
			</span>
		{/if}
	</div>
	<div class="info">
		<div class="details">
			<span class="unit">{pricePrefix ? `Desde · por ${variant?.unitLabel || product.unitLabel}` : `Por ${variant?.unitLabel || product.unitLabel}`}</span>
			{#if showPrice}
				<span class={['price', priceClass]}><small>S/</small><span class="sp">{' '}</span>{priceNumber}</span>
			{/if}
		</div>
		{@render action()}
	</div>
</article>

<style>
	.card {
		position: relative;
		min-width: 0;
		height: 100%;
		display: grid;
		grid-template-rows: subgrid;
		grid-row: span 3;
		grid-template-columns: minmax(0, 1fr);
		padding: 0 0 22px;
	}
	h3 {
		margin: 0 0 9px;
		padding: 0 1px;
		align-self: end;
		font-family: var(--font-body);
		font-size: 0.84rem;
		font-weight: 400;
		line-height: 1.26;
		letter-spacing: 0.023em;
		text-transform: uppercase;
		color: var(--color-ink);
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}
	.compact h3 {
		font-size: 0.8rem;
	}
	h3 a::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 0;
	}
	h3 a:focus-visible {
		outline: none;
	}
	.card:has(h3 a:focus-visible) .photo {
		outline: 3px solid var(--color-rose);
		outline-offset: 3px;
	}
	.photo {
		position: relative;
		width: 100%;
		aspect-ratio: 1 / 1;
		overflow: hidden;
		border-radius: 18px;
		isolation: isolate;
		/* La foto deja pasar el toque al enlace extendido del nombre: tocarla abre la ficha. */
		pointer-events: none;
		transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
	}
	@media (hover: hover) {
		.card:not(.off):hover .photo {
			transform: translateY(-2px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.photo {
			transition: none;
		}
	}
	/* Etiqueta de ahorro: rosa pétalo con vino, sobre la esquina de la foto; nunca toca el botón del carrito. */
	.bulk {
		position: absolute;
		top: 8px;
		left: 8px;
		z-index: 1;
		max-width: calc(100% - 16px);
		padding: 4px 9px 4px 8px;
		border-radius: 999px;
		background: var(--color-rose-light);
		color: var(--color-rose-deep);
		font-size: 0.68rem;
		font-weight: 800;
		line-height: 1.2;
		letter-spacing: 0.01em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		box-shadow: 0 1px 3px #8a294533, inset 0 1px 0 #ffffff66;
	}
	.sold {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #fcf8f2c4;
	}
	.sold span {
		padding: 6px 12px;
		border-radius: 999px;
		background: var(--color-surface);
		font-size: 0.8rem;
		font-weight: 800;
		color: var(--color-ink);
	}
	.info {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		padding: 10px 1px 0;
	}
	.details {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.unit {
		font-size: 0.655rem;
		font-weight: 800;
		line-height: 14px;
		letter-spacing: 0.045em;
		text-transform: uppercase;
		color: var(--color-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* Idéntico al precio del panel: Fraunces 700, tamaños por longitud y por ancho de pantalla. */
	.price {
		font-family: 'EE Fraunces', 'Fraunces Variable', Georgia, serif;
		font-size: 1.32rem;
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.026em;
		color: var(--color-ink);
		white-space: nowrap;
	}
	.price small {
		font-size: 0.67em;
		font-weight: 700;
		margin-right: 0.23em;
		letter-spacing: -0.015em;
		vertical-align: 0.06em;
	}
	/* Espacio real para el texto accesible ("S/ 5.00"); visualmente lo marca el margen de <small>. */
	.price .sp {
		font-size: 0;
	}
	.price.long {
		font-size: 1.14rem;
	}
	.price.verylong {
		font-size: 1rem;
	}
	@media (min-width: 610px) {
		.price {
			font-size: 1.5rem;
		}
		.price.long {
			font-size: 1.35rem;
		}
		.price.verylong {
			font-size: 1.15rem;
		}
	}
	@media (max-width: 366px) {
		.price {
			font-size: 1.19rem;
		}
		.price.long {
			font-size: 1.14rem;
		}
		.price.verylong {
			font-size: 0.91rem;
		}
	}
	.add {
		background: var(--color-rose);
		color: #fefaf4;
		box-shadow: 0 2px 5px #96244420, inset 0 1px 1px #fcc2ce32;
	}
	.add::after {
		content: '';
		position: absolute;
		inset: -5px;
	}
	/* Selector − cantidad +: mismo frambuesa que el botón del carrito, para que se distinga. */
	.stepper {
		display: flex;
		align-items: center;
		flex: none;
		height: 38px;
		padding: 0 2px;
		border-radius: 999px;
		background: var(--color-rose);
		color: #fefaf4;
		box-shadow: 0 2px 5px #96244430, inset 0 1px 1px #fcc2ce40;
	}
	.stepper button {
		position: relative;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		color: #fefaf4;
		transition: transform 120ms ease-out, background-color 120ms ease-out;
	}
	.stepper button::after {
		content: '';
		position: absolute;
		inset: -5px -2px;
	}
	.stepper button:active {
		transform: scale(0.9);
		background: #ffffff2e;
	}
	@media (hover: hover) {
		.stepper button:hover {
			background: #ffffff24;
		}
	}
	.stepper button:focus-visible {
		outline: 2px solid #fefaf4;
		outline-offset: -2px;
	}
	.qty {
		min-width: 16px;
		text-align: center;
		font-size: 0.9rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #fefaf4;
	}
	.go {
		background: var(--color-pink-soft);
		color: var(--color-rose-deep);
	}
</style>

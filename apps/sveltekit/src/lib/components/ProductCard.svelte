<script lang="ts">
	import { onDestroy } from 'svelte';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { bestPack, bulkSavings } from '#lib/catalog/bulk-savings.ts';
	import { nombre, unidades } from '#lib/catalog/texto.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { cardPrice, isSoldOut, tileAddTarget, tileHref } from '#lib/catalog/view.ts';
	import { familyCoverImage, formatSoles, productImageFit } from '#lib/catalog/visual.ts';
	import { rememberPhoto } from '#lib/ui/motion.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import ProductVisual from './ProductVisual.svelte';
	import { productLook } from './productLook.ts';
	import Trazo from './Trazo.svelte';

	interface Props {
		product: CatalogProduct;
		/** Primera pantalla: la foto no espera. */
		eager?: boolean;
	}
	let { product, eager = false }: Props = $props();

	const title = $derived(nombre(product.name));
	const href = $derived(tileHref({ product, variant: null }));
	const price = $derived(cardPrice(product));
	/** Descuento mayor: por cantidad o, si se vende en paquetes, por llevar el más conveniente. */
	const deal = $derived.by(() => {
		const tier = bulkSavings(product);
		if (tier) return { percent: tier.percent, text: `${formatSoles(tier.bestCents)} desde ${tier.bestMinQuantity} ${unidades(price.unit, tier.bestMinQuantity)}` };
		const best = bestPack(product.presentations);
		return best && { percent: best.deal.percent, text: `${best.deal.content} ${unidades(best.deal.piece, best.deal.content)} a ${formatSoles(best.pack.priceCents)}` };
	});
	const soldOut = $derived(isSoldOut(product));
	/** Sin nada que elegir se agrega aquí mismo; con colores o presentaciones, la flecha lleva a la ficha. */
	const target = $derived(soldOut ? null : tileAddTarget({ product, variant: null }));

	let photo = $state<HTMLElement | null>(null);
	let done = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));

	function add(): void {
		if (!target) return;
		if (!cartStore.add(product, { variantId: target.variantId })) {
			notices.show('Revisa la disponibilidad o el límite del carrito.', { tone: 'info' });
			return;
		}
		done = true;
		clearTimeout(timer);
		timer = setTimeout(() => (done = false), 1500);
		notices.show(`${title} en tu carrito`, { actionLabel: 'Ver carrito', onAction: () => openCart() });
	}
	const remember = (): void => rememberPhoto(product.id, photo);
</script>

<article class="prod" data-testid="product-card">
	<a class="abre" {href} onclick={remember}>
		<span class="zoom" bind:this={photo} data-photo={product.id} data-fly-source>
			<ProductVisual
				src={familyCoverImage(product)}
				label=""
				fit={productImageFit(product, null)}
				category={product.category}
				look={productLook(product)}
				{eager}
			/>
			{#if soldOut}<span class="agotado">Agotado</span>{:else if deal}<span class="rebaja num" data-testid="card-deal">Hasta −{deal.percent}%</span>{/if}
		</span>
		<h3>{title}</h3>
		<p><b class="num">{price.from ? 'Desde ' : ''}{formatSoles(price.cents)}</b> <small>Por {price.unit}</small></p>
		{#if deal && !soldOut}
			<p class="mayor num">{deal.text}</p>
		{/if}
	</a>
	{#if target}
		<button type="button" class={['mas', done && 'ok']} aria-label={`Añadir ${title} al carrito`} onclick={add}>
			<span class="no"><Trazo name="mas" /></span><span class="si"><Trazo name="ok" /></span>
		</button>
	{:else if !soldOut}
		<a class="mas op" {href} aria-label={`Elegir opciones de ${title}`} tabindex="-1" onclick={remember}><Trazo name="der" /></a>
	{/if}
</article>

<style>
	.prod {
		position: relative;
		container-type: inline-size;
	}
	.abre {
		display: block;
	}
	.zoom {
		aspect-ratio: 1;
	}
	h3 {
		margin-top: 14px;
		padding-right: 8px;
		font-size: 18px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	p {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
	}
	b {
		font-weight: 500;
	}
	small {
		font-size: 15px;
		color: var(--suave);
	}
	.agotado {
		position: absolute;
		left: 0;
		bottom: 0;
		padding: 6px 12px;
		background: var(--marfil);
		font-size: 15px;
	}
	.rebaja {
		position: absolute;
		top: 0;
		left: 0;
		padding: 4px 11px;
		background: var(--vino);
		color: #fff;
		font-size: 15px;
	}
	.mayor {
		font-size: 15px;
		color: var(--rebaja);
	}
	.mas {
		position: absolute;
		top: calc(100cqi - 54px);
		right: 10px;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		background: var(--vino);
		color: #fff;
		transition:
			background-color 0.2s,
			color 0.2s,
			transform 0.16s var(--sale);
	}
	.mas:active {
		transform: scale(0.95);
	}
	.mas span {
		grid-area: 1 / 1;
		transition:
			opacity 0.16s,
			transform 0.2s var(--sale);
	}
	.si,
	.ok .no {
		opacity: 0;
		transform: scale(0.7);
	}
	.ok .si {
		opacity: 1;
		transform: none;
	}
	.op {
		background: var(--marfil);
		color: var(--vino);
	}
	@media (hover: hover) {
		.mas:hover {
			background: var(--hondo);
			color: #fff;
		}
	}
	@media (max-width: 760px) {
		h3 {
			font-size: 17px;
		}
		p {
			flex-direction: column;
			gap: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.mas span {
			transform: none;
		}
	}
</style>

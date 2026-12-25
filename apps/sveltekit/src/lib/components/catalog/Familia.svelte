<script lang="ts">
	import { tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { bulkGoal } from '#lib/cart/bulk.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { bestPack, bulkSavings, fullPriceCents, tierPercent, tiersFor } from '#lib/catalog/bulk-savings.ts';
	import { pastelPhoto, pastelTone } from '#lib/catalog/pastel.ts';
	import { frase, nombre } from '#lib/catalog/texto.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { activeVariants, cardPrice, defaultProductDescription, optionWord, paletteLabel } from '#lib/catalog/view.ts';
	import { familyCoverImage, formatSoles, productImageFit } from '#lib/catalog/visual.ts';
	import { resolveQuoteLines } from '#lib/domain/pricing.ts';
	import { normalizeSearchText, variantDisplayName } from '#lib/domain/search.ts';
	import { growPhoto, rememberPhoto } from '#lib/ui/motion.ts';
	import Meta from '#lib/components/Meta.svelte';
	import { productLook } from '#lib/components/productLook.ts';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import Volver from '#lib/components/Volver.svelte';
	import EmptyState from './EmptyState.svelte';
	import ProductGrid from './ProductGrid.svelte';

	/** Catálogo de una familia: su portada y, debajo, cada color o modelo como un producto más. */
	let { product }: { product: CatalogProduct } = $props();

	/** Con más opciones que estas aparece un campo para encontrarlas. */
	const MANY = 12;

	const title = $derived(nombre(product.name));
	const variants = $derived(activeVariants(product));
	const word = $derived(optionWord(product).toLowerCase());
	const words = $derived(word === 'color' ? 'colores' : `${word}s`);
	const price = $derived(cardPrice(product));
	const percent = $derived(bulkSavings(product)?.percent ?? bestPack(product.presentations)?.deal.percent ?? 0);
	const baseCents = $derived(fullPriceCents(product, null));
	const tiers = $derived(product.presentations.length > 0 ? [] : tiersFor(product, null).filter((tier) => tier.minQuantity > 1));
	/** Los colores suman juntos salvo que alguno tenga sus propios precios por cantidad. */
	const together = $derived(tiers.length > 0 && variants.every((item) => item.priceTiers.length === 0));
	const goal = $derived.by(() => {
		if (!together) return null;
		const line = resolveQuoteLines(cartStore.lines, new Map([[product.id, product]])).at(-1);
		return line ? bulkGoal(line) : null;
	});

	let search = $state('');
	const shown = $derived.by(() => {
		const term = normalizeSearchText(search);
		return term === '' ? variants : variants.filter((item) => normalizeSearchText(`${variantDisplayName(item)} ${paletteLabel(item)}`).includes(term));
	});

	// La foto de la tarjeta crece hasta la portada; al salir, vuelve a su tarjeta.
	let frame = $state<HTMLElement | null>(null);
	$effect(() => {
		const slug = product.id;
		if (frame) void tick().then(() => growPhoto(slug, frame));
	});
	beforeNavigate(({ to }) => {
		if (to && to.params?.slug === undefined) rememberPhoto(product.id, frame);
	});
</script>

<div class="familia" data-testid="family">
	<div class="arriba"><Volver fallback="/catalogo" /></div>
	<div class="foto" style:background={pastelTone(product)} bind:this={frame} data-testid="product-image">
		<ProductVisual
			src={product.detailUrl ?? pastelPhoto(product) ?? familyCoverImage(product)}
			placeholder={pastelPhoto(product) ?? product.thumbUrl}
			label={title}
			fit={productImageFit(product, null)}
			category={product.category}
			look={productLook(product)}
			eager
		/>
		{#if percent > 0}<span class="sello num">Hasta −{percent}%</span>{/if}
	</div>
	<div class="info">
		<h1>{title}</h1>
		<p class="pre num"><b data-testid="unit-price">{price.from ? 'Desde ' : ''}{formatSoles(price.cents)}</b> <small>por {price.unit}</small></p>
		{#if tiers.length > 0}
			<div class="mayor" data-testid="family-tiers">
				<h2>Lleva más y paga menos</h2>
				<ul class="num">
					{#each tiers as tier (tier.minQuantity)}
						{@const off = tierPercent(baseCents, tier)}
						<li><small>Desde {tier.minQuantity}</small> <b>{formatSoles(tier.unitPriceCents)}</b> {#if off > 0}<em>−{off}%</em>{/if}</li>
					{/each}
				</ul>
				{#if goal}
					<Meta {goal} testid="family-hint" />
				{:else if together}
					<p class="nota">Puedes combinar {words}: todos suman para el descuento.</p>
				{/if}
			</div>
		{/if}
		<p class="des">{frase(product.description) || defaultProductDescription}</p>
	</div>
</div>

<section class="sec opciones">
	<div class="tit">
		<h2>Elige entre {variants.length} <em>{words}</em></h2>
		{#if variants.length > MANY}
			<input class="busca" type="search" placeholder={`Buscar ${word}`} aria-label={`Buscar ${word}`} autocomplete="off" bind:value={search} />
		{/if}
	</div>
	{#if shown.length > 0}
		<ProductGrid tiles={shown.map((variant) => ({ product, variant }))} testid="family-grid" />
	{:else}
		<EmptyState title={`No hay ${words} con «${search.trim()}»`} message="Prueba con otra palabra.">
			{#snippet action()}<button type="button" class="boton" onclick={() => (search = '')}>Ver todos</button>{/snippet}
		</EmptyState>
	{/if}
</section>

<style>
	.familia {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		gap: 12px 14px;
		padding: 16px var(--lado) 0;
	}
	.arriba {
		grid-column: 1 / -1;
	}
	.foto {
		position: relative;
		z-index: 4;
		min-height: 440px;
		overflow: hidden;
		border-radius: var(--r);
	}
	.sello {
		position: absolute;
		top: 18px;
		left: 18px;
		padding: 6px 18px;
		border-radius: 999px;
		background: var(--vino);
		color: #fff;
		font-size: 19px;
		font-weight: 800;
	}
	.info {
		align-content: center;
		padding: clamp(24px, 2.8vw, 42px);
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	h1 {
		font: 650 clamp(34px, 3.7vw, 54px) / 1.04 var(--font-display);
		letter-spacing: -0.02em;
		overflow-wrap: anywhere;
	}
	.pre {
		margin: 10px 0 0;
	}
	.pre b {
		font: 650 32px/1.2 var(--font-display);
		color: var(--vino);
	}
	.pre small {
		font-size: 16px;
	}
	small,
	.nota,
	.des {
		color: var(--suave);
	}
	.mayor {
		display: grid;
		gap: 12px;
		margin-top: 22px;
	}
	.mayor h2 {
		font-size: 16px;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	li {
		flex: 1 1 88px;
		display: grid;
		justify-items: center;
		padding: 10px 6px;
		border-radius: 18px;
		background: var(--piel);
		line-height: 1.35;
	}
	li small {
		font-size: 14px;
	}
	li b {
		font: 650 20px/1.3 var(--font-display);
	}
	li em {
		margin-top: 3px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--rebajafondo);
		color: var(--rebaja);
		font-size: 14px;
		font-style: normal;
		font-weight: 800;
	}
	.nota {
		font-size: 15px;
	}
	.des {
		max-width: 52ch;
		margin-top: 20px;
		white-space: pre-line;
	}
	.opciones {
		padding-top: 44px;
	}
	.busca {
		width: 300px;
		min-height: 48px;
		padding: 0 20px;
		border: 1px solid var(--borde);
		border-radius: 999px;
		background: #fff;
		outline: 0;
		font-size: 16px;
	}
	.busca:focus {
		border-color: var(--vino);
		box-shadow: 0 0 0 1px var(--vino);
	}
	@media (max-width: 760px) {
		.familia {
			grid-template-columns: minmax(0, 1fr);
			gap: 6px;
			padding: 10px 12px 0;
		}
		/* La flecha de volver va sobre la foto: nada ocupa la parte de arriba. */
		.arriba {
			position: absolute;
			z-index: 5;
			top: 22px;
			left: 24px;
		}
		.foto {
			min-height: 0;
			aspect-ratio: 7 / 6;
		}
		.sello {
			top: 14px;
			right: 14px;
			left: auto;
			font-size: 16px;
		}
		.info {
			padding: 22px 18px;
		}
		.opciones {
			padding-top: 32px;
		}
		.busca {
			width: 100%;
		}
	}
</style>

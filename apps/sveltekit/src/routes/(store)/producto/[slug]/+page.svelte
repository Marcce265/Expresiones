<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { beforeNavigate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import AvailabilityPill from '#lib/components/AvailabilityPill.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import ProductGrid from '#lib/components/catalog/ProductGrid.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { pastelPhoto, pastelTone } from '#lib/catalog/pastel.ts';
	import { productLook } from '#lib/components/productLook.ts';
	import QuantityInput from '#lib/components/QuantityInput.svelte';
	import Trazo from '#lib/components/Trazo.svelte';
	import Volver from '#lib/components/Volver.svelte';
	import { bulkGoal, type BulkGoal } from '#lib/cart/bulk.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { activeTier, fullPriceCents, packDeal, tierName, tierPercent, tiersFor } from '#lib/catalog/bulk-savings.ts';
	import { groupOf } from '#lib/catalog/filtros.ts';
	import { packUnitWord } from '#lib/catalog/sale-unit.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { cada, frase, nombre, unidades } from '#lib/catalog/texto.ts';
	import type { CatalogPresentation, CatalogVariant } from '#lib/catalog/types.ts';
	import {
		activeVariants,
		defaultProductDescription,
		isSoldOut,
		optionWord,
		productDetails,
		stockStatusFor
	} from '#lib/catalog/view.ts';
	import { formatEach, formatSoles, productImageCropBottom, productImageFit } from '#lib/catalog/visual.ts';
	import { cartLineKey, MAX_LINE_QUANTITY } from '#lib/domain/cart.ts';
	import { canRequest, packedVariantId, resolveQuoteLines } from '#lib/domain/pricing.ts';
	import { normalizeSearchText, variantDisplayName } from '#lib/domain/search.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { growPhoto, rememberPhoto } from '#lib/ui/motion.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	/** Con más opciones que estas aparece un campo para encontrarlas. */
	const MANY = 12;

	const catalog = $derived(catalogStore.catalog);
	const loading = $derived(catalog === null && catalogStore.status !== 'error');
	const product = $derived(catalog?.products.find((item) => item.id === page.params.slug && item.isActive) ?? null);
	const productId = $derived(product?.id ?? null);
	const variants = $derived(product ? activeVariants(product) : []);

	// La opción pedida se lee de la dirección ya en el navegador (al prerenderizar no existe).
	let chosen = $state<string | null>(null);
	$effect(() => {
		void page.url.href;
		chosen = new URLSearchParams(window.location.search).get('variante');
	});
	const variant = $derived(variants.find((item) => item.id === chosen) ?? variants[0] ?? null);
	const variantId = $derived(variant?.id ?? null);
	/** De la más económica a la más grande: coincide con el «Desde» de la tarjeta. */
	const packs = $derived([...(product?.presentations ?? [])].sort((a, b) => a.priceCents - b.priceCents));

	let quantity = $state(1);
	let packKey = $state<string | null>(null);
	let search = $state('');
	// Cada producto empieza en una unidad; un catálogo más nuevo del mismo producto no toca lo elegido.
	$effect(() => {
		void productId;
		quantity = 1;
		search = '';
		packKey = untrack(() => packs[0]?.key ?? null);
	});
	// Vista del producto (silenciosa y una vez por visita).
	$effect(() => {
		if (productId) metrics.recordProductView(productId);
	});

	const pack = $derived<CatalogPresentation | null>(
		packs.find((item) => item.key === packKey) ?? packs[0] ?? null
	);
	const lineVariantId = $derived(pack ? packedVariantId(variantId, pack) : variantId);
	const unit = $derived(
		pack ? packUnitWord(pack.saleUnit) : (variant?.unitLabel || product?.unitLabel || 'unidad').trim().toLowerCase()
	);

	// Mismas reglas que el carrito: lo que ya está en él también cuenta para el descuento.
	const next = $derived({ productId: productId ?? '', variantId: lineVariantId, quantity, customization: '' });
	const line = $derived(product ? (resolveQuoteLines([...cartStore.lines, next], new Map([[product.id, product]])).at(-1) ?? null) : null);
	const already = $derived(line ? line.tierQuantity - quantity : 0);
	const sameLine = $derived(cartStore.lines.find((item) => cartLineKey(item) === cartLineKey(next))?.quantity ?? 0);
	const unitPrice = $derived(line?.unitPriceCents ?? 0);
	const baseCents = $derived(product ? fullPriceCents(product, lineVariantId) : 0);
	const chosenDeal = $derived(pack ? packDeal(packs, pack) : null);
	const percent = $derived(unitPrice < baseCents ? Math.round((1 - unitPrice / baseCents) * 100) : 0);
	const goal = $derived<BulkGoal | null>(line ? bulkGoal(line) : null);
	const tiers = $derived(product && !pack ? tiersFor(product, variant) : []);
	const steps = $derived(
		tiers.length === 0 ? [] : [...(tiers[0]!.minQuantity > 1 ? [{ minQuantity: 1, unitPriceCents: baseCents, label: null }] : []), ...tiers]
	);
	const currentTier = $derived(activeTier(steps, already + quantity));

	const fits = (amount: number): boolean =>
		product !== null && sameLine + amount <= MAX_LINE_QUANTITY && canRequest(product, sameLine + amount, lineVariantId);
	const canAdd = $derived(fits(quantity));
	const soldOut = $derived(product !== null && !canRequest(product, 1, lineVariantId));
	const status = $derived(product ? stockStatusFor(product, variant) : 'in_stock');
	const stock = $derived(variant?.stock ?? product?.stock ?? null);

	const title = $derived(product ? nombre(product.name) : '');
	const variantName = $derived(variant ? nombre(variantDisplayName(variant)) : '');
	const word = $derived(product ? optionWord(product) : 'Color');
	const details = $derived(product ? productDetails(product) : []);
	const photo = $derived(variant?.detailUrl ?? variant?.thumbUrl ?? (product ? pastelPhoto(product) : null) ?? product?.detailUrl ?? product?.thumbUrl ?? null);
	const shown = $derived.by(() => {
		const term = normalizeSearchText(search);
		return term === '' ? variants : variants.filter((item) => normalizeSearchText(variantDisplayName(item)).includes(term));
	});
	const related = $derived.by(() => {
		if (!product || !catalog) return [];
		const others = catalog.products.filter((item) => item.isActive && item.id !== product.id && !isSoldOut(item));
		const near = others.filter((item) => item.category === product.category && groupOf(item) === groupOf(product));
		return [...near, ...others.filter((item) => !near.includes(item))].slice(0, 4);
	});

	function setQuantity(value: number): void {
		const bounded = Math.min(MAX_LINE_QUANTITY - sameLine, Math.max(1, value));
		if (fits(bounded)) quantity = bounded;
		else notices.show(stock !== null ? `Quedan ${stock} ${unidades(unit, stock)}.` : 'Llegaste al límite de este producto.', { tone: 'info' });
	}
	function choose(next: CatalogVariant): void {
		chosen = next.id;
		// La dirección queda lista para compartir, sin sumar pasos al botón Atrás.
		replaceState(`?variante=${encodeURIComponent(next.id)}`, page.state);
	}

	let done = $state(false);
	let doneTimer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(doneTimer));
	function add(): void {
		if (!product) return;
		if (!cartStore.add(product, { quantity, variantId: lineVariantId })) {
			notices.show('Revisa la disponibilidad o el límite del carrito.', { tone: 'info' });
			return;
		}
		// Se queda aquí: puede elegir otro color sin volver a buscar el producto.
		quantity = 1;
		done = true;
		clearTimeout(doneTimer);
		doneTimer = setTimeout(() => (done = false), 1500);
	}

	// La foto de la tarjeta crece hasta esta; al salir, vuelve a su tarjeta.
	let frame = $state<HTMLElement | null>(null);
	$effect(() => {
		const slug = productId;
		if (slug && frame) void tick().then(() => growPhoto(slug, frame));
	});
	beforeNavigate(({ to }) => {
		if (productId && to?.params?.slug === undefined) rememberPhoto(productId, frame);
	});
</script>

<svelte:head>
	<title>{product ? `${title}${variants.length > 1 && chosen ? `, ${variantName.toLowerCase()}` : ''}` : 'Producto'} · Expresiones</title>
	{#if product}
		<meta name="description" content={frase(product.description) || `${title} en Expresiones. Cotiza sin registro.`} />
	{/if}
</svelte:head>

{#if loading}
	<div class="ficha" aria-hidden="true" data-testid="product-skeleton">
		<div class="arriba alto"></div>
		<div class="foto espera"></div>
		<div class="info"><div class="espera b1"></div><div class="espera b2"></div><div class="espera b3"></div></div>
	</div>
{:else if !product}
	<div class="pagina">
		<Volver fallback="/catalogo" />
		<EmptyState level={1} title="No encontramos este producto" message="Puede que ya no esté disponible. Mira el catálogo para ver las opciones vigentes.">
			{#snippet action()}<a href="/catalogo" class="boton">Ver productos</a>{/snippet}
		</EmptyState>
	</div>
{:else}
	{#key product.id}
		<div class="ficha">
			<div class="arriba"><Volver fallback="/catalogo" /></div>
			<div class="foto" style:background={pastelTone(product)} bind:this={frame} data-testid="product-image" data-fly-source="ficha">
				{#key photo}
					<div class="cambio">
						<ProductVisual
							src={photo}
							placeholder={variant?.thumbUrl ?? product.thumbUrl ?? photo}
							label={variantName ? `${title}, ${variantName.toLowerCase()}` : title}
							fit={productImageFit(product, variant)}
							cropBottom={productImageCropBottom(product, variant)}
							colorHex={variant?.colorHex ?? null}
							category={product.category}
							look={productLook(product)}
							eager
						/>
					</div>
				{/key}
				{#if percent > 0}<span class="sello-rebaja num">−{percent}%</span>{/if}
			</div>

			<div class="info" data-testid="buy-box">
				<h1>{title}</h1>
				<p class="pre num">
					<b data-testid="unit-price">{!pack && product.startingAt && percent === 0 ? 'Desde ' : ''}{formatSoles(unitPrice)}</b>
					{#if percent > 0}<s aria-label={`Antes ${formatSoles(baseCents)}`}>{formatSoles(baseCents)}</s>{/if}
					<small>por {unit}{chosenDeal ? ` de ${chosenDeal.content}` : ''}</small>
				</p>
				{#if status !== 'in_stock' || stock !== null}<div class="stock"><AvailabilityPill {status} {stock} unitLabel={unit} /></div>{/if}

				{#if variants.length > 0}
					<fieldset>
						<legend>{word}: <b data-testid="variant-name">{variantName}</b></legend>
						{#if variants.length > MANY}
							<input class="busca" type="search" placeholder={`Buscar entre ${variants.length}`} aria-label={`Buscar ${word.toLowerCase()}`} autocomplete="off" bind:value={search} />
						{/if}
						<div class="mues" data-testid="swatches">
							{#each shown as item (item.id)}
								{@const name = nombre(variantDisplayName(item))}
								{@const out = stockStatusFor(product, item) === 'out_of_stock'}
								<button
									type="button"
									class={[out && 'fuera']}
									aria-label={out ? `${name}, agotado` : name}
									title={name}
									aria-pressed={item.id === variantId}
									data-variant={item.id}
									onclick={() => choose(item)}
								>
									<ProductVisual
										src={item.thumbUrl ?? item.detailUrl}
										label=""
										cropBottom={productImageCropBottom(product, item)}
										colorHex={item.colorHex}
										category={product.category}
									/>
								</button>
							{/each}
						</div>
						{#if shown.length === 0}<p class="nota">Ninguna opción coincide con «{search.trim()}».</p>{/if}
					</fieldset>
				{/if}

				{#if packs.length > 0}
					<fieldset>
						<legend>{packs.some((item) => (packDeal(packs, item)?.percent ?? 0) > 0) ? 'Lleva más y paga menos' : 'Presentación'}</legend>
						<div class="esc num" role="radiogroup" aria-label="Presentación" data-testid="presentations">
							{#each packs as option (option.key)}
								{@const deal = packDeal(packs, option)}
								<button
									type="button"
									role="radio"
									aria-checked={option.key === pack?.key}
									onclick={() => {
										packKey = option.key;
										quantity = 1;
									}}
								>
									<span>{deal ? `${deal.content} ${unidades(deal.piece, deal.content)}` : nombre(option.label)}</span>
									<b>{formatSoles(option.priceCents)}</b>
									{#if deal}<small>{formatEach(deal.eachCents)} {cada(deal.piece)}</small>{/if}
									{#if deal && deal.percent > 0}<em>−{deal.percent}%</em>{/if}
								</button>
							{/each}
						</div>
					</fieldset>
				{/if}

				{#if steps.length > 1}
					<fieldset data-testid="tiers">
						<legend>Lleva más y paga menos</legend>
						<div class="esc num">
							{#each steps as tier (tier.minQuantity)}
								{@const name = tierName(tier)}
								{@const off = tierPercent(baseCents, tier)}
								<button
									type="button"
									aria-pressed={currentTier?.minQuantity === tier.minQuantity}
									aria-label={`${name ? `${name}: ` : ''}desde ${tier.minQuantity} a ${formatSoles(tier.unitPriceCents)} por ${unit}${off > 0 ? `, ahorras ${off}%` : ''}`}
									data-testid="tier-row"
									onclick={() => setQuantity(Math.max(1, tier.minQuantity - already))}
								>
									{#if name}<span data-testid="tier-name">{name}</span>{/if}
									<small>{tier.minQuantity === 1 ? 'De a 1' : name ? `${tier.minQuantity} ${unidades(unit, tier.minQuantity)}` : `Desde ${tier.minQuantity}`}</small>
									<b>{formatSoles(tier.unitPriceCents)}</b>
									{#if off > 0}<em>−{off}%</em>{/if}
								</button>
							{/each}
						</div>
						{#if goal}<div class="falta" aria-live="polite"><Meta {goal} testid="tiers-hint" /></div>{/if}
					</fieldset>
				{/if}

				<div class="compra">
					<QuantityInput
						value={quantity}
						onChange={setQuantity}
						onDecrease={quantity === 1 ? null : () => (quantity -= 1)}
						onIncrease={fits(quantity + 1) ? () => (quantity += 1) : null}
					/>
					<button type="button" class={['boton agrega', done && 'ok']} disabled={!canAdd && !done} onclick={add} data-testid="add-to-cart">
						<span class="a">{soldOut ? 'Agotado' : 'Agregar'}{#if !soldOut}<span class="num">{formatSoles(unitPrice * quantity)}</span>{/if}</span>
						<span class="b" aria-hidden={!done}><Trazo name="ok" />Agregado</span>
					</button>
				</div>
				<p class="nota ya num" data-testid="already">
					{#if already > 0}Ya tienes {already} {unidades(unit, already)} en tu carrito{steps.length > 1 ? ` y ${already === 1 ? 'cuenta' : 'cuentan'} para el descuento` : ''}.{/if}
				</p>

				<div class="mas-info" data-testid="description-card">
					<p class="des">{frase(product.description) || defaultProductDescription}</p>
					{#if details.length > 0}
						<dl>
							{#each details as [label, value] (label)}<div><dt>{label}</dt><dd>{value}</dd></div>{/each}
						</dl>
					{/if}
					<ul class="datos">
						<li class="gota pago">
							<img src="/images/payments/yape_sq.webp" alt="" width="24" height="24" loading="lazy" /><img src="/images/payments/plin_sq.webp" alt="" width="24" height="24" loading="lazy" />Paga con Yape o Plin
						</li>
						<li class="gota"><Trazo name="tienda" size={17} />Recojo gratis en Huancayo</li>
						<li class="gota"><Trazo name="camion" size={17} />Envíos a todo el Perú</li>
					</ul>
				</div>
			</div>
		</div>
	{/key}

	{#if related.length > 0}
		<section class="sec otros">
			<div class="tit"><h2>También te puede <em>servir</em></h2></div>
			<ProductGrid products={related} filas testid="related-grid" />
		</section>
	{/if}
{/if}

<style>
	.ficha {
		display: grid;
		grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr);
		align-items: start;
		gap: 12px 14px;
		padding: 16px var(--lado) 0;
	}
	.arriba {
		grid-column: 1 / -1;
	}
	.alto {
		height: 44px;
	}
	.foto {
		position: sticky;
		z-index: 4;
		top: 90px;
		width: 100%;
		height: min(calc(100svh - 104px), 50vw, 720px);
		overflow: hidden;
		border-radius: var(--r);
		background: var(--piel);
	}
	.cambio {
		position: absolute;
		inset: 0;
		animation: store-aparece 0.28s var(--sale) both;
	}
	.sello-rebaja {
		position: absolute;
		top: 18px;
		left: 18px;
		padding: 6px 18px;
		border-radius: 999px;
		background: var(--vino);
		color: #fff;
		font-size: 21px;
		font-weight: 800;
	}
	.info {
		padding: clamp(24px, 2.8vw, 42px);
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	.info > :global(*) {
		animation: store-sube 0.36s var(--sale) both;
	}
	.info > :global(:nth-child(n + 3)) {
		animation-delay: 0.045s;
	}
	h1 {
		font: 650 clamp(34px, 3.7vw, 54px) / 1.04 var(--font-display);
		letter-spacing: -0.02em;
		overflow-wrap: anywhere;
	}
	.pre {
		margin: 10px 0 8px;
		font-size: 24px;
	}
	.pre b {
		font: 650 32px/1.2 var(--font-display);
		color: var(--vino);
	}
	.pre s {
		margin-left: 4px;
		font-size: 19px;
		color: var(--suave);
	}
	.pre small {
		font-size: 16px;
		color: var(--suave);
	}
	.b1 {
		width: 80%;
		height: 52px;
	}
	.b2 {
		width: 40%;
		height: 26px;
		margin: 18px 0 34px;
	}
	.b3 {
		height: 210px;
	}
	fieldset {
		min-width: 0;
		margin-top: 24px;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 10px;
		padding: 0;
	}
	legend {
		font-weight: 700;
	}
	legend b {
		font-weight: 600;
		color: var(--suave);
	}
	.busca {
		width: 100%;
		min-height: 46px;
		margin-bottom: 10px;
		padding: 0 18px;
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
	.mues {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
		gap: 8px;
		max-height: 330px;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--oro) transparent;
	}
	.mues button {
		border-radius: 50%;
		position: relative;
		aspect-ratio: 1;
		overflow: hidden;
		background: var(--piel);
	}
	.mues button::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 50%;
		box-shadow:
			inset 0 0 0 0 var(--vino),
			inset 0 0 0 0 #fff;
		transition: box-shadow 0.16s;
	}
	.mues button:focus-visible {
		outline-offset: -2px;
	}
	.mues [aria-pressed='true']::after {
		box-shadow:
			inset 0 0 0 3px var(--vino),
			inset 0 0 0 6px #fff;
	}
	.mues .fuera {
		opacity: 0.4;
	}
	.esc {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 8px;
		border-radius: 26px;
		background: var(--piel);
	}
	/* La última fila se estira: nunca queda un hueco. */
	.esc button {
		flex: 1 1 88px;
		display: grid;
		align-content: center;
		justify-items: center;
		min-height: 96px;
		padding: 10px 6px;
		border-radius: 18px;
		background: var(--marfil);
		line-height: 1.32;
		text-align: center;
		transition:
			background-color 0.2s,
			color 0.2s;
	}
	@media (max-width: 480px) {
		.esc:has(button:nth-child(4):last-child) button {
			flex-basis: 40%;
		}
	}
	.esc button:focus-visible {
		outline-offset: -3px;
	}
	.esc span {
		font-weight: 700;
		font-size: 15px;
	}
	.esc small {
		font-size: 14px;
		color: var(--suave);
		transition: color 0.2s;
	}
	.esc b {
		font: 650 21px/1.3 var(--font-display);
	}
	.esc em {
		margin-top: 3px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--rebajafondo);
		color: var(--rebaja);
		font-weight: 800;
		font-size: 14px;
		font-style: normal;
	}
	.esc :is([aria-pressed='true'], [aria-checked='true']) {
		background: var(--vino);
		color: #fff;
	}
	.esc :is([aria-pressed='true'], [aria-checked='true']) small {
		color: #ffe9ee;
	}
	.falta {
		margin-top: 12px;
	}
	.compra {
		display: flex;
		gap: 12px;
		margin-top: 26px;
	}
	.agrega {
		position: relative;
		flex: 1;
		min-width: 0;
		padding: 0 14px;
		overflow: hidden;
	}
	.agrega .a,
	.agrega .b {
		display: flex;
		align-items: center;
		gap: 10px;
		white-space: nowrap;
		transition:
			transform 0.26s var(--sale),
			opacity 0.18s;
	}
	.agrega .b,
	.agrega.ok .a {
		opacity: 0;
		transform: translateY(110%);
	}
	.agrega .b {
		position: absolute;
	}
	.agrega.ok .a {
		transform: translateY(-110%);
	}
	.agrega.ok .b {
		opacity: 1;
		transform: none;
	}
	.nota {
		font-size: 15px;
		color: var(--suave);
	}
	.ya {
		min-height: 24px;
		margin-top: 10px;
	}
	.mas-info {
		display: grid;
		gap: 18px;
		margin-top: 18px;
		padding-top: 24px;
		border-top: 1px solid var(--linea);
	}
	.datos {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.pago {
		padding-left: 6px;
		background: var(--piel);
		color: var(--vino2);
	}
	.pago img {
		border-radius: 8px;
	}
	.pago img + img {
		margin-left: -4px;
	}
	.des {
		max-width: 52ch;
		white-space: pre-line;
	}
	dl div {
		display: grid;
		grid-template-columns: 130px 1fr;
		gap: 14px;
		padding: 9px 0;
		border-bottom: 1px solid var(--linea);
	}
	dt {
		color: var(--suave);
	}
	dd {
		overflow-wrap: anywhere;
	}
	@media (max-width: 760px) {
		.ficha {
			grid-template-columns: minmax(0, 1fr);
			position: relative;
			gap: 0;
			padding: 10px 12px 0;
		}
		/* La flecha de volver va sobre la foto: nada ocupa la parte de arriba. */
		.arriba {
			position: absolute;
			z-index: 5;
			top: 22px;
			left: 24px;
		}
		.sello-rebaja {
			top: 14px;
			right: 14px;
			left: auto;
			font-size: 19px;
		}
		.foto {
			position: relative;
			top: 0;
			height: auto;
			/* Casi cuadrada en cualquier celular, también con la pantalla recortada. */
			aspect-ratio: 7 / 6;
			max-height: max(310px, 62svh);
		}
		.info {
			margin-top: 6px;
			padding: 22px 18px 0;
		}
		.mues {
			grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
		}
		.compra {
			position: sticky;
			z-index: 6;
			/* Cápsula que flota justo encima del menú. */
			bottom: calc(78px + env(safe-area-inset-bottom));
			gap: 6px;
			margin: 22px -8px 0;
			padding: 5px;
			border-radius: 999px;
			background: var(--marfil);
			box-shadow:
				0 0 0 1px #5a28330d,
				0 8px 24px #5a28332e;
		}
		.mas-info {
			padding-bottom: 24px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.info > :global(*) {
			animation-name: store-aparece;
		}
		.agrega .a,
		.agrega .b {
			transform: none !important;
		}
	}
</style>

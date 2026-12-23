<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AvailabilityPill from '#lib/components/AvailabilityPill.svelte';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import DescriptionCard from '#lib/components/DescriptionCard.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { tour } from '#lib/ui/tour.svelte.ts';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { productLook } from '#lib/components/productLook.ts';
	import QuantityInput from '#lib/components/QuantityInput.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import { activeTier, nextTier, tierName, tierPercent, tiersFor } from '#lib/catalog/bulk-savings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import type { CatalogPresentation } from '#lib/catalog/types.ts';
	import { packUnitWord } from '#lib/catalog/sale-unit.ts';
	import {
		categoryNameOf,
		formatSoles,
		productImageCropBottom,
		productImageFit
	} from '#lib/catalog/visual.ts';
	import { activeVariants, isSquareDetail, stockStatusFor } from '#lib/catalog/view.ts';
	import { MAX_LINE_QUANTITY } from '#lib/domain/cart.ts';
	import { canRequest, packedVariantId, unitPriceFor } from '#lib/domain/pricing.ts';
	import { familyDisplayName, variantDisplayName } from '#lib/domain/search.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	const trust: { icon: IconName; title: string; text: string }[] = [
		{ icon: 'verified_outlined', title: 'Calidad premium', text: 'Artesanía y acabados impecables' },
		{ icon: 'inventory_2_outlined', title: 'Productos seleccionados', text: 'Insumos importados duraderos' },
		{ icon: 'chat_bubble_outline_rounded', title: 'Atención personalizada', text: 'Escríbenos directamente' }
	];

	// `url.searchParams` no existe al prerenderizar: la variante se lee ya en el navegador.
	let params = $state(new URLSearchParams());
	$effect(() => {
		void page.url.href;
		params = new URLSearchParams(window.location.search);
	});

	const catalog = $derived(catalogStore.catalog);
	const loading = $derived(catalog === null && catalogStore.status !== 'error');
	const product = $derived(
		catalog ? (catalog.products.find((item) => item.id === page.params.slug && item.isActive) ?? null) : null
	);

	// Opción elegida en la familia; sin ella, la primera activa (`variants.first` de Flutter).
	const variant = $derived.by(() => {
		if (!product) return null;
		const wanted = params.get('variante');
		const active = activeVariants(product);
		return active.find((item) => item.id === wanted) ?? active[0] ?? null;
	});
	const variantId = $derived(variant?.id ?? null);

	let quantity = $state(1);
	let packKey = $state<string | null>(null);
	let favorite = $state(false);
	/** `onHelp` del detalle: guía de un solo paso. */
	function openGuide(): void {
		tour.start([
			{ title: 'Elige y agrega', message: 'Elige una opción y la cantidad.', image: '/images/jashy_chibi_book.webp' }
		]);
	}

	// Cada producto u opción empieza en una unidad y en su primer paquete.
	const productId = $derived(product?.id ?? null);
	$effect(() => {
		void productId;
		void variantId;
		quantity = 1;
		// Un catálogo más nuevo del mismo producto no cambia lo que el cliente ya eligió.
		packKey = untrack(() => product?.presentations[0]?.key ?? null);
	});

	// Vista del producto (silenciosa y una vez por visita).
	$effect(() => {
		if (product) metrics.recordProductView(product.id);
	});

	const pack = $derived<CatalogPresentation | null>(
		product?.presentations.find((item) => item.key === packKey) ?? product?.presentations[0] ?? null
	);
	const lineVariantId = $derived(pack ? packedVariantId(variantId, pack) : variantId);

	const unitLabel = $derived(pack ? pack.label : (variant?.unitLabel || product?.unitLabel || ''));
	/** «por kilo», «por paquete»…: la unidad de la presentación elegida (sin unidad propia, paquete). */
	const perUnit = $derived(pack ? packUnitWord(pack.saleUnit) : unitLabel);
	const unitPrice = $derived(product ? unitPriceFor(product, quantity, lineVariantId) : 0);
	const totalCents = $derived(unitPrice * quantity);
	const canAdd = $derived(product ? canRequest(product, quantity, lineVariantId) : false);
	const canIncrease = $derived(
		product ? quantity < MAX_LINE_QUANTITY && canRequest(product, quantity + 1, lineVariantId) : false
	);
	// Con paquetes no hay escalas (el paquete se vende completo).
	const tiers = $derived(product && !pack ? tiersFor(product, variant) : []);
	const baseCents = $derived(product ? unitPriceFor(product, 1, lineVariantId) : 0);
	const currentTier = $derived(activeTier(tiers, quantity));
	const upcoming = $derived(nextTier(tiers, quantity));

	const title = $derived(product ? (variant ? variantDisplayName(variant) : product.name) : '');
	const detailImage = $derived(
		variant?.detailUrl ?? variant?.thumbUrl ?? product?.detailUrl ?? product?.thumbUrl ?? null
	);
	const previewImage = $derived(variant?.thumbUrl ?? product?.thumbUrl ?? detailImage);
	const square = $derived(product ? isSquareDetail(product) : false);
	const categoryHref = $derived(
		product ? `/catalogo?categoria=${encodeURIComponent(product.category)}` : '/catalogo'
	);
	const crumbs = $derived.by(() => {
		if (!product) return [];
		const category = { label: categoryNameOf(product), href: categoryHref };
		const familyName = familyDisplayName(product);
		if (!variant) return [category, { label: familyName }];
		return [
			category,
			{ label: familyName, href: `/catalogo?categoria=${encodeURIComponent(product.category)}&familia=${encodeURIComponent(product.id)}` },
			{ label: variantDisplayName(variant) }
		];
	});

	function setQuantity(next: number): void {
		const bounded = Math.min(MAX_LINE_QUANTITY, Math.max(1, next));
		if (product && canRequest(product, bounded, lineVariantId)) quantity = bounded;
	}

	function addToCart(): boolean {
		if (!product) return false;
		const added = cartStore.add(product, { quantity, variantId: lineVariantId });
		if (!added) notices.show('Revisa la disponibilidad o el límite del carrito.');
		return added;
	}
	function onAdd(): void {
		if (!product) return;
		const count = quantity;
		const name = product.name;
		if (!addToCart()) return;
		// Como `Navigator.pop`: vuelve a la lista y avisa con un enlace al carrito.
		goBack(categoryHref);
		notices.show(`${count} × ${name} agregado a tu carrito.`, {
			actionLabel: 'Ver carrito',
			onAction: () => openCart()
		});
	}
	function onBuyNow(): void {
		if (addToCart()) openCart();
	}
	function toggleFavorite(): void {
		favorite = !favorite;
		notices.show(favorite ? 'Agregado a tus favoritos 🌸' : 'Eliminado de tus favoritos', { durationMs: 2400 });
	}
</script>

<svelte:head>
	<title>{product ? `${title} · ${product.name}` : 'Producto'} · Expresiones</title>
	{#if product}
		<meta name="description" content={product.description || `${product.name} en Expresiones. Cotiza sin registro.`} />
	{/if}
</svelte:head>

{#if loading}
	<div class="mx-auto max-w-storefront px-5 pt-3 pb-8" aria-hidden="true" data-testid="product-skeleton">
		<div class="h-11"></div>
		<div class="mt-3 grid gap-6 md:grid-cols-[6fr_5fr] md:gap-8">
			<div class="aspect-square animate-pulse rounded-[24px] bg-card-edge"></div>
			<div class="h-[420px] animate-pulse rounded-[24px] surface-sunken"></div>
		</div>
	</div>
{:else if !product}
	<div class="mx-auto max-w-storefront px-5 pt-3 pb-4">
		<Breadcrumb items={[{ label: 'Catálogo' }]} onBack={() => goBack('/catalogo')} />
		<EmptyState
			icon="search_off_rounded"
			title="No encontramos este producto"
			message="Puede que ya no esté disponible. Mira el catálogo para ver las opciones vigentes."
		>
			{#snippet action()}
				<a href="/catalogo" class="btn-filled">Explorar catálogo</a>
			{/snippet}
		</EmptyState>
	</div>
{:else}
	<div class="mx-auto max-w-storefront px-5 pt-3 pb-2">
		<Breadcrumb items={crumbs} onBack={() => goBack(categoryHref)}>
			{#snippet trailing()}
				<button
					type="button"
					class="flex h-11 w-11 items-center justify-center rounded-[13px] border border-border"
					aria-label="¿Necesitas ayuda?"
					title="¿Necesitas ayuda?"
					onclick={openGuide}
				>
					<Icon name="help_outline_rounded" size={18} />
				</button>
			{/snippet}
		</Breadcrumb>
	</div>

	<div class="mx-auto max-w-storefront px-5 pt-3 pb-8">
		<div class="@container">
			<div class="flex flex-col gap-6 @min-[760px]:flex-row @min-[760px]:items-start @min-[760px]:gap-8">
				<div class="min-w-0 @min-[760px]:flex-[6_1_0%]">
					<div
						class={[
							'photo-surface relative overflow-hidden rounded-[24px]',
							square ? 'aspect-square' : 'aspect-[1.18] @min-[760px]:aspect-auto @min-[760px]:h-[520px]'
						]}
						data-testid="product-image"
						data-fly-source
					>
						<ProductVisual
							src={detailImage}
							placeholder={previewImage}
							label={title}
							fit={productImageFit(product, variant)}
							cropBottom={productImageCropBottom(product, variant)}
							colorHex={variant?.colorHex ?? null}
							category={product.category}
							look={productLook(product)}
							eager
						/>
					</div>
				</div>

				<div class="min-w-0 @min-[760px]:flex-[5_1_0%]">
				<section
					class="rounded-[24px] border border-border bg-surface p-[18px] @min-[760px]:p-7"
					data-testid="buy-box"
				>
					<div class="flex items-center justify-between">
						<p class="min-w-0 flex-1 text-label-sm font-semibold tracking-[1.1px] text-muted uppercase">
							{categoryNameOf(product)} · {product.name}
						</p>
						<button
							type="button"
							class={['flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px]', favorite ? 'text-pink-strong' : 'text-muted']}
							aria-label={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
							title={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
							aria-pressed={favorite}
							onclick={toggleFavorite}
						>
							<Icon name={favorite ? 'favorite_rounded' : 'favorite_border_rounded'} size={24} />
						</button>
					</div>

					<h1 class="mt-1 font-display text-headline-md leading-[1.18] font-semibold">{title}</h1>

					<div class="mt-4">
						{#if product.presentations.length > 0}
							<div role="radiogroup" aria-label="Presentación" data-testid="presentations">
								<p class="text-body-md">Presentación</p>
								{#each product.presentations as option (option.key)}
									{@const selected = option.key === pack?.key}
									<button
										type="button"
										role="radio"
										aria-checked={selected}
										class={['flex min-h-14 w-full items-center text-left', selected ? 'text-rose' : '']}
										onclick={() => {
											packKey = option.key;
											quantity = 1;
										}}
									>
										<Icon name={selected ? 'radio_button_checked' : 'radio_button_off'} size={18} />
										<span class="ml-4 min-w-0 flex-1 text-[13px]">{option.label}</span>
										<span class="ml-4 text-body-md">{formatSoles(option.priceCents)}</span>
									</button>
								{/each}
							</div>
						{/if}

						<div class="flex flex-wrap items-center gap-x-2">
							<p class="font-display text-[28px] leading-[1.2] font-semibold" data-testid="unit-price">
								{!pack && product.startingAt ? 'Desde ' : ''}{formatSoles(unitPrice)}
							</p>
							<p class="text-[13px] font-medium text-muted">por {perUnit}</p>
						</div>

						<div class="mt-3">
							<AvailabilityPill
								status={stockStatusFor(product, variant)}
								stock={variant?.stock ?? product.stock}
								{unitLabel}
							/>
						</div>

						{#if tiers.length > 0}
							<div class="bulk mt-4 w-full" data-testid="tiers">
								<p class="flex items-center text-[12px] font-extrabold tracking-[0.06em] text-rose-deep uppercase">
									<Icon name="loyalty_outlined" size={16} class="mr-[6px]" />
									Precio por mayor
								</p>
								<ul class="tiers mt-[10px]">
									{#each tiers as tier (tier.minQuantity)}
										{@const on = currentTier?.minQuantity === tier.minQuantity}
										{@const percent = tierPercent(baseCents, tier)}
										{@const name = tierName(tier)}
										<li>
											<button
												type="button"
												class={['tier flex min-h-[64px] w-full flex-col items-center justify-center rounded-[14px] px-1 py-2', on && 'on']}
												aria-pressed={on}
												aria-label={`${name ? `${name}: ` : ''}${tier.minQuantity} o más a ${formatSoles(tier.unitPriceCents)} c/u${percent > 0 ? `, ahorras ${percent}%` : ''}`}
												data-testid="tier-row"
												onclick={() => setQuantity(tier.minQuantity)}
											>
												{#if name}<span class="mb-[5px] text-center text-[12px] leading-[1.1] font-extrabold text-rose-deep" data-testid="tier-name">{name}</span>{/if}
												<span class="text-[12px] leading-none font-bold text-muted">{tier.minQuantity}+</span>
												<span class="mt-[5px] font-display text-[16px] leading-none font-semibold whitespace-nowrap">{formatSoles(tier.unitPriceCents)}</span>
												{#if percent > 0}
													<span class="pct mt-[5px] rounded-full px-[7px] py-px text-[11px] leading-[1.3] font-extrabold">−{percent}%</span>
												{/if}
											</button>
										</li>
									{/each}
								</ul>
								<p class="mt-[10px] min-h-[1.2em] text-[12.5px] leading-[1.3] font-semibold text-rose-deep" aria-live="polite" data-testid="tiers-hint">
									{#if upcoming}
										+{upcoming.missing} para {formatSoles(upcoming.tier.unitPriceCents)} c/u
									{:else if currentTier}
										Precio por mayor aplicado
									{/if}
								</p>
							</div>
						{/if}

						<div class="mt-[18px] flex items-center gap-3">
							<div class="w-[130px] shrink-0">
								<QuantityInput
									value={quantity}
									onChange={setQuantity}
									onDecrease={quantity === 1 ? null : () => (quantity -= 1)}
									onIncrease={canIncrease ? () => (quantity += 1) : null}
								/>
							</div>
							<button
								type="button"
								class="h-12 min-w-0 flex-1 rounded-full border-[1.5px] border-ink text-[14px] font-bold text-ink disabled:border-border disabled:text-muted"
								disabled={!canAdd}
								onclick={onBuyNow}
							>
								Cotizar ahora
							</button>
						</div>

						<button
							type="button"
							class="btn-filled mt-[10px] h-[50px] w-full text-[15px] disabled:bg-border disabled:text-muted"
							disabled={!canAdd}
							onclick={onAdd}
							data-testid="add-to-cart"
						>
							<Icon name="shopping_bag_outlined" size={20} />
							{canAdd ? `Añadir al carrito · ${formatSoles(totalCents)}` : 'No disponible por ahora'}
						</button>

						<div class="mt-[18px] flex w-full items-center rounded-[16px] border border-border bg-canvas px-[14px] py-3">
							<Icon name="calendar_month_outlined" size={22} />
							<p class="ml-3 text-body-sm leading-[1.35] text-ink">
								Puedes programar la fecha y horario de entrega o recojo en tu carrito.
							</p>
						</div>
					</div>
				</section>
				</div>
			</div>
		</div>
	</div>

	<div class="mx-auto max-w-storefront px-5">
		<div class="@container">
			<div class="flex flex-col gap-[18px] @min-[800px]:flex-row @min-[800px]:items-start @min-[800px]:gap-6">
				<div class="min-w-0 @min-[800px]:flex-[7_1_0%]">
					<DescriptionCard {product} />
				</div>
				<div class="w-full min-w-0 @min-[800px]:flex-[5_1_0%]">
				<div class="rounded-[24px] border border-border bg-pink-soft p-6">
					{#each trust as item, index (item.title)}
						{#if index > 0}<hr class="my-[14px] border-black/12" />{/if}
						<div class="flex items-start">
							<span class="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-ink text-white">
								<Icon name={item.icon} size={18} />
							</span>
							<div class="ml-[14px]">
								<p class="text-[14px] leading-[1.3] font-bold">{item.title}</p>
								<p class="mt-[3px] text-[12px] leading-[1.35] text-muted">{item.text}</p>
							</div>
						</div>
					{/each}
				</div>
				</div>
			</div>
		</div>
	</div>
	<div class="h-10"></div>

{/if}

<StoreFooter />

<style>
	/* Bloque compacto: crema con relieve suave (sin borde duro); el escalón vigente en rosa pétalo. */
	.bulk {
		padding: 12px;
		border-radius: 18px;
		background: var(--color-crema);
		color: var(--color-ink);
		box-shadow:
			0 2px 10px #8a294522,
			inset 0 1px 0 #ffffffcc;
	}
	.tiers {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
		gap: 8px;
	}
	.tier {
		background: #ffffffa0;
		transition: background-color 140ms ease-out, transform 120ms ease-out;
	}
	.tier:active {
		transform: scale(0.97);
	}
	.tier.on {
		background: var(--color-rose-light);
		box-shadow: 0 1px 4px #8a294530;
	}
	.pct {
		background: var(--color-pink-soft);
		color: var(--color-rose-deep);
	}
	.tier.on .pct {
		background: var(--color-rose-deep);
		color: var(--color-crema);
	}
	@media (prefers-reduced-motion: reduce) {
		.tier {
			transition: none;
		}
	}
</style>

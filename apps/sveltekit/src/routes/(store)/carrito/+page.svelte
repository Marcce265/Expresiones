<script lang="ts">
	import { goto } from '$app/navigation';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import QuantityInput from '#lib/components/QuantityInput.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import type { IconName } from '#lib/icons/paths.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { productImageCropBottom, productImageFit, formatSoles } from '#lib/catalog/visual.ts';
	import { MAX_LINE_QUANTITY } from '#lib/domain/cart.ts';
	import {
		canRequest,
		groupQuoteLines,
		quoteAmounts,
		resolveQuoteLines,
		sharesQuoteUnitPrice,
		type ResolvedQuoteLine
	} from '#lib/domain/pricing.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';

	const nextSteps: { icon: IconName; label: string }[] = [
		{ icon: 'person_outline_rounded', label: 'Datos de contacto' },
		{ icon: 'local_shipping_outlined', label: 'Recojo o envío por Shalom' },
		{ icon: 'calendar_today_outlined', label: 'Fecha disponible' }
	];

	const catalog = $derived(catalogStore.catalog);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const resolved = $derived<ResolvedQuoteLine[]>(resolveQuoteLines(cartStore.lines, productsById));
	const families = $derived(groupQuoteLines(resolved));
	const amounts = $derived(quoteAmounts(resolved));
	const loading = $derived(catalog === null && catalogStore.status !== 'error' && cartStore.lines.length > 0);
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	/** `_unitPriceText`: `S/ 5.00 por paquete · docena`. */
	function unitPriceText(line: ResolvedQuoteLine): string {
		const unit = line.product.unitLabel.toLowerCase();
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

<svelte:head>
	<title>Carrito · Expresiones</title>
</svelte:head>

<!-- El pie queda abajo aunque haya poco contenido (`Align.bottomCenter` de Flutter). -->
<div class="flex min-h-[calc(100svh-60px)] flex-col md:min-h-[calc(100svh-69px)] lg:min-h-svh">
<div class={['mx-auto w-full max-w-storefront flex-1 px-5 pt-3', resolved.length > 0 ? 'pb-10' : 'pb-4']}>
	<Breadcrumb items={[{ label: 'Carrito' }]} onBack={() => goBack('/')}>
		{#snippet trailing()}
			{#if resolved.length > 0}
				<span class="rounded-full border border-border bg-canvas px-3 py-[7px] text-label-md text-muted" data-testid="cart-count">
					{resolved.length} {resolved.length === 1 ? 'producto' : 'productos'}
				</span>
			{/if}
		{/snippet}
	</Breadcrumb>

	<div class="mt-4">
		{#if loading}
			<div class="h-[180px] animate-pulse rounded-card border border-border bg-surface" aria-hidden="true"></div>
		{:else if resolved.length === 0}
			<EmptyState
				icon="shopping_bag_outlined"
				title={text(StorefrontText.quoteEmptyTitle) || 'Tu cotización está vacía'}
				message={text(StorefrontText.quoteEmptyBody) || 'Explora el catálogo y agrega los materiales que quieras consultar.'}
			>
				{#snippet action()}
					<a href="/catalogo?categoria=materials" class="btn-filled"><Icon name="grid_view_rounded" size={18} />Explorar catálogo</a>
				{/snippet}
			</EmptyState>
		{:else}
			<div class="@container">
				<div class="flex flex-col gap-[18px] @min-[940px]:flex-row @min-[940px]:items-start @min-[940px]:gap-7">
					<div class="min-w-0 @min-[940px]:flex-[7_1_0%]">
					<section class="rounded-card border border-border bg-surface p-4" data-testid="cart-lines">
						<h1 class="text-title-md">Tu pedido</h1>
						<div class="mt-1">
							{#each families as family (`${family[0]!.product.id}:${family[0]!.product.unitLabel}`)}
								{@const first = family[0]!}
								{@const grouped = family.length > 1}
								{@const shared = grouped && sharesQuoteUnitPrice(family)}
								<div>
									{#if grouped}
										<p class="mt-[10px] text-title-sm">{first.product.name}</p>
										{#if shared}<p class="text-body-sm text-muted">{unitPriceText(first)}</p>{/if}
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
															item.line.quantity > 1
																? changeQuantity(item, item.line.quantity - 1)
																: cartStore.remove(item.line)}
														onIncrease={item.line.quantity < MAX_LINE_QUANTITY &&
														canRequest(item.product, item.line.quantity + 1, item.line.variantId)
															? () => changeQuantity(item, item.line.quantity + 1)
															: null}
													/>
												</div>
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
										<hr class="border-border" />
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
					</section>
					</div>

					<div class="min-w-0 @min-[940px]:flex-[3_1_0%]">
					<section class="rounded-card border border-border bg-surface p-[22px]" data-testid="cart-next">
						<div class="flex items-center">
							<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name="arrow_forward_rounded" size={21} /></span>
							<div class="ml-3 min-w-0">
								<h2 class="text-title-lg">Siguiente: datos para coordinar</h2>
								<p class="text-body-sm text-muted">Elige cómo recibir tu cotización y la fecha que prefieres.</p>
							</div>
						</div>
						<hr class="my-[18px] border-border" />
						{#each nextSteps as step, index (step.label)}
							<div class={['flex items-center', index > 0 ? 'mt-3' : '']}>
								<Icon name={step.icon} size={20} class="text-muted" />
								<span class="ml-[10px] text-body-md">{step.label}</span>
							</div>
						{/each}
						<a
							href="/coordinar"
							class="btn-filled mt-[22px] w-full"
							data-testid="continue-quote"
							onclick={(event) => {
								event.preventDefault();
								void goto('/coordinar');
							}}
						>
							Continuar con la cotización
						</a>
						<a
							href="/catalogo?categoria=materials"
							class="mt-2 flex min-h-11 w-full items-center justify-center rounded-[13px] px-[14px] py-[10px] text-[13.5px] font-semibold text-rose-deep"
							onclick={(event) => {
								event.preventDefault();
								void goto('/catalogo?categoria=materials');
							}}>Agregar más productos</a
						>
					</section>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>

<StoreFooter />
</div>

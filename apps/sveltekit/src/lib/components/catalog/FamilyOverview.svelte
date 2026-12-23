<script lang="ts">
	import DescriptionCard from '#lib/components/DescriptionCard.svelte';
	import { productLook } from '#lib/components/productLook.ts';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { familyDisplayName } from '#lib/domain/search.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { familyHeroAsset, formatSoles } from '#lib/catalog/visual.ts';
	import { tierName } from '#lib/catalog/bulk-savings.ts';
	import { familyMosaicImages, isSquareFamilyCover } from '#lib/catalog/view.ts';
	import { isOwnPackUnit, packUnitWord } from '#lib/catalog/sale-unit.ts';

	interface Props {
		product: CatalogProduct;
		sharedPricing: boolean;
	}
	let { product, sharedPricing }: Props = $props();

	// La portada que publica el administrador manda; la editorial local respalda a las familias sin foto.
	const cover = $derived(product.detailUrl ?? product.thumbUrl ?? familyHeroAsset(product));
	const mosaic = $derived(familyMosaicImages(product));
	const name = $derived(familyDisplayName(product));
	const square = $derived(isSquareFamilyCover(product));
	const withPresentations = $derived(product.presentations.length > 0);
	// Si algún precio se vende por otra unidad (kilo, unidad…), cada fila dice por cuál; si todos son paquetes, queda como siempre.
	const mixedUnits = $derived(product.presentations.some((pack) => isOwnPackUnit(pack.saleUnit)));
</script>

{#snippet priceRow(label: string, cents: number, suffix: string)}
	<div class="flex items-center gap-3">
		<span class="min-w-0 flex-1 text-body-md">{label}</span>
		<span class="text-label-lg">{formatSoles(cents)}{suffix}</span>
	</div>
{/snippet}

{#snippet tile(src: string | null)}
	<div class="relative min-h-0 min-w-0 flex-1 photo-surface">
		<ProductVisual {src} label={name} category={product.category} look={productLook(product)} />
	</div>
{/snippet}

<div class="@container" data-testid="family-overview">
	<div class="flex flex-col gap-3 @min-[720px]:flex-row @min-[720px]:items-start @min-[720px]:gap-4">
		<div class="min-w-0 @min-[720px]:flex-[3_1_0%]">
			<div
				class={['relative overflow-hidden photo-surface rounded-[20px]', square ? 'aspect-square' : 'aspect-[4/3]']}
				role="img"
				aria-label={`Portada de ${name}`}
			>
				{#if cover}
					<ProductVisual src={cover} label={name} category={product.category} look={productLook(product)} eager />
				{:else if mosaic.length >= 4}
					<div class="absolute inset-0 grid grid-cols-2 grid-rows-2 gap-[3px]">
						{#each mosaic.slice(0, 4) as image (image)}
							{@render tile(image)}
						{/each}
					</div>
				{:else if mosaic.length === 3}
					<div class="absolute inset-0 flex gap-[3px]">
						{@render tile(mosaic[0]!)}
						<div class="flex min-w-0 flex-1 flex-col gap-[3px]">
							{@render tile(mosaic[1]!)}
							{@render tile(mosaic[2]!)}
						</div>
					</div>
				{:else if mosaic.length === 2}
					<div class="absolute inset-0 flex gap-[3px]">
						{@render tile(mosaic[0]!)}
						{@render tile(mosaic[1]!)}
					</div>
				{:else}
					<ProductVisual src={mosaic[0] ?? null} label={name} category={product.category} look={productLook(product)} />
				{/if}
			</div>
		</div>
		<div class="flex min-w-0 flex-col gap-3 @min-[720px]:flex-[2_1_0%] @min-[720px]:gap-[14px]">
			<section class="rounded-[20px] border border-border bg-surface p-[18px]" data-testid="family-prices">
				{#if withPresentations}
					<p class="text-label-md tracking-[1.1px] uppercase">{mixedUnits ? 'Precios' : 'Precios por paquete'}</p>
					<p class="mt-2 text-body-md">El mismo precio para todos los colores</p>
					{#each product.presentations as pack (pack.key)}
						<hr class="my-[8.5px] border-border" />
						<div class="flex items-center">
							<span class="min-w-0 flex-1 text-body-md">{pack.label}</span>
							<span class="text-label-lg">{formatSoles(pack.priceCents)}</span>
						</div>
					{/each}
				{:else}
					<p class="text-label-md tracking-[1.1px] uppercase">Precios de la familia</p>
					<p class="mt-[7px] text-title-md">
						{sharedPricing ? 'Mismos precios para todas las opciones' : 'El precio depende de la presentación'}
					</p>
					<p class="mt-[5px] text-body-sm text-muted">
						{sharedPricing
							? 'Elige la opción que prefieras; la escala de precios es la misma y las cantidades se suman entre opciones.'
							: 'Revisa el precio indicado en cada modelo antes de elegir.'}
					</p>
					<div class="mt-[14px]">
						{#if sharedPricing}
							{@render priceRow(`Por ${product.unitLabel}`, product.basePriceCents, ' c/u')}
							{#each product.priceTiers as tier (tier.minQuantity)}
								<hr class="my-[8.5px] border-border" />
								{@const tierTitle = tierName(tier)}
								{@render priceRow(tierTitle ? `${tierTitle} (${tier.minQuantity} o más)` : (tier.label ?? `Desde ${tier.minQuantity}`), tier.unitPriceCents, ' c/u')}
							{/each}
						{:else}
							<div class="flex items-start rounded-[16px] bg-canvas p-4">
								<Icon name="info_outline_rounded" size={20} />
								<div class="ml-3">
									<p class="text-label-lg">Precios individuales</p>
									<p class="mt-[3px] text-body-sm text-muted">Cada presentación conserva su propio precio.</p>
								</div>
							</div>
						{/if}
					</div>
				{/if}
			</section>
			<DescriptionCard {product} compact />
		</div>
	</div>
</div>

<script lang="ts">
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { categoryLabels } from '#lib/catalog/visual.ts';
	import { defaultProductDescription, descriptionBadges } from '#lib/catalog/view.ts';

	interface Props {
		product: CatalogProduct;
		/** Familia: algo menos de relleno y esquinas (`compact` de Flutter). */
		compact?: boolean;
	}
	let { product, compact = false }: Props = $props();

	const badges = $derived(descriptionBadges(product));
</script>

<section
	class={['surface-relief w-full', compact ? 'rounded-[20px] p-[18px]' : 'rounded-[24px] p-6']}
	data-testid="description-card"
>
	<h2 class="font-display text-headline-sm font-semibold">Descripción del producto</h2>
	<p class="mt-[6px] text-label-md font-semibold text-muted">Línea {categoryLabels[product.category]} · Expresiones</p>
	<p class="mt-[14px] text-body-md leading-[1.55]">
		{product.description !== '' ? product.description : defaultProductDescription}
	</p>
	{#if badges.length > 0}
		<ul class="mt-[18px] flex flex-wrap gap-2">
			{#each badges as badge (badge)}
				<li class="rounded-full bg-pink-soft px-[13px] py-[7px] text-[12px] leading-[1.3] font-bold tracking-[0.02em] text-rose-deep shadow-[inset_0_1px_1px_#fffcf6]">{badge}</li>
			{/each}
		</ul>
	{/if}
</section>

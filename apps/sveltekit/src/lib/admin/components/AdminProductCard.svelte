<script lang="ts">
	import { touchDrag } from '../touch-drag.ts';
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { categoryLabels, formatSoles, productImageFit, tileImage } from '#lib/catalog/visual.ts';

	interface Props {
		product: CatalogProduct;
		compact: boolean;
		reorder: boolean;
		busy: boolean;
		canUp: boolean;
		canDown: boolean;
		onedit: () => void;
		onup: () => void;
		ondown: () => void;
		ondragstart: () => void;
		ondrop: () => void;
		ontouchdrop: (target: string) => void;
	}
	let { product, compact, reorder, busy, canUp, canDown, onedit, onup, ondown, ondragstart, ondrop, ontouchdrop }: Props = $props();

	const price = $derived(unitPriceFor(product, 1, null));
	const priceText = $derived(`${product.startingAt ? 'Desde ' : ''}${formatSoles(price)}`);
	const category = $derived((product.attributes.catalogGroup ?? categoryLabels[product.category]).toUpperCase());
	let over = $state(false);
</script>

<div
	class={['relative h-full rounded-[22px]', reorder ? 'border-2 p-0.5 transition-colors' : '', reorder && over ? 'border-ink' : 'border-transparent']}
	data-testid="admin-product-card"
	data-slug={product.id}
	data-drop-id={product.id}
	use:touchDrag={{ enabled: reorder && !busy, onstart: ondragstart, ondrop: ontouchdrop }}
	role="group"
	draggable={reorder && !busy}
	ondragstart={(event) => {
		event.dataTransfer?.setData('text/plain', product.id);
		ondragstart();
	}}
	ondragover={(event) => {
		if (!reorder) return;
		event.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(event) => {
		event.preventDefault();
		over = false;
		if (reorder) ondrop();
	}}
>
	<div class="group relative flex h-full flex-col overflow-hidden rounded-card border border-card-edge bg-surface shadow-[0_5px_12px_rgba(0,0,0,0.055)]">
		<div class="relative min-h-0 flex-1 bg-white">
			<ProductVisual src={tileImage(product, null)} label={product.name} fit={productImageFit(product, null)} category={product.category} />
		</div>
		<div class={compact ? 'px-3 pt-[10px] pb-3' : 'px-[15px] pt-3 pb-[15px]'}>
			<p class="mb-1 truncate text-[9px] leading-[1.22] font-semibold tracking-[0.75px] text-muted">{category}</p>
			<p class={['line-clamp-2 leading-[1.22] font-semibold', compact ? 'text-[13px]' : 'text-[14px]']}>
				{#if reorder}<span>{product.name}</span>{:else}<button type="button" class="text-left after:absolute after:inset-0 after:content-['']" onclick={onedit}>{product.name}</button>{/if}
			</p>
			<p class={['mt-[3px] truncate leading-[1.45] text-muted', compact ? 'text-[10px]' : 'text-[11px]']}>Por {product.unitLabel}</p>
			<div class="mt-[5px] flex items-center gap-2">
				<p class={['min-w-0 flex-1 truncate font-display leading-[1.2] font-semibold', compact ? 'text-[16px]' : 'text-[17px]']}>{priceText}</p>
				<span class="flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[14px] bg-pink-soft text-rose-deep" aria-hidden="true"><Icon name="arrow_forward_rounded" size={17} /></span>
			</div>
		</div>
	</div>
	{#if !reorder}
		<button
			type="button"
			class="absolute top-[10px] right-[10px] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white shadow-[0_3px_6px_rgba(0,0,0,0.3)]"
			title={`Editar ${product.name}`}
			aria-label={`Editar ${product.name}`}
			onclick={onedit}
		>
			<Icon name="edit_rounded" size={24} />
		</button>
	{:else}
		<div class="absolute top-2 left-2 z-10 flex flex-col rounded-full bg-ink/90">
			<button type="button" class="flex h-[30px] w-[34px] items-center justify-center text-white disabled:text-white/40" title="Subir" aria-label="Subir {product.name}" disabled={busy || !canUp} onclick={onup}><Icon name="keyboard_arrow_up_rounded" size={18} /></button>
			<span class="mx-auto h-px w-[22px] bg-white/25"></span>
			<button type="button" class="flex h-[30px] w-[34px] items-center justify-center text-white disabled:text-white/40" title="Bajar" aria-label="Bajar {product.name}" disabled={busy || !canDown} onclick={ondown}><Icon name="keyboard_arrow_down_rounded" size={18} /></button>
		</div>
		<span class="absolute top-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-ink/90 text-white" title="Arrastra para reordenar"><Icon name="drag_indicator_rounded" size={20} /></span>
	{/if}
</div>

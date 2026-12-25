<script lang="ts">
	import Icon from './Icon.svelte';
	import type { ImageFit } from '#lib/catalog/visual.ts';
	import { palettes, type ProductLook } from './productLook.ts';

	interface Props {
		src: string | null;
		label: string;
		fit?: ImageFit;
		/** Fracción inferior recortada (cinta satinada). */
		cropBottom?: number;
		colorHex?: string | null;
		category?: string;
		/** Primera pantalla: sin carga diferida. */
		eager?: boolean;
		/** Miniatura que se ve mientras llega la foto grande. */
		placeholder?: string | null;
		/** Tienda: sin foto se muestra el emoji y el tono pastel del producto (como en el panel). */
		look?: ProductLook | null;
	}
	let {
		src,
		label,
		fit = 'cover',
		cropBottom = 0,
		colorHex = null,
		category = 'materials',
		eager = false,
		placeholder = null,
		look = null
	}: Props = $props();

	let failed = $state(false);
	let loaded = $state(false);
	/** La grande ya terminó de aparecer: recién ahí se quita la miniatura (antes, parpadeaba). */
	let settled = $state(false);
	$effect(() => {
		// Una imagen nueva reinicia el estado de carga.
		void src;
		failed = false;
		loaded = false;
		settled = false;
	});

	const accent = $derived(
		colorHex && /^#[0-9a-f]{6}$/i.test(colorHex)
			? colorHex
			: category === 'bouquets'
				? '#E9A3B3'
				: category === 'personalized_gifts'
					? '#D9B36D'
					: '#8BA17D'
	);
	const icon = $derived(
		category === 'bouquets' ? 'local_florist_outlined' : category === 'personalized_gifts' ? 'card_giftcard_outlined' : 'auto_awesome_outlined'
	);
	const visible = $derived(1 - cropBottom);
</script>

{#if src && !failed}
	<div class="pv-wrap absolute inset-0 overflow-hidden bg-white">
		{#if placeholder && placeholder !== src}
			{#if !settled}
				<img
					src={placeholder}
					alt=""
					aria-hidden="true"
					class={['pv-img absolute top-0 left-0 w-full', fit === 'cover' ? 'object-cover' : 'object-contain']}
					style:height={cropBottom > 0 ? `${100 / visible}%` : '100%'}
				/>
			{/if}
		{:else if !loaded}
			<div class="absolute inset-0 animate-pulse bg-card-edge" aria-hidden="true"></div>
		{/if}
		<img
			{src}
			alt={label}
			width="480"
			height="480"
			loading={eager ? 'eager' : 'lazy'}
			fetchpriority={eager ? 'high' : 'low'}
			decoding="async"
			class={[
				'pv-img absolute top-0 left-0 w-full transition-opacity duration-150',
				fit === 'cover' ? 'object-cover' : 'object-contain',
				loaded ? 'opacity-100' : 'opacity-0'
			]}
			style:height={cropBottom > 0 ? `${100 / visible}%` : '100%'}
			onload={() => (loaded = true)}
			ontransitionend={() => (settled = loaded)}
			onerror={() => (failed = true)}
		/>
	</div>
{:else if look}
	{@const colors = palettes[look.tone] ?? palettes[0]}
	<div
		class="absolute inset-0 flex items-center justify-center overflow-hidden [container-type:inline-size]"
		style:background={`radial-gradient(ellipse at 43% 34%, #fffaf165, transparent 67%), linear-gradient(140deg, ${colors[0]}, ${colors[1]})`}
		role="img"
		aria-label={label}
	>
		<span class="pv-emoji block text-[51cqi] leading-none" aria-hidden="true">{look.emoji}</span>
		<i class="pv-spark top-[15%] right-[15%] h-[9%] w-[7%]"></i>
		<i class="pv-spark top-[11%] right-[23%] h-[6%] w-[4%]"></i>
		<i class="pv-spark top-[73%] left-[14%] h-[9%] w-[5%]"></i>
	</div>
{:else}
	<div
		class="absolute inset-0 flex items-center justify-center overflow-hidden"
		style:background={`linear-gradient(135deg, color-mix(in srgb, ${accent} 28%, white), color-mix(in srgb, ${accent} 72%, #f7f4ef))`}
		role="img"
		aria-label={label}
	>
		<Icon name={icon} size={52} class="opacity-80" />
	</div>
{/if}

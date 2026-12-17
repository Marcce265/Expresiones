<script lang="ts">
	import Icon from './Icon.svelte';
	import type { ImageFit } from '#lib/catalog/visual.ts';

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
	}
	let {
		src,
		label,
		fit = 'cover',
		cropBottom = 0,
		colorHex = null,
		category = 'materials',
		eager = false,
		placeholder = null
	}: Props = $props();

	let failed = $state(false);
	let loaded = $state(false);
	$effect(() => {
		// Una imagen nueva reinicia el estado de carga.
		void src;
		failed = false;
		loaded = false;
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
	<div class="absolute inset-0 overflow-hidden bg-white">
		{#if !loaded}
			{#if placeholder && placeholder !== src}
				<img
					src={placeholder}
					alt=""
					aria-hidden="true"
					class={['absolute top-0 left-0 w-full', fit === 'cover' ? 'object-cover' : 'object-contain']}
					style:height={cropBottom > 0 ? `${100 / visible}%` : '100%'}
				/>
			{:else}
				<div class="absolute inset-0 animate-pulse bg-card-edge" aria-hidden="true"></div>
			{/if}
		{/if}
		<img
			{src}
			alt={label}
			width="480"
			height="480"
			loading={eager ? 'eager' : 'lazy'}
			decoding="async"
			class={[
				'absolute top-0 left-0 w-full transition-opacity duration-150',
				fit === 'cover' ? 'object-cover' : 'object-contain',
				loaded ? 'opacity-100' : 'opacity-0'
			]}
			style:height={cropBottom > 0 ? `${100 / visible}%` : '100%'}
			onload={() => (loaded = true)}
			onerror={() => (failed = true)}
		/>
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

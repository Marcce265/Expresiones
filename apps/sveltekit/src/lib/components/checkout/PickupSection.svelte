<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import LeafletMap from './LeafletMap.svelte';

	/** `_PickupDestinationSection`: el local, su dirección y el mapa. */
	interface Props {
		name: string;
		address: string;
		latitude: number | null;
		longitude: number | null;
	}
	let { name, address, latitude, longitude }: Props = $props();

	const hasCoordinates = $derived(
		latitude !== null && longitude !== null && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
	);
	let width = $state(0);
	const wide = $derived(width >= 880);
</script>

<div class="pt-[22px]" bind:clientWidth={width} data-testid="pickup-section">
	<p class="text-label-md tracking-[0.8px] uppercase">Ubicación de recojo</p>
	<div class={['mt-[10px] flex gap-3', wide ? 'flex-row items-start gap-[18px]' : 'flex-col']}>
		<div class={['rounded-[18px] border border-border bg-surface p-5', wide ? 'min-w-0 flex-[5_1_0%]' : '']}>
			<div class="flex items-start">
				<span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name="storefront_outlined" size={24} /></span>
				<div class="ml-3 min-w-0 flex-1">
					<p class="text-body-sm text-muted">Punto de recojo</p>
					<p class="text-title-md">{name}</p>
				</div>
				{#if hasCoordinates}<Icon name="check_circle_rounded" size={24} />{/if}
			</div>
			<div class="mt-[18px] flex items-start">
				<Icon name="place_outlined" size={17} class="mt-[2px] text-muted" />
				<p class="ml-2 min-w-0 flex-1 text-body-sm">{address}</p>
			</div>
			<p class="mt-[14px] text-body-sm">
				{hasCoordinates
					? 'Revisa la ubicación directamente en el mapa y elige un horario disponible.'
					: 'La dirección y el horario se mostrarán antes de finalizar.'}
			</p>
		</div>
		<div class={wide ? 'min-w-0 flex-[7_1_0%]' : ''}>
			{#if hasCoordinates}
				<LeafletMap mode="pickup" height={320} store={{ name, address, latitude: latitude!, longitude: longitude! }} />
			{:else}
				<div class="flex h-[320px] w-full flex-col items-center justify-center rounded-[20px] border border-border bg-pink-soft p-6 text-center">
					<Icon name="map_outlined" size={42} />
					<p class="mt-[10px] text-title-md">Ubicación de recojo pendiente</p>
					<p class="mt-1 text-body-sm">El administrador todavía no ha configurado las coordenadas.</p>
				</div>
			{/if}
		</div>
	</div>
</div>

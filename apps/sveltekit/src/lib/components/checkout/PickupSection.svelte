<script lang="ts">
	import LeafletMap from './LeafletMap.svelte';

	/** El local de recojo, su dirección y el mapa. */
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
</script>

<div class="local" data-testid="pickup-section">
	<div class="dir">
		<p class="apunte">Punto de recojo</p>
		<p class="nombre">{name}</p>
		<p>{address}</p>
		{#if !hasCoordinates}<p class="apunte">La dirección y el horario se mostrarán antes de finalizar.</p>{/if}
	</div>
	{#if hasCoordinates}
		<LeafletMap mode="pickup" height={320} store={{ name, address, latitude: latitude!, longitude: longitude! }} />
	{/if}
</div>

<style>
	.local {
		display: grid;
		gap: 16px;
		padding-top: 22px;
		animation: store-sube 0.28s var(--sale) both;
	}
	.nombre {
		font-size: 18px;
		font-weight: 800;
	}
	@media (prefers-reduced-motion: reduce) {
		.local {
			animation-name: store-aparece;
		}
	}
</style>

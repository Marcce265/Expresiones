<script lang="ts">
	interface Props {
		size?: number;
		/**
		 * Dentro de un botón: toma el color del texto del botón (blanco si está activo,
		 * gris si está deshabilitado), así siempre se ve.
		 */
		light?: boolean;
		label?: string;
	}
	let { size = 18, light = false, label = 'Cargando' }: Props = $props();
</script>

<span
	class={[
		'admin-spinner inline-block shrink-0 animate-spin rounded-full border-2 border-t-transparent',
		light ? 'border-current' : 'border-rose'
	]}
	style:width="{size}px"
	style:height="{size}px"
	role="progressbar"
	aria-label={label}
></span>

<style>
	@media (prefers-reduced-motion: reduce) {
		.admin-spinner {
			animation: admin-spinner-pulse 1.4s ease-in-out infinite;
		}
		@keyframes admin-spinner-pulse {
			50% {
				opacity: 0.35;
			}
		}
	}
</style>

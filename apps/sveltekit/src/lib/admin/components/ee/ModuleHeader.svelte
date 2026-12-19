<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * `#moduleHeader` del HTML aprobado: línea pequeña rosa en mayúsculas y título Fraunces.
	 * Catálogo, Entregas y Portada lo comparten para que el título y el primer bloque
	 * empiecen en la misma coordenada al cambiar de módulo.
	 */
	let { kicker, title, action }: { kicker: string; title: string; action?: Snippet } = $props();
</script>

<header class="module-header" data-testid="module-header">
	<div>
		<div class="kicker" data-testid="admin-count">{kicker}</div>
		<!-- El panel enfoca este título al cambiar de sección (lector de pantalla y teclado). -->
		<h1 class="admin-section-title" tabindex="-1">{title}</h1>
	</div>
	{#if action}{@render action()}{/if}
</header>

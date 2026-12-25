<script lang="ts">
	import { onMount } from 'svelte';
	import { metrics } from './client.ts';
	import { isAdminPath } from './clarity.ts';

	/** Cuenta la visita (una vez por sesión del navegador). Nunca actúa dentro de /admin. */
	onMount(() => {
		if (isAdminPath(location.pathname)) return;
		// Contar puede esperar: primero, la tienda. De dónde vino se anota ya, por si cambia de página.
		const visit = { referrer: document.referrer, search: location.search, host: location.hostname, width: window.innerWidth };
		const timer = setTimeout(() => metrics.recordVisit(visit), 1200);
		return () => clearTimeout(timer);
	});
</script>

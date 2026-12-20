<script lang="ts">
	import { onMount } from 'svelte';
	import { metrics } from './client.ts';
	import { isAdminPath } from './clarity.ts';

	/** Cuenta la visita (una vez por sesión del navegador). Nunca actúa dentro de /admin. */
	onMount(() => {
		if (isAdminPath(location.pathname)) return;
		metrics.recordVisit();
	});
</script>

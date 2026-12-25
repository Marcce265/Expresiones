<script lang="ts">
	import { onMount } from 'svelte';
	import './seal.css';
	import { SEAL_ID, sealMarkup } from './seal-markup.ts';
	import { STORE_INTRO_MS, watchSeal } from './seal-timing.ts';

	/** Al abrir directo un producto, el sello ya está en pantalla (lo puso `hooks.server.ts`): sigue ese, sin empezar otro. */
	const early = typeof document === 'undefined' ? null : document.getElementById(SEAL_ID);
	let gone = $state(early !== null);
	let seal = $state<HTMLDivElement>();

	onMount(() => {
		const finish = () => {
			early?.remove();
			gone = true;
		};
		const force = new URLSearchParams(location.search).has('carga');
		try {
			const key = 'exp-tienda-carga-vista';
			if (!force && sessionStorage.getItem(key) !== null) {
				finish();
				return;
			}
			sessionStorage.setItem(key, '1');
		} catch {
			// Sin almacenamiento se muestra el sello completo.
		}
		document.documentElement.classList.remove('sin-carga');
		const node = early ?? seal;
		if (!node) return;
		if (early) {
			const shown = Number(early.getAnimations()[0]?.currentTime ?? 0);
			early.style.setProperty('--intro', `${Math.max(STORE_INTRO_MS, shown)}ms`);
		}
		return watchSeal(node, finish);
	});
</script>

{#if !gone}
	<div bind:this={seal} class="sello-tienda" style:--intro="{STORE_INTRO_MS}ms" role="status" data-testid="store-loading">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- texto fijo del código -->
		{@html sealMarkup}
	</div>
{/if}

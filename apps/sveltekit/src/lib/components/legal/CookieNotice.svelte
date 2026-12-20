<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';

	/**
	 * Aviso de almacenamiento técnico (primera visita). La tienda no usa cookies publicitarias ni de
	 * rastreo; el aviso solo informa y se recuerda en este dispositivo con la fecha en que se pulsó «Entendido».
	 */
	const COOKIE_NOTICE_KEY = 'expresiones.cookie_notice.v1';

	let visible = $state(false);
	let touring = $state(false);
	let stopWatching = (): void => {};
	const inAdmin = $derived(page.url.pathname.startsWith('/admin'));

	onMount(() => {
		const params = new URLSearchParams(location.search);
		// Pruebas automáticas: sin aviso (salvo ?aviso=1 para revisarlo), como la precarga con ?carga=1.
		if (navigator.webdriver && !params.has('aviso')) return;
		try {
			if (localStorage.getItem(COOKIE_NOTICE_KEY) !== null) return;
		} catch {
			// Sin almacenamiento se muestra siempre.
		}
		// Espera a que termine la precarga del sello y se oculta mientras esté abierta la guía de
		// Jashy (que puede abrirse un poco después): así nunca se superponen.
		let quiet = 0;
		let tries = 0;
		const timer = setInterval(() => {
			tries += 1;
			const loading = document.querySelector('[data-testid="store-loading"]') !== null && tries < 60;
			touring = document.querySelector('[data-testid="jashy-tour"], [data-testid="jashy-guide"]') !== null;
			quiet = loading || touring ? 0 : quiet + 1;
			if (quiet >= 6) visible = true;
		}, 400);
		stopWatching = () => clearInterval(timer);
		return stopWatching;
	});

	function accept(): void {
		stopWatching();
		try {
			localStorage.setItem(COOKIE_NOTICE_KEY, JSON.stringify({ acceptedAt: new Date().toISOString() }));
		} catch {
			// Sin almacenamiento: se oculta durante esta visita.
		}
		visible = false;
	}
</script>

{#if visible && !touring && !inAdmin}
	<div
		class="cookie-notice fixed right-3 left-3 z-[45] mx-auto max-w-[420px] lg:right-[120px] lg:left-auto lg:mx-0"
		role="region"
		aria-label="Aviso de almacenamiento y cookies"
		data-testid="cookie-notice"
	>
		<div class="surface-relief rounded-[20px] p-4">
			<p class="text-body-sm">
				Usamos solo almacenamiento técnico para que tu carrito y tus datos de coordinación funcionen. No usamos cookies publicitarias ni de rastreo.
			</p>
			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				<a
					href="/cookies"
					class="inline-flex min-h-11 items-center rounded-full px-2 text-[13.5px] font-semibold text-rose-deep underline underline-offset-2"
					>Política de cookies</a
				>
				<button type="button" class="btn-filled min-h-11 px-6 py-2 text-[13.5px]" onclick={accept}>Entendido</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* Encima de Jashy y del menú flotante del celular; en escritorio, junto a Jashy. */
	.cookie-notice {
		bottom: calc(env(safe-area-inset-bottom, 0px) + 176px);
	}
	@media (min-width: 1024px) {
		.cookie-notice {
			bottom: calc(env(safe-area-inset-bottom, 0px) + 16px);
		}
	}
	.cookie-notice :is(a, button):focus-visible {
		outline: 2px solid var(--color-rose);
		outline-offset: 2px;
	}
</style>

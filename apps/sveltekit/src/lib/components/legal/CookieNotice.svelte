<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import {
		isAdminPath,
		loadClarity,
		readAnalyticsConsent,
		resolveClarityId,
		saveAnalyticsConsent,
		type AnalyticsChoice
	} from '#lib/metrics/clarity.ts';
	import { configuredClarityId } from '#lib/metrics/clarity-env.ts';

	/**
	 * Aviso de almacenamiento técnico (primera visita). Sin ID de Clarity (hoy) la tienda no usa cookies
	 * publicitarias ni de rastreo: el aviso solo informa y se recuerda con la fecha en que se pulsó
	 * «Entendido». Con `PUBLIC_CLARITY_ID` pide consentimiento para el mapa de calor: «Aceptar» o
	 * «Solo lo necesario», con la misma prioridad visual, y Clarity solo se carga si se acepta.
	 */
	const COOKIE_NOTICE_KEY = 'expresiones.cookie_notice.v1';

	let visible = $state(false);
	let touring = $state(false);
	/** `true` cuando hay mapa de calor configurado: el aviso pasa a pedir consentimiento. */
	let consentMode = $state(false);
	let clarityId: string | null = null;
	let stopWatching = (): void => {};
	const inAdmin = $derived(page.url.pathname.startsWith('/admin'));

	onMount(() => {
		clarityId = resolveClarityId(configuredClarityId);
		consentMode = clarityId !== null && !isAdminPath(location.pathname);
		if (consentMode && clarityId !== null) {
			try {
				// Elección ya guardada y vigente: aceptó antes, se carga; si no, no se hace nada.
				if (readAnalyticsConsent(localStorage)?.choice === 'accepted') loadClarity(clarityId);
			} catch {
				// Sin almacenamiento no hay elección guardada.
			}
		}
		const params = new URLSearchParams(location.search);
		// Pruebas automáticas: sin aviso (salvo ?aviso=1 para revisarlo), como la precarga con ?carga=1.
		if (navigator.webdriver && !params.has('aviso')) return;
		try {
			if (consentMode ? readAnalyticsConsent(localStorage) !== null : localStorage.getItem(COOKIE_NOTICE_KEY) !== null) return;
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

	/** Con mapa de calor: guarda la elección (con versión) y carga Clarity solo si aceptó. */
	function choose(choice: AnalyticsChoice): void {
		stopWatching();
		try {
			saveAnalyticsConsent(localStorage, choice);
		} catch {
			// Sin almacenamiento: vale solo para esta visita.
		}
		if (choice === 'accepted' && clarityId !== null) loadClarity(clarityId);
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
			{#if consentMode}
				<p class="text-body-sm">
					Usamos almacenamiento técnico para que tu carrito y tus datos de coordinación funcionen. Si aceptas, también usamos Microsoft Clarity (cookies de analítica) para ver de forma anónima cómo se usa la tienda y mejorarla; no recibe lo que escribes en los formularios. No usamos cookies publicitarias. Puedes cambiar tu elección cuando quieras en la política de cookies.
				</p>
			{:else}
				<p class="text-body-sm">
					Usamos solo almacenamiento técnico para que tu carrito y tus datos de coordinación funcionen. No usamos cookies publicitarias ni de rastreo.
				</p>
			{/if}
			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				<a
					href="/cookies"
					class="inline-flex min-h-11 items-center rounded-full px-2 text-[13.5px] font-semibold text-rose-deep underline underline-offset-2"
					>Política de cookies</a
				>
				{#if !consentMode}
					<button type="button" class="btn-filled min-h-11 px-6 py-2 text-[13.5px]" onclick={accept}>Entendido</button>
				{/if}
			</div>
			{#if consentMode}
				<div class="mt-3 grid grid-cols-2 gap-2">
					<button type="button" class="btn-filled min-h-11 px-3 py-2 text-[13.5px]" onclick={() => choose('necessary')}>Solo lo necesario</button>
					<button type="button" class="btn-filled min-h-11 px-3 py-2 text-[13.5px]" onclick={() => choose('accepted')}>Aceptar</button>
				</div>
			{/if}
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

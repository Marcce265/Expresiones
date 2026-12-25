<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { configuredAnalytics, startAnalytics, toolNames, type Analytics } from '#lib/metrics/analitica.ts';
	import { isAdminPath, readAnalyticsConsent, saveAnalyticsConsent, type AnalyticsChoice } from '#lib/metrics/clarity.ts';

	/**
	 * Aviso de almacenamiento técnico (primera visita). Sin herramientas de analítica configuradas la tienda no
	 * usa cookies publicitarias ni de rastreo: el aviso solo informa y se recuerda con la fecha en que se pulsó
	 * «Entendido». Con Google Analytics o Clarity pide consentimiento: «Aceptar» o «Solo lo necesario», con la
	 * misma prioridad visual, y solo se cargan si se acepta.
	 */
	const COOKIE_NOTICE_KEY = 'expresiones.cookie_notice.v1';

	let visible = $state(false);
	let touring = $state(false);
	/** Con analítica configurada el aviso pasa a pedir consentimiento. */
	let tools = $state.raw<Analytics | null>(null);
	const consentMode = $derived(tools !== null);
	let stopWatching = (): void => {};
	const inAdmin = $derived(page.url.pathname.startsWith('/admin'));

	onMount(() => {
		tools = isAdminPath(location.pathname) ? null : configuredAnalytics();
		if (tools !== null) {
			try {
				// Elección ya guardada y vigente: aceptó antes, se carga; si no, no se hace nada.
				if (readAnalyticsConsent(localStorage)?.choice === 'accepted') startAnalytics(tools);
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

	/** Guarda la elección (con versión) y carga la analítica solo si aceptó. */
	function choose(choice: AnalyticsChoice): void {
		stopWatching();
		try {
			saveAnalyticsConsent(localStorage, choice);
		} catch {
			// Sin almacenamiento: vale solo para esta visita.
		}
		if (choice === 'accepted' && tools !== null) startAnalytics(tools);
		visible = false;
	}
</script>

{#if visible && !touring && !inAdmin}
	<div class="cookies" role="region" aria-label="Aviso de almacenamiento y cookies" data-testid="cookie-notice">
		{#if tools}
			<p>
				Usamos almacenamiento técnico para que tu carrito y tus datos de coordinación funcionen. Si aceptas, también usamos {toolNames(tools)} (cookies de analítica) para saber cuántas personas visitan la tienda y cómo la usan; no recibimos ahí lo que escribes en los formularios. No usamos cookies publicitarias. Puedes cambiar tu elección cuando quieras en la política de cookies.
			</p>
		{:else}
			<p>
				Usamos solo almacenamiento técnico para que tu carrito y tus datos de coordinación funcionen. No usamos cookies publicitarias ni de rastreo.
			</p>
		{/if}
		<div class="botones">
			{#if consentMode}
				<button type="button" class="boton" onclick={() => choose('necessary')}>Solo lo necesario</button>
				<button type="button" class="boton" onclick={() => choose('accepted')}>Aceptar</button>
			{:else}
				<button type="button" class="boton" onclick={accept}>Entendido</button>
			{/if}
		</div>
		<a href="/cookies" class="enl">Política de cookies</a>
	</div>
{/if}

<style>
	/* Abajo a la derecha; en el celular, encima de la barra de compra de la ficha. */
	.cookies {
		position: fixed;
		z-index: 45;
		right: 18px;
		bottom: calc(18px + env(safe-area-inset-bottom));
		max-width: 420px;
		padding: 20px 22px 8px;
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow:
			0 0 0 1px var(--linea),
			0 20px 50px #3a0a1c2e;
		font-size: 15px;
		line-height: 1.5;
		animation: store-sube 0.3s var(--sale);
	}
	.botones {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 10px;
		margin: 14px 0 2px;
	}
	.boton {
		min-height: 46px;
		padding: 0 10px;
		font-size: 16px;
	}
	@media (max-width: 760px) {
		.cookies {
			right: 12px;
			bottom: calc(12px + var(--piso, 0px) + env(safe-area-inset-bottom));
			left: 12px;
			max-width: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cookies {
			animation-name: store-aparece;
		}
	}
</style>

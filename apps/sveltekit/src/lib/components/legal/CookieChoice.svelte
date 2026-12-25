<script lang="ts">
	import { onMount } from 'svelte';
	import { configuredAnalytics, startAnalytics, stopAnalytics, toolNames, type Analytics } from '#lib/metrics/analitica.ts';
	import { readAnalyticsConsent, saveAnalyticsConsent, type AnalyticsChoice } from '#lib/metrics/clarity.ts';

	/**
	 * Cambiar la elección sobre la analítica desde la página de cookies. Solo aparece si hay alguna
	 * herramienta configurada; sin ella no hay nada que elegir.
	 */
	let tools = $state.raw<Analytics | null>(null);
	let choice = $state<AnalyticsChoice | null>(null);
	let saved = $state(false);

	onMount(() => {
		tools = configuredAnalytics();
		try {
			choice = readAnalyticsConsent(localStorage)?.choice ?? null;
		} catch {
			choice = null;
		}
	});

	function pick(next: AnalyticsChoice): void {
		try {
			saveAnalyticsConsent(localStorage, next);
		} catch {
			// Sin almacenamiento vale solo para esta visita.
		}
		if (tools !== null) (next === 'accepted' ? startAnalytics : stopAnalytics)(tools);
		choice = next;
		saved = true;
	}
</script>

{#if tools !== null}
	<div class="elige" data-testid="cookie-choice">
		<h2>Tu elección sobre la analítica</h2>
		<p>
			{#if choice === 'accepted'}
				Aceptaste las cookies de analítica de {toolNames(tools)} en este dispositivo.
			{:else if choice === 'necessary'}
				Elegiste usar solo lo necesario: {toolNames(tools)} no se {tools.clarity && tools.google ? 'cargan' : 'carga'} en este dispositivo.
			{:else}
				Aún no elegiste. Mientras tanto no se carga ninguna analítica.
			{/if}
		</p>
		<!-- Las dos opciones con el mismo peso visual. -->
		<div>
			<button type="button" class="boton" onclick={() => pick('necessary')}>Solo lo necesario</button>
			<button type="button" class="boton" onclick={() => pick('accepted')}>Aceptar</button>
		</div>
		{#if saved}<p class="apunte" role="status">Guardamos tu elección.</p>{/if}
	</div>
{/if}

<style>
	.elige {
		margin-top: 34px;
		padding: 26px;
		background: var(--piel);
	}
	h2 {
		margin-bottom: 6px;
		font-size: 19px;
		font-weight: 500;
	}
	.elige div {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 10px;
		margin: 18px 0 8px;
	}
	.boton {
		padding: 0 16px;
	}
</style>

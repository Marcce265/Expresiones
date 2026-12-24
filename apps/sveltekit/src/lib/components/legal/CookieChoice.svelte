<script lang="ts">
	import { onMount } from 'svelte';
	import {
		loadClarity,
		readAnalyticsConsent,
		resolveClarityId,
		saveAnalyticsConsent,
		setClarityConsent,
		type AnalyticsChoice
	} from '#lib/metrics/clarity.ts';
	import { configuredClarityId } from '#lib/metrics/clarity-env.ts';

	/**
	 * Cambiar la elección sobre el mapa de calor desde la página de cookies. Solo aparece si hay un
	 * ID de Clarity configurado; sin él no hay nada que elegir.
	 */
	let clarityId = $state<string | null>(null);
	let choice = $state<AnalyticsChoice | null>(null);
	let saved = $state(false);

	onMount(() => {
		clarityId = resolveClarityId(configuredClarityId);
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
		if (next === 'accepted' && clarityId !== null) loadClarity(clarityId);
		// Al retirar el permiso Clarity deja de leer y borra sus cookies.
		else setClarityConsent(false);
		choice = next;
		saved = true;
	}
</script>

{#if clarityId !== null}
	<div class="elige" data-testid="cookie-choice">
		<h2>Tu elección sobre el mapa de calor</h2>
		<p>
			{#if choice === 'accepted'}
				Aceptaste las cookies de analítica de Microsoft Clarity en este dispositivo.
			{:else if choice === 'necessary'}
				Elegiste usar solo lo necesario: Clarity no se carga en este dispositivo.
			{:else}
				Aún no elegiste. Mientras tanto Clarity no se carga.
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

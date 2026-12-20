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
	<div class="mt-2 mb-5 rounded-[18px] bg-pink-soft p-[18px]" data-testid="cookie-choice">
		<p class="text-title-md">Tu elección sobre el mapa de calor</p>
		<p class="mt-[6px] text-body-md">
			{#if choice === 'accepted'}
				Aceptaste las cookies de analítica de Microsoft Clarity en este dispositivo.
			{:else if choice === 'necessary'}
				Elegiste usar solo lo necesario: Clarity no se carga en este dispositivo.
			{:else}
				Aún no elegiste. Mientras tanto Clarity no se carga.
			{/if}
		</p>
		<div class="mt-[14px] grid grid-cols-2 gap-2 max-[420px]:grid-cols-1">
			<button type="button" class="btn-filled min-h-11 px-3 py-2 text-[13.5px]" onclick={() => pick('necessary')}>Solo lo necesario</button>
			<button type="button" class="btn-filled min-h-11 px-3 py-2 text-[13.5px]" onclick={() => pick('accepted')}>Aceptar</button>
		</div>
		{#if saved}<p class="mt-2 text-body-sm" role="status">Guardamos tu elección.</p>{/if}
	</div>
{/if}

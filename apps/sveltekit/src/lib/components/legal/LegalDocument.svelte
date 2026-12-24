<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Trazo from '#lib/components/Trazo.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import {
		emptySettings,
		settingsText,
		StorefrontText
	} from '#lib/catalog/settings.ts';
	import { consentSummary, loadConsentHistory, type ConsentRecord } from '#lib/checkout/consent.ts';
	import ClaimsBook from './ClaimsBook.svelte';
	import CookieChoice from './CookieChoice.svelte';
	import {
		claimsIntro,
		cookiesBlocks,
		legalLabels,
		legalSubtitles,
		privacyIntro,
		LEGAL_UPDATED_AT,
		refundsBlocks,
		termsBlocks,
		type LegalBlock,
		type LegalSection
	} from '#lib/legal/docs.ts';
	import { trapTab } from '#lib/ui/capa.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	interface Props {
		section: LegalSection;
		/** Flecha de la cabecera: cierra el diálogo o vuelve atrás. */
		onBack: () => void;
		/** `onClearLocalData`: ausente en el diálogo (ahí no borra nada, como en Flutter). */
		onClear?: () => boolean;
		/** `onAdminLogin`: solo en la pantalla completa de privacidad. */
		showAdminLogin?: boolean;
		/** Dentro del diálogo: se cierra en vez de volver, y el título es más chico. */
		dialog?: boolean;
	}
	let { section, onBack, onClear, showAdminLogin = false, dialog = false }: Props = $props();

	const settings = $derived(catalogStore.catalog?.settings ?? emptySettings);
	const text = (key: string): string => settingsText(settings, key);
	const title = $derived(section === 'privacy' ? text(StorefrontText.privacyTitle) : legalLabels[section]);

	const blocks = $derived<readonly LegalBlock[]>(
		section === 'terms' ? termsBlocks : section === 'refunds' ? refundsBlocks : section === 'cookies' ? cookiesBlocks : []
	);

	let records = $state<ConsentRecord[]>([]);
	onMount(() => {
		try {
			records = loadConsentHistory(window.localStorage);
		} catch {
			records = [];
		}
	});

	let confirming = $state(false);
	let clearing = $state(false);
	let ask = $state<HTMLElement | null>(null);
	function askClear(): void {
		confirming = true;
		void tick().then(() => ask?.focus());
	}
	function confirmClear(): void {
		confirming = false;
		clearing = true;
		const complete = onClear?.();
		try {
			records = loadConsentHistory(window.localStorage);
		} catch {
			records = [];
		}
		clearing = false;
		if (complete) notices.show('Los datos locales fueron eliminados.');
		else notices.show('No se pudo borrar todo. Revisa los datos del sitio en tu navegador.', { tone: 'error' });
	}
</script>

{#snippet block(item: LegalBlock)}
	<section class="bloque">
		<h2>{item.title}</h2>
		<p>{item.body}</p>
	</section>
{/snippet}

<article class={['doc', dialog && 'enDialogo']} data-testid="legal-document">
	{#if dialog}
		<button type="button" class="equis" aria-label="Cerrar" title="Cerrar" onclick={onBack}><Trazo name="x" /></button>
	{:else}
		<button type="button" class="volver" onclick={onBack}><Trazo name="izq" />Volver</button>
	{/if}
	<h1 class="titulo">{title}</h1>
	<p class="bajada">{legalSubtitles[section]}</p>

	{#if section === 'privacy'}
		<h2 class="subtitulo">{text(StorefrontText.privacySubtitle)}</h2>
		<p class="apunte">Última actualización: {LEGAL_UPDATED_AT}</p>
		{#each privacyIntro as item (item.title)}{@render block(item)}{/each}
		{#if records.length > 0}
			<section class="bloque" data-testid="consent-records">
				<h2>Registro auditable de tus consentimientos en este dispositivo</h2>
				<ul class="apunte">
					{#each records.slice(0, 5) as record, index (index)}<li>{consentSummary(record)} · Contexto: {record.context}</li>{/each}
				</ul>
			</section>
		{/if}
		<div class="caja2">
			<h2>{text(StorefrontText.privacyControlTitle)}</h2>
			<p>{text(StorefrontText.privacyControlBody)}</p>
			{#if onClear}
				<button type="button" class="boton hueco" disabled={clearing} onclick={askClear}>{text(StorefrontText.privacyClearButton)}</button>
			{:else}
				<a href="/privacidad" class="boton hueco" onclick={onBack}>Gestionar mis datos locales</a>
			{/if}
		</div>
	{:else if section === 'claims'}
		{@render block(claimsIntro)}
		<ClaimsBook />
	{:else}
		{#each blocks as item (item.title)}{@render block(item)}{/each}
		{#if section === 'cookies'}<CookieChoice />{/if}
	{/if}
	{#if showAdminLogin}
		<p class="admin"><a class="enl" href="/admin" data-sveltekit-reload data-sveltekit-preload-data="off">Iniciar sesión administrativa</a></p>
	{/if}
</article>

{#if confirming}
	<div class="velo" role="presentation">
		<div
			bind:this={ask}
			class="aviso"
			role="alertdialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby="confirm-clear-title"
			onkeydown={(event) => {
				if (event.key === 'Escape') confirming = false;
				else if (event.key === 'Tab' && ask) trapTab(event, ask);
			}}
		>
			<h2 id="confirm-clear-title" class="subtitulo">Borrar datos de este dispositivo</h2>
			<p>
				Se borrarán de este navegador el carrito, los datos de coordinación, las constancias locales y la cotización guardada en esta pestaña. Los registros ya enviados se conservarán. Esta acción no puede deshacerse.
			</p>
			<div class="pares">
				<button type="button" class="boton" onclick={confirmClear}>Borrar</button>
				<button type="button" class="enl" onclick={() => (confirming = false)}>Cancelar</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.doc {
		position: relative;
		max-width: 780px;
		margin: 0 auto;
	}
	.enDialogo {
		padding: 30px clamp(20px, 5vw, 48px) 40px;
	}
	.enDialogo .titulo {
		padding-right: 44px;
		font-size: clamp(34px, 4vw, 46px);
	}
	.volver {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		margin-bottom: 14px;
	}
	.equis {
		position: absolute;
		top: 14px;
		right: 14px;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
	}
	.bajada {
		margin: 12px 0 34px;
		font-size: 19px;
		color: var(--suave);
	}
	.bloque {
		margin-top: 26px;
	}
	.bloque h2,
	.caja2 h2 {
		margin-bottom: 6px;
		font-size: 19px;
		font-weight: 800;
	}
	.bloque p {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	li + li {
		margin-top: 6px;
	}
	.caja2 {
		margin-top: 34px;
		padding: 26px;
		border-radius: var(--r);
		background: var(--piel);
	}
	.caja2 .boton {
		margin-top: 18px;
	}
	.admin {
		margin-top: 40px;
		text-align: center;
		font-size: 15px;
		color: var(--suave);
	}
	.velo {
		position: fixed;
		z-index: 70;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 20px;
		background: #3b162173;
	}
	.aviso {
		max-width: 440px;
		padding: 30px;
		border-radius: var(--r);
		background: var(--marfil);
		outline: 0;
		animation: store-sube 0.24s var(--sale);
	}
	.aviso p {
		margin: 12px 0 22px;
	}
	@media (prefers-reduced-motion: reduce) {
		.aviso {
			animation-name: store-aparece;
		}
	}
</style>

<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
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
	import { notices } from '#lib/ui/notice.svelte.ts';

	interface Props {
		section: LegalSection;
		/** Flecha de la cabecera: cierra el diálogo o vuelve atrás. */
		onBack: () => void;
		/** `onClearLocalData`: ausente en el diálogo (ahí no borra nada, como en Flutter). */
		onClear?: () => boolean;
		/** `onAdminLogin`: solo en la pantalla completa de privacidad. */
		showAdminLogin?: boolean;
	}
	let { section, onBack, onClear, showAdminLogin = false }: Props = $props();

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
	<div class="mb-5">
		<h2 class="text-title-md">{item.title}</h2>
		<p class="mt-[6px] text-body-md whitespace-pre-line">{item.body}</p>
	</div>
{/snippet}

<div class="mx-auto w-full max-w-[860px] px-4 pt-3 pb-7 min-[600px]:px-6 min-[600px]:pt-5 min-[600px]:pb-10 lg:px-9" data-testid="legal-document">
	<div class="flex items-center">
		<button
			type="button"
			class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
			aria-label="Volver"
			title="Volver"
			onclick={onBack}
		>
			<Icon name="arrow_back_rounded" size={24} />
		</button>
		<h1 class="ml-1 min-w-0 flex-1 text-headline-lg font-display">{title}</h1>
	</div>
	<p class="mt-2 text-body-md text-muted">{legalSubtitles[section]}</p>
	<div class="mt-6">
		{#if section === 'privacy'}
			<h2 class="text-title-lg">{text(StorefrontText.privacySubtitle)}</h2>
			<p class="mt-1 text-body-sm">Última actualización: {LEGAL_UPDATED_AT}</p>
			<div class="mt-5">
				{#each privacyIntro as item (item.title)}{@render block(item)}{/each}
			</div>
			{#if records.length > 0}
				<div class="mt-2 mb-4 rounded-2xl border border-border bg-surface p-4" data-testid="consent-records">
					<p class="text-title-md">Registro auditable de tus consentimientos en este dispositivo</p>
					<ul class="mt-2">
						{#each records.slice(0, 5) as record, index (index)}
							<li class="pb-[6px] text-body-sm">• {consentSummary(record)} · Contexto: {record.context}</li>
						{/each}
					</ul>
				</div>
			{/if}
			<div class="mt-2 rounded-[18px] bg-pink-soft p-[18px]">
				<p class="text-title-md">{text(StorefrontText.privacyControlTitle)}</p>
				<p class="mt-[6px] text-body-md">{text(StorefrontText.privacyControlBody)}</p>
				{#if onClear}
					<button
						type="button"
						class="mt-[14px] inline-flex min-h-12 items-center gap-2 rounded-full border-[1.2px] border-border px-[22px] py-3 text-[13.5px] font-semibold disabled:opacity-60"
						disabled={clearing}
						onclick={() => (confirming = true)}
					>
						<Icon name="delete_outline_rounded" size={20} />
						{text(StorefrontText.privacyClearButton)}
					</button>
				{:else}
					<a href="/privacidad" onclick={onBack} class="mt-[14px] inline-flex min-h-12 items-center gap-2 rounded-full border-[1.2px] border-border px-[22px] py-3 text-[13.5px] font-semibold">
						<Icon name="delete_outline_rounded" size={20} />
						Gestionar mis datos locales
					</a>
				{/if}
			</div>
		{:else if section === 'claims'}
			{@render block(claimsIntro)}
				<ClaimsBook />
		{:else}
			{#each blocks as item (item.title)}{@render block(item)}{/each}
			{#if section === 'cookies'}<CookieChoice />{/if}
		{/if}
	</div>
	<div class="mt-7"></div>
	{#if showAdminLogin}
		<div class="flex justify-center">
			<a href="/admin" data-sveltekit-reload data-sveltekit-preload-data="off" class="px-4 py-2 text-[11px] font-medium text-muted">Iniciar sesión administrativa</a>
		</div>
	{/if}
	<div class="h-3"></div>
</div>

{#if confirming}
	<div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4" role="presentation">
		<div class="w-full max-w-[400px] rounded-[28px] bg-surface p-6" role="alertdialog" aria-modal="true" aria-labelledby="confirm-clear-title">
			<h2 id="confirm-clear-title" class="text-headline-sm font-display">Borrar datos de este dispositivo</h2>
			<p class="mt-4 text-body-md">
				Se borrarán de este navegador el carrito, los datos de coordinación, las constancias locales y la cotización guardada en esta pestaña. Los registros ya enviados se conservarán. Esta acción no puede deshacerse.
			</p>
			<div class="mt-6 flex justify-end gap-2">
				<button type="button" class="min-h-11 rounded-full px-4 text-[13.5px] font-semibold text-rose-deep" onclick={() => (confirming = false)}>Cancelar</button>
				<button type="button" class="btn-filled min-h-11 px-5 py-2 text-[13.5px]" onclick={confirmClear}>Borrar</button>
			</div>
		</div>
	</div>
{/if}

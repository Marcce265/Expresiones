<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import {
		emptySettings,
		normalizedWhatsappNumber,
		privacySectionBody,
		privacySectionTitle,
		settingsText,
		StorefrontText
	} from '#lib/catalog/settings.ts';
	import { consentSummary, loadConsentHistory, type ConsentRecord } from '#lib/checkout/consent.ts';
	import { sanitizeText } from '#lib/domain/validation.ts';
	import {
		claimError,
		claimMessage,
		claimsIntro,
		cookiesBlocks,
		legalLabels,
		legalSubtitles,
		privacyFixedBodies,
		privacyIntro,
		privacySectionIndexes,
		refundsBlocks,
		termsBlocks,
		type ClaimInput,
		type LegalBlock,
		type LegalSection
	} from '#lib/legal/docs.ts';
	import { openExternal } from '#lib/ui/external.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	interface Props {
		section: LegalSection;
		/** Flecha de la cabecera: cierra el diálogo o vuelve atrás. */
		onBack: () => void;
		/** `onClearLocalData`: ausente en el diálogo (ahí no borra nada, como en Flutter). */
		onClear?: () => void;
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
	const privacySections = $derived(
		privacySectionIndexes.map((index) => ({
			title: text(privacySectionTitle(index)),
			body: privacyFixedBodies[index] ?? text(privacySectionBody(index))
		}))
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
		onClear?.();
		clearing = false;
		notices.show('Los datos locales fueron eliminados.', { style: 'snack' });
	}

	// Libro de Reclamaciones
	let claimType = $state<'Reclamo' | 'Queja'>('Reclamo');
	let claimName = $state('');
	let claimDni = $state('');
	let claimPhone = $state('');
	let claimDetail = $state('');
	let claimRequest = $state('');
	function submitClaim(): void {
		const claim: ClaimInput = {
			type: claimType,
			name: sanitizeText(claimName, { maxLength: 120 }),
			dni: sanitizeText(claimDni, { maxLength: 15 }),
			phone: sanitizeText(claimPhone, { maxLength: 20 }),
			detail: sanitizeText(claimDetail, { maxLength: 500, allowNewlines: true }),
			request: sanitizeText(claimRequest, { maxLength: 400, allowNewlines: true })
		};
		const error = claimError(claim);
		if (error) {
			notices.show(error, { style: 'snack' });
			return;
		}
		const { code, text: message } = claimMessage(claim, new Date());
		const number = normalizedWhatsappNumber(settings);
		if (!openExternal(`https://wa.me/${number}?text=${encodeURIComponent(message)}`)) {
			notices.show('No pudimos abrir WhatsApp. Inténtalo nuevamente.', { tone: 'error', style: 'snack' });
			return;
		}
		notices.show(`Hoja de reclamación ${code} generada. Conserva tu constancia enviada.`, { style: 'snack' });
	}

	const inputClass =
		'h-[54px] w-full rounded-input border border-border bg-surface pr-4 pl-[14px] text-body-md placeholder:text-muted';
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
			<p class="mt-1 text-body-sm">{text(StorefrontText.privacyUpdatedAt)}</p>
			<div class="mt-5">
				{#each privacyIntro as item (item.title)}{@render block(item)}{/each}
				{#each privacySections as item (item.title)}{@render block(item)}{/each}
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
				<button
					type="button"
					class="mt-[14px] inline-flex min-h-12 items-center gap-2 rounded-full border-[1.2px] border-border px-[22px] py-3 text-[13.5px] font-semibold disabled:opacity-60"
					disabled={clearing}
					onclick={() => (confirming = true)}
				>
					<Icon name="delete_outline_rounded" size={20} />
					{text(StorefrontText.privacyClearButton)}
				</button>
			</div>
		{:else if section === 'claims'}
			{@render block(claimsIntro)}
			<form
				class="rounded-card border border-border bg-surface p-5"
				onsubmit={(event) => {
					event.preventDefault();
					submitClaim();
				}}
			>
				<h2 class="text-title-lg">Registrar Hoja de Reclamación</h2>
				<div class="mt-[14px] grid grid-cols-2 overflow-hidden rounded-full border border-border" role="group" aria-label="Tipo">
					{#each ['Reclamo', 'Queja'] as const as option (option)}
						<button
							type="button"
							class={['min-h-10 text-label-lg', claimType === option ? 'bg-pink-soft text-rose-deep' : '']}
							aria-pressed={claimType === option}
							onclick={() => (claimType = option)}>{option}</button
						>
					{/each}
				</div>
				<label class="mt-[14px] block text-body-sm text-muted">Nombres y Apellidos *
					<input class={[inputClass, 'mt-1 block']} bind:value={claimName} />
				</label>
				<label class="mt-3 block text-body-sm text-muted">DNI / CE *
					<input class={[inputClass, 'mt-1 block']} inputmode="numeric" bind:value={claimDni} />
				</label>
				<label class="mt-3 block text-body-sm text-muted">Teléfono / WhatsApp para respuesta *
					<input class={[inputClass, 'mt-1 block']} inputmode="tel" bind:value={claimPhone} />
				</label>
				<label class="mt-3 block text-body-sm text-muted">Detalle del Reclamo o Queja *
					<textarea class={[inputClass, 'mt-1 block h-auto min-h-[88px] py-3']} rows="3" bind:value={claimDetail}></textarea>
				</label>
				<label class="mt-3 block text-body-sm text-muted">Pedido concreto del consumidor (opcional)
					<textarea class={[inputClass, 'mt-1 block h-auto min-h-[64px] py-3']} rows="2" bind:value={claimRequest}></textarea>
				</label>
				<button type="submit" class="btn-filled mt-4 w-full">Generar y enviar Hoja de Reclamación</button>
			</form>
		{:else}
			{#each blocks as item (item.title)}{@render block(item)}{/each}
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
				Se eliminarán el carrito, los datos de coordinación y los eventos anónimos que todavía no se hayan enviado. Esta acción no puede deshacerse.
			</p>
			<div class="mt-6 flex justify-end gap-2">
				<button type="button" class="min-h-11 rounded-full px-4 text-[13.5px] font-semibold text-rose-deep" onclick={() => (confirming = false)}>Cancelar</button>
				<button type="button" class="btn-filled min-h-11 px-5 py-2 text-[13.5px]" onclick={confirmClear}>Borrar</button>
			</div>
		</div>
	</div>
{/if}

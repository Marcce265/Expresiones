<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, normalizedWhatsappNumber } from '#lib/catalog/settings.ts';
	import { supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
	import { business, businessField } from '#lib/legal/business.ts';
	import {
		CLAIM_RESPONSE_DAYS,
		claimDocTypes,
		claimGoodLabel,
		claimKindLabel,
		claimMessage,
		claimPayload,
		emptyClaimForm,
		limaDateTime,
		limaToday,
		submitClaim,
		validateClaim,
		type ClaimField,
		type ClaimPayload,
		type ClaimReceipt
	} from '#lib/legal/claims.ts';
	import { openExternal } from '#lib/ui/external.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	/** Libro de Reclamaciones Virtual: Hoja de Reclamación (Anexo I del D.S. N° 011-2011-PCM) y constancia. */
	const settings = $derived(catalogStore.catalog?.settings ?? emptySettings);

	let form = $state(emptyClaimForm());
	let touched = $state<Partial<Record<ClaimField, boolean>>>({});
	let submitted = $state(false);
	let sending = $state(false);
	let serverError = $state('');
	let receipt = $state<ClaimReceipt | null>(null);
	let sentPayload = $state<ClaimPayload | null>(null);
	let today = $state('');
	let receiptHeading = $state<HTMLElement | null>(null);

	onMount(() => {
		today = limaToday();
	});

	const errors = $derived(validateClaim(form));
	function shown(field: ClaimField): string | undefined {
		return submitted || touched[field] ? errors[field] : undefined;
	}
	function touch(field: ClaimField): void {
		touched[field] = true;
	}

	async function submit(): Promise<void> {
		if (sending) return;
		submitted = true;
		serverError = '';
		const found = validateClaim(form);
		const first = Object.keys(found)[0];
		if (first) {
			await tick();
			document.getElementById(`claim-${first}`)?.focus();
			return;
		}
		sending = true;
		const payload = claimPayload(form);
		const result = await submitClaim(payload, { url: supabaseUrl, publishableKey: supabasePublishableKey });
		sending = false;
		if (!result.ok) {
			serverError = result.message;
			return;
		}
		sentPayload = payload.p;
		receipt = result.receipt;
		await tick();
		receiptHeading?.focus();
		receiptHeading?.scrollIntoView({ block: 'start' });
	}

	function newSheet(): void {
		form = emptyClaimForm();
		touched = {};
		submitted = false;
		serverError = '';
		receipt = null;
		sentPayload = null;
		today = limaToday();
	}

	function sendWhatsapp(): void {
		if (!receipt || !sentPayload) return;
		const text = claimMessage(sentPayload, receipt);
		if (!openExternal(`https://wa.me/${normalizedWhatsappNumber(settings)}?text=${encodeURIComponent(text)}`)) {
			notices.show('No pudimos abrir WhatsApp. Inténtalo nuevamente.', { tone: 'error', style: 'snack' });
		}
	}

	const inputClass =
		'surface-sunken block w-full rounded-input border-0 pr-4 pl-[14px] text-body-md placeholder:text-muted aria-[invalid=true]:outline aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-rose-deep';
	const lineClass = 'h-[54px]';
	const areaClass = 'h-auto py-3';
	const pillBase = 'min-h-11 text-label-lg transition-colors';
	// Sin RUC (persona natural aún sin inscribir) la fila del RUC no se muestra.
	const provider: [string, string][] = [
		['Nombre comercial', business.tradeName],
		[business.ruc.trim() === '' ? 'Titular' : 'Razón social', business.legalName],
		...(business.ruc.trim() === '' ? [] : [['RUC', business.ruc] as [string, string]]),
		['Domicilio', business.address]
	];
</script>

{#snippet problem(field: ClaimField)}
	{@const message = shown(field)}
	{#if message}
		<span id="claim-{field}-error" class="mt-1 block text-body-sm text-rose-deep" role="alert">{message}</span>
	{/if}
{/snippet}

{#snippet row(label: string, value: string)}
	<div class="flex flex-col gap-[2px] py-[7px] min-[560px]:flex-row min-[560px]:gap-3">
		<dt class="shrink-0 text-body-sm text-muted min-[560px]:w-[190px]">{label}</dt>
		<dd class="min-w-0 text-body-md break-words whitespace-pre-line">{value}</dd>
	</div>
{/snippet}

{#if receipt && sentPayload}
	<section class="claim-receipt surface-relief rounded-card p-5" aria-labelledby="claim-receipt-title" data-testid="claim-receipt">
		<div class="flex items-center gap-2 text-rose-deep">
			<Icon name="check_circle_rounded" size={24} />
			<p class="text-label-lg">Hoja registrada</p>
		</div>
		<h2 id="claim-receipt-title" bind:this={receiptHeading} tabindex="-1" class="mt-1 text-title-lg outline-none">
			Constancia de Hoja de Reclamación
		</h2>
		<p class="mt-1 text-body-md">Guarda esta constancia. También te responderemos al correo indicado.</p>

		<dl class="mt-4 divide-y divide-border rounded-2xl bg-pink-soft/60 px-4">
			{@render row('N° de hoja', receipt.code)}
			{@render row('Fecha y hora oficial', `${limaDateTime(receipt.createdAt)} (hora de Lima)`)}
			{@render row('Plazo de respuesta', `Máximo ${CLAIM_RESPONSE_DAYS} días hábiles`)}
		</dl>

		<h3 class="mt-5 text-title-md">Proveedor</h3>
		<dl class="divide-y divide-border">
			{#each provider as [label, value] (label)}{@render row(label, businessField(value))}{/each}
		</dl>

		<h3 class="mt-5 text-title-md">1. Consumidor</h3>
		<dl class="divide-y divide-border">
			{@render row('Nombre completo', sentPayload.consumer_name)}
			{@render row(sentPayload.doc_type, sentPayload.doc_number)}
			{@render row('Domicilio', sentPayload.address)}
			{@render row('Teléfono', sentPayload.phone)}
			{@render row('Correo electrónico', sentPayload.email)}
			{#if sentPayload.is_minor}{@render row('Padre, madre o apoderado', sentPayload.guardian_name ?? '')}{/if}
		</dl>

		<h3 class="mt-5 text-title-md">2. Bien contratado</h3>
		<dl class="divide-y divide-border">
			{@render row(claimGoodLabel[sentPayload.good_type], sentPayload.good_description)}
			{#if sentPayload.amount !== null}{@render row('Monto reclamado', `S/ ${sentPayload.amount}`)}{/if}
		</dl>

		<h3 class="mt-5 text-title-md">3. Detalle: {claimKindLabel[sentPayload.kind]}</h3>
		<dl class="divide-y divide-border">
			{@render row('Detalle', sentPayload.detail)}
			{@render row('Pedido del consumidor', sentPayload.request)}
		</dl>
		<p class="mt-4 text-body-sm text-muted">
			La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.
		</p>

		<div class="no-print mt-5 flex flex-wrap gap-3">
			<button type="button" class="btn-filled" onclick={() => window.print()}>
				Imprimir o guardar en PDF
			</button>
			<button
				type="button"
				class="surface-relief inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full px-6 text-[13.5px] font-bold text-rose-deep"
				onclick={sendWhatsapp}
			>
				Enviar copia por WhatsApp
			</button>
			<button
				type="button"
				class="inline-flex min-h-[50px] items-center justify-center rounded-full px-5 text-[13.5px] font-semibold text-rose-deep"
				onclick={newSheet}
			>
				Nueva hoja
			</button>
		</div>
	</section>
{:else}
	<form class="claim-form surface-relief rounded-card p-5" novalidate onsubmit={(event) => { event.preventDefault(); void submit(); }}>
		<h2 class="text-title-lg">Hoja de Reclamación</h2>

		<dl class="mt-3 divide-y divide-border rounded-2xl bg-pink-soft/60 px-4" data-testid="claim-header">
			{#each provider as [label, value] (label)}{@render row(label, businessField(value))}{/each}
			{@render row('Fecha', today)}
		</dl>

		<fieldset class="mt-6">
			<legend class="text-title-md">1. Identificación del consumidor</legend>
			<label class="mt-3 block text-body-sm text-muted" for="claim-consumerName">Nombres y apellidos *</label>
			<input
				id="claim-consumerName"
				class={[inputClass, lineClass, 'mt-1']}
				autocomplete="name"
				maxlength="120"
				bind:value={form.consumerName}
				onblur={() => touch('consumerName')}
				aria-invalid={shown('consumerName') ? 'true' : undefined}
				aria-describedby="claim-consumerName-error"
			/>
			{@render problem('consumerName')}

			<div class="mt-3 grid gap-3 min-[560px]:grid-cols-[170px_1fr]">
				<div>
					<label class="block text-body-sm text-muted" for="claim-docType">Tipo de documento *</label>
					<select id="claim-docType" class={[inputClass, lineClass, 'mt-1']} bind:value={form.docType} onchange={() => touch('docNumber')}>
						{#each claimDocTypes as option (option)}<option value={option}>{option}</option>{/each}
					</select>
				</div>
				<div>
					<label class="block text-body-sm text-muted" for="claim-docNumber">Número de documento *</label>
					<input
						id="claim-docNumber"
						class={[inputClass, lineClass, 'mt-1']}
						inputmode={form.docType === 'DNI' ? 'numeric' : 'text'}
						maxlength="15"
						bind:value={form.docNumber}
						onblur={() => touch('docNumber')}
						aria-invalid={shown('docNumber') ? 'true' : undefined}
						aria-describedby="claim-docNumber-error"
					/>
					{@render problem('docNumber')}
				</div>
			</div>

			<label class="mt-3 block text-body-sm text-muted" for="claim-address">Domicilio *</label>
			<input
				id="claim-address"
				class={[inputClass, lineClass, 'mt-1']}
				autocomplete="street-address"
				maxlength="200"
				bind:value={form.address}
				onblur={() => touch('address')}
				aria-invalid={shown('address') ? 'true' : undefined}
				aria-describedby="claim-address-error"
			/>
			{@render problem('address')}

			<div class="mt-3 grid gap-3 min-[560px]:grid-cols-2">
				<div>
					<label class="block text-body-sm text-muted" for="claim-phone">Teléfono *</label>
					<input
						id="claim-phone"
						class={[inputClass, lineClass, 'mt-1']}
						inputmode="tel"
						autocomplete="tel"
						maxlength="24"
						bind:value={form.phone}
						onblur={() => touch('phone')}
						aria-invalid={shown('phone') ? 'true' : undefined}
						aria-describedby="claim-phone-error"
					/>
					{@render problem('phone')}
				</div>
				<div>
					<label class="block text-body-sm text-muted" for="claim-email">Correo electrónico *</label>
					<input
						id="claim-email"
						class={[inputClass, lineClass, 'mt-1']}
						type="email"
						autocomplete="email"
						maxlength="120"
						bind:value={form.email}
						onblur={() => touch('email')}
						aria-invalid={shown('email') ? 'true' : undefined}
						aria-describedby="claim-email-error"
					/>
					{@render problem('email')}
				</div>
			</div>

			<label class="mt-4 flex min-h-11 items-center gap-3 text-body-md">
				<input type="checkbox" class="h-5 w-5 accent-rose" bind:checked={form.isMinor} />
				Soy menor de edad
			</label>
			{#if form.isMinor}
				<label class="mt-2 block text-body-sm text-muted" for="claim-guardianName">Nombre del padre, madre o apoderado *</label>
				<input
					id="claim-guardianName"
					class={[inputClass, lineClass, 'mt-1']}
					maxlength="120"
					bind:value={form.guardianName}
					onblur={() => touch('guardianName')}
					aria-invalid={shown('guardianName') ? 'true' : undefined}
					aria-describedby="claim-guardianName-error"
				/>
				{@render problem('guardianName')}
			{/if}
		</fieldset>

		<fieldset class="mt-6">
			<legend class="text-title-md">2. Identificación del bien contratado</legend>
			<div class="surface-sunken mt-3 grid grid-cols-2 gap-1 rounded-full p-1" role="group" aria-label="Producto o servicio">
				{#each ['producto', 'servicio'] as const as option (option)}
					<button
						type="button"
						class={[pillBase, 'rounded-full', form.goodType === option ? 'surface-relief text-rose-deep' : 'text-muted']}
						aria-pressed={form.goodType === option}
						onclick={() => (form.goodType = option)}>{claimGoodLabel[option]}</button
					>
				{/each}
			</div>
			<label class="mt-3 block text-body-sm text-muted" for="claim-amount">Monto reclamado en S/ (opcional)</label>
			<input
				id="claim-amount"
				class={[inputClass, lineClass, 'mt-1']}
				inputmode="decimal"
				placeholder="0.00"
				maxlength="9"
				bind:value={form.amount}
				onblur={() => touch('amount')}
				aria-invalid={shown('amount') ? 'true' : undefined}
				aria-describedby="claim-amount-error"
			/>
			{@render problem('amount')}
			<label class="mt-3 block text-body-sm text-muted" for="claim-goodDescription">Descripción del {form.goodType} *</label>
			<textarea
				id="claim-goodDescription"
				class={[inputClass, areaClass, 'mt-1 min-h-[72px]']}
				rows="2"
				maxlength="300"
				bind:value={form.goodDescription}
				onblur={() => touch('goodDescription')}
				aria-invalid={shown('goodDescription') ? 'true' : undefined}
				aria-describedby="claim-goodDescription-error"
			></textarea>
			{@render problem('goodDescription')}
		</fieldset>

		<fieldset class="mt-6">
			<legend class="text-title-md">3. Detalle del reclamo o queja</legend>
			<div class="surface-sunken mt-3 grid grid-cols-2 gap-1 rounded-full p-1" role="group" aria-label="Reclamo o queja">
				{#each ['reclamo', 'queja'] as const as option (option)}
					<button
						type="button"
						class={[pillBase, 'rounded-full', form.kind === option ? 'surface-relief text-rose-deep' : 'text-muted']}
						aria-pressed={form.kind === option}
						onclick={() => (form.kind = option)}>{claimKindLabel[option]}</button
					>
				{/each}
			</div>
			<p class="mt-2 text-body-sm text-muted">
				{#if form.kind === 'reclamo'}
					Reclamo: disconformidad con el producto o servicio.
				{:else}
					Queja: disconformidad no relacionada con el producto, o malestar con la atención.
				{/if}
			</p>
			<label class="mt-3 block text-body-sm text-muted" for="claim-detail">Detalle del {form.kind} *</label>
			<textarea
				id="claim-detail"
				class={[inputClass, areaClass, 'mt-1 min-h-[104px]']}
				rows="4"
				maxlength="2000"
				bind:value={form.detail}
				onblur={() => touch('detail')}
				aria-invalid={shown('detail') ? 'true' : undefined}
				aria-describedby="claim-detail-error"
			></textarea>
			{@render problem('detail')}
			<label class="mt-3 block text-body-sm text-muted" for="claim-request">Pedido del consumidor *</label>
			<textarea
				id="claim-request"
				class={[inputClass, areaClass, 'mt-1 min-h-[72px]']}
				rows="3"
				maxlength="1000"
				bind:value={form.request}
				onblur={() => touch('request')}
				aria-invalid={shown('request') ? 'true' : undefined}
				aria-describedby="claim-request-error"
			></textarea>
			{@render problem('request')}
		</fieldset>

		<label class="mt-5 flex min-h-11 items-start gap-3 text-body-md">
			<input
				id="claim-declared"
				type="checkbox"
				class="mt-[2px] h-5 w-5 shrink-0 accent-rose"
				bind:checked={form.declared}
				onchange={() => touch('declared')}
				aria-invalid={shown('declared') ? 'true' : undefined}
				aria-describedby="claim-declared-error"
			/>
			Declaro que los datos consignados son verdaderos.
		</label>
		{@render problem('declared')}

		<p class="mt-4 rounded-2xl bg-pink-soft/60 p-4 text-body-sm">
			La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.
			Te responderemos en un plazo máximo de {CLAIM_RESPONSE_DAYS} días hábiles.
		</p>

		{#if serverError}
			<p class="mt-4 text-body-md text-rose-deep" role="alert" data-testid="claim-error">{serverError}</p>
		{/if}

		<button type="submit" class="btn-filled mt-4 w-full disabled:opacity-60" disabled={sending} aria-busy={sending}>
			{sending ? 'Enviando…' : 'Registrar Hoja de Reclamación'}
		</button>
	</form>
{/if}

<style>
	.claim-form :global(select) {
		appearance: auto;
	}
	@media print {
		:global(body *) {
			visibility: hidden;
		}
		:global(.claim-receipt),
		:global(.claim-receipt *) {
			visibility: visible;
		}
		:global(.claim-receipt) {
			position: absolute;
			left: 0;
			top: 0;
			width: 100%;
			box-shadow: none;
			background: #fff;
		}
		:global(.no-print) {
			display: none !important;
		}
	}
</style>

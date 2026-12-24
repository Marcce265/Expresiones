<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Trazo from '#lib/components/Trazo.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, normalizedWhatsappNumber } from '#lib/catalog/settings.ts';
	import { supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
	import { providerRows } from '#lib/legal/business.ts';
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
	import { scrollToFirstError } from '#lib/ui/scroll.ts';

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
			const field = document.getElementById(`claim-${first}`);
			field?.setAttribute('data-invalid', '');
			scrollToFirstError();
			field?.removeAttribute('data-invalid');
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
			notices.show('No pudimos abrir WhatsApp. Inténtalo nuevamente.', { tone: 'error' });
		}
	}

	const provider = providerRows();
</script>

{#snippet problem(field: ClaimField)}
	{@const message = shown(field)}
	{#if message}
		<span id="claim-{field}-error" class="mal" role="alert">{message}</span>
	{/if}
{/snippet}

{#snippet row(label: string, value: string)}
	<div class="fila">
		<dt>{label}</dt>
		<dd>{value}</dd>
	</div>
{/snippet}

{#if receipt && sentPayload}
	<section class="claim-receipt" aria-labelledby="claim-receipt-title" data-testid="claim-receipt" data-clarity-mask="true">
		<p class="lista"><Trazo name="ok" />Hoja registrada</p>
		<h2 id="claim-receipt-title" bind:this={receiptHeading} tabindex="-1" class="subtitulo">
			Constancia de Hoja de Reclamación
		</h2>
		<p>Guarda esta constancia. También te responderemos al correo indicado.</p>

		<dl class="ficha">
			{@render row('N° de hoja', receipt.code)}
			{@render row('Fecha y hora oficial', `${limaDateTime(receipt.createdAt)} (hora de Lima)`)}
			{@render row('Plazo de respuesta', `Máximo ${CLAIM_RESPONSE_DAYS} días hábiles`)}
		</dl>

		<h3>Proveedor</h3>
		<dl>
			{#each provider as [label, value] (label)}{@render row(label, value)}{/each}
		</dl>

		<h3>1. Consumidor</h3>
		<dl>
			{@render row('Nombre completo', sentPayload.consumer_name)}
			{@render row(sentPayload.doc_type, sentPayload.doc_number)}
			{@render row('Domicilio', sentPayload.address)}
			{@render row('Teléfono', sentPayload.phone)}
			{@render row('Correo electrónico', sentPayload.email)}
			{#if sentPayload.is_minor}{@render row('Padre, madre o apoderado', sentPayload.guardian_name ?? '')}{/if}
		</dl>

		<h3>2. Bien contratado</h3>
		<dl>
			{@render row(claimGoodLabel[sentPayload.good_type], sentPayload.good_description)}
			{#if sentPayload.amount !== null}{@render row('Monto reclamado', `S/ ${sentPayload.amount}`)}{/if}
		</dl>

		<h3>3. Detalle: {claimKindLabel[sentPayload.kind]}</h3>
		<dl>
			{@render row('Detalle', sentPayload.detail)}
			{@render row('Pedido del consumidor', sentPayload.request)}
		</dl>
		<p class="apunte ley">
			La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.
		</p>

		<div class="no-print pares">
			<button type="button" class="boton" onclick={() => window.print()}>Imprimir o guardar en PDF</button>
			<button type="button" class="boton hueco" onclick={sendWhatsapp}>Enviar copia por WhatsApp</button>
			<button type="button" class="enl" onclick={newSheet}>Nueva hoja</button>
		</div>
	</section>
{:else}
	<form class="claim-form" data-clarity-mask="true" novalidate onsubmit={(event) => { event.preventDefault(); void submit(); }}>
		<h2 class="subtitulo">Hoja de Reclamación</h2>

		<dl class="ficha" data-testid="claim-header">
			{#each provider as [label, value] (label)}{@render row(label, value)}{/each}
			{@render row('Fecha', today)}
		</dl>

		<fieldset>
			<legend>1. Identificación del consumidor</legend>
			<label class="etiqueta" for="claim-consumerName">Nombres y apellidos *</label>
			<input
				id="claim-consumerName"
				class="caja"
				autocomplete="name"
				maxlength="120"
				bind:value={form.consumerName}
				onblur={() => touch('consumerName')}
				aria-invalid={shown('consumerName') ? 'true' : undefined}
				aria-describedby="claim-consumerName-error"
			/>
			{@render problem('consumerName')}

			<div class="dos">
				<div>
					<label class="etiqueta" for="claim-docType">Tipo de documento *</label>
					<select id="claim-docType" class="caja" bind:value={form.docType} onchange={() => touch('docNumber')}>
						{#each claimDocTypes as option (option)}<option value={option}>{option}</option>{/each}
					</select>
				</div>
				<div>
					<label class="etiqueta" for="claim-docNumber">Número de documento *</label>
					<input
						id="claim-docNumber"
						class="caja"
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

			<label class="etiqueta" for="claim-address">Domicilio *</label>
			<input
				id="claim-address"
				class="caja"
				autocomplete="street-address"
				maxlength="200"
				bind:value={form.address}
				onblur={() => touch('address')}
				aria-invalid={shown('address') ? 'true' : undefined}
				aria-describedby="claim-address-error"
			/>
			{@render problem('address')}

			<div class="dos">
				<div>
					<label class="etiqueta" for="claim-phone">Teléfono *</label>
					<input
						id="claim-phone"
						class="caja"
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
					<label class="etiqueta" for="claim-email">Correo electrónico *</label>
					<input
						id="claim-email"
						class="caja"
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

			<label class="marca">
				<input type="checkbox" bind:checked={form.isMinor} />
				Soy menor de edad
			</label>
			{#if form.isMinor}
				<label class="etiqueta" for="claim-guardianName">Nombre del padre, madre o apoderado *</label>
				<input
					id="claim-guardianName"
					class="caja"
					maxlength="120"
					bind:value={form.guardianName}
					onblur={() => touch('guardianName')}
					aria-invalid={shown('guardianName') ? 'true' : undefined}
					aria-describedby="claim-guardianName-error"
				/>
				{@render problem('guardianName')}
			{/if}
		</fieldset>

		<fieldset>
			<legend>2. Identificación del bien contratado</legend>
			<div class="dos juntos" role="group" aria-label="Producto o servicio">
				{#each ['producto', 'servicio'] as const as option (option)}
					<button
						type="button"
						class={['elegible', form.goodType === option && 'si']}
						aria-pressed={form.goodType === option}
						onclick={() => (form.goodType = option)}>{claimGoodLabel[option]}</button
					>
				{/each}
			</div>
			<label class="etiqueta" for="claim-amount">Monto reclamado en S/ (opcional)</label>
			<input
				id="claim-amount"
				class="caja"
				inputmode="decimal"
				placeholder="0.00"
				maxlength="9"
				bind:value={form.amount}
				onblur={() => touch('amount')}
				aria-invalid={shown('amount') ? 'true' : undefined}
				aria-describedby="claim-amount-error"
			/>
			{@render problem('amount')}
			<label class="etiqueta" for="claim-goodDescription">Descripción del {form.goodType} *</label>
			<textarea
				id="claim-goodDescription"
				class="caja"
				rows="2"
				maxlength="300"
				bind:value={form.goodDescription}
				onblur={() => touch('goodDescription')}
				aria-invalid={shown('goodDescription') ? 'true' : undefined}
				aria-describedby="claim-goodDescription-error"
			></textarea>
			{@render problem('goodDescription')}
		</fieldset>

		<fieldset>
			<legend>3. Detalle del reclamo o queja</legend>
			<div class="dos juntos" role="group" aria-label="Reclamo o queja">
				{#each ['reclamo', 'queja'] as const as option (option)}
					<button
						type="button"
						class={['elegible', form.kind === option && 'si']}
						aria-pressed={form.kind === option}
						onclick={() => (form.kind = option)}>{claimKindLabel[option]}</button
					>
				{/each}
			</div>
			<p class="apunte">
				{#if form.kind === 'reclamo'}
					Reclamo: disconformidad con el producto o servicio.
				{:else}
					Queja: disconformidad no relacionada con el producto, o malestar con la atención.
				{/if}
			</p>
			<label class="etiqueta" for="claim-detail">Detalle del {form.kind} *</label>
			<textarea
				id="claim-detail"
				class="caja"
				rows="4"
				maxlength="2000"
				bind:value={form.detail}
				onblur={() => touch('detail')}
				aria-invalid={shown('detail') ? 'true' : undefined}
				aria-describedby="claim-detail-error"
			></textarea>
			{@render problem('detail')}
			<label class="etiqueta" for="claim-request">Pedido del consumidor *</label>
			<textarea
				id="claim-request"
				class="caja"
				rows="3"
				maxlength="1000"
				bind:value={form.request}
				onblur={() => touch('request')}
				aria-invalid={shown('request') ? 'true' : undefined}
				aria-describedby="claim-request-error"
			></textarea>
			{@render problem('request')}
		</fieldset>

		<label class="marca">
			<input
				id="claim-declared"
				type="checkbox"
				bind:checked={form.declared}
				onchange={() => touch('declared')}
				aria-invalid={shown('declared') ? 'true' : undefined}
				aria-describedby="claim-declared-error"
			/>
			Declaro que los datos consignados son verdaderos.
		</label>
		{@render problem('declared')}

		<p class="apunte ley">
			La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.
			Te responderemos en un plazo máximo de {CLAIM_RESPONSE_DAYS} días hábiles.
		</p>

		{#if serverError}
			<p class="mal" role="alert" data-testid="claim-error">{serverError}</p>
		{/if}

		<button type="submit" class="boton enviar" disabled={sending} aria-busy={sending}>
			{sending ? 'Enviando…' : 'Registrar Hoja de Reclamación'}
		</button>
	</form>
{/if}

<style>
	.claim-form,
	.claim-receipt {
		margin-top: 34px;
		padding: clamp(20px, 4vw, 40px);
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	.subtitulo:focus {
		outline: 0;
	}
	.lista {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--vino);
	}
	dl {
		margin-top: 12px;
	}
	.ficha {
		padding: 6px 18px;
		border-radius: 20px;
		background: var(--piel);
	}
	.fila {
		display: grid;
		grid-template-columns: 190px minmax(0, 1fr);
		gap: 2px 14px;
		padding: 8px 0;
	}
	.fila + .fila {
		border-top: 1px solid var(--linea);
	}
	dt {
		color: var(--suave);
	}
	dd {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	h3 {
		margin-top: 28px;
		font-size: 19px;
		font-weight: 800;
	}
	fieldset {
		min-width: 0;
		margin-top: 36px;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		font-size: 19px;
		font-weight: 800;
	}
	.etiqueta {
		display: block;
		margin: 18px 0 6px;
	}
	.dos {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0 14px;
	}
	.juntos {
		gap: 10px;
		margin-top: 14px;
	}
	.juntos button {
		min-height: 50px;
	}
	.juntos + .apunte {
		margin-top: 8px;
	}
	.mal {
		display: block;
	}
	.marca {
		display: grid;
		grid-template-columns: 22px 1fr;
		align-items: center;
		gap: 12px;
		min-height: 44px;
		margin-top: 20px;
		cursor: pointer;
	}
	.marca input {
		width: 22px;
		height: 22px;
		margin: 0;
	}
	.ley {
		margin-top: 18px;
	}
	.enviar {
		width: 100%;
		margin-top: 22px;
	}
	.no-print {
		margin-top: 28px;
	}
	@media (max-width: 560px) {
		.fila,
		.dos:not(.juntos) {
			grid-template-columns: minmax(0, 1fr);
		}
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

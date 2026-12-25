<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { metrics } from '#lib/metrics/client.ts';
	import { goto } from '$app/navigation';
	import CheckoutHead from '#lib/components/checkout/CheckoutHead.svelte';
	import ConsentBox from '#lib/components/checkout/ConsentBox.svelte';
	import DeliveryCalendar from '#lib/components/checkout/DeliveryCalendar.svelte';
	import OrderSummary from '#lib/components/checkout/OrderSummary.svelte';
	import { shalomCostFrom } from '#lib/domain/shipping.ts';
	import PickupSection from '#lib/components/checkout/PickupSection.svelte';
	import Trazo from '#lib/components/Trazo.svelte';
	import SectionCard from '#lib/components/checkout/SectionCard.svelte';
	import ShalomPicker from '#lib/components/checkout/ShalomPicker.svelte';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { createLimiter } from '#lib/checkout/consent.ts';
	import { shalomDeliveryHours } from '#lib/domain/capacity.ts';
	import {
		DNI_LABEL,
		LEGAL_ACCEPTED_VIA,
		LEGAL_POLICY_VERSION,
		PICKUP_SLOT_LABEL,
		type CoordinationDraft, firstWord } from '#lib/checkout/draft.ts';
	import {
		customFields as activeCustomFields,
		filterInput,
		orderedFields,
		standardKind,
		validateField,
		visibleFields,
		type CheckoutField,
		type DeliveryMethod,
		type StandardKind,
		fieldHint
	} from '#lib/checkout/fields.ts';
	import {
		capacityFromAvailability,
		DeliverySchedule,
		deliveryScheduleMessage
	} from '#lib/checkout/schedule.ts';
	import { displayName, localityLabel, type ShalomAgency } from '#lib/checkout/shalom.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import type { CivilDate } from '#lib/domain/capacity.ts';
	import { resolveQuoteLines } from '#lib/domain/pricing.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { scrollToFirstError } from '#lib/ui/scroll.ts';

	const catalog = $derived(catalogStore.catalog);
	const settings = $derived(catalog?.settings ?? emptySettings);
	const text = (key: string): string => settingsText(settings, key);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const lines = $derived(resolveQuoteLines(cartStore.lines, productsById));

	// --- Estado del formulario (se completa con el último envío guardado) -----------------
	let ready = $state(false);
	let method = $state<DeliveryMethod>('pickup');
	let firstName = $state('');
	let lastName = $state('');
	let phone = $state('');
	let dni = $state('');
	let note = $state('');
	let customValues = $state<Record<string, string>>({});
	let desiredDate = $state<CivilDate | null>(null);
	let slot = $state<string | null>(null);
	let agency = $state({ id: '', name: '', address: '', locality: '', latitude: null as number | null, longitude: null as number | null, receives: '' });
	let termsAccepted = $state(false);
	let privacyAccepted = $state(false);
	let touched = $state<Record<string, boolean>>({});
	let submitted = $state(false);
	let dateError = $state(false);
	let slotError = $state(false);
	let agencyError = $state(false);
	let consentError = $state(false);
	let now = $state(new Date());
	let initialDraft = $state.raw<CoordinationDraft | null>(null);

	function answer(draft: CoordinationDraft, label: string): string {
		const expected = label.toLowerCase();
		for (const [key, value] of Object.entries(draft.customFields)) {
			if (key.trim().toLowerCase() === expected) return value.trim();
		}
		return '';
	}

	/** `initState`: nombre y apellidos desde lo guardado; el resto tal cual. */
	function hydrate(draft: CoordinationDraft): void {
		initialDraft = draft;
		termsAccepted = draft.termsAcceptedAt !== null;
		privacyAccepted = draft.privacyAcceptedAt !== null;
		const savedLast = answer(draft, 'Apellidos');
		const savedFirst = answer(draft, 'Nombre');
		if (savedLast !== '' || savedFirst !== '') {
			firstName = savedFirst;
			lastName = savedLast;
		} else if (draft.name !== '') {
			const parts = draft.name.trim().split(/\s+/u);
			if (parts.length >= 2) {
				firstName = parts[0]!;
				lastName = parts.slice(1).join(' ');
			} else {
				firstName = draft.name;
			}
		}
		phone = draft.phone;
		dni = answer(draft, DNI_LABEL);
		note = draft.note;
		method = draft.deliveryMethod;
		agency = {
			id: draft.shalomAgencyId,
			name: draft.shalomAgencyName,
			address: draft.shalomAgencyAddress,
			locality: draft.shalomAgencyLocality,
			latitude: draft.shalomAgencyLatitude,
			longitude: draft.shalomAgencyLongitude,
			receives: draft.shalomAgencyReceives
		};
		desiredDate = draft.desiredDate;
	}

	onMount(() => {
		cartStore.start();
		checkoutStore.start();
		void catalogStore.refreshAvailabilityIfNeeded();
		hydrate(checkoutStore.draft);
		ready = true;
		const timer = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(timer);
	});

	// Entrada real a coordinar (con productos en la cotización): una vez por sesión.
	$effect(() => {
		if (ready && cartStore.ready && cartStore.lines.length > 0) metrics.recordCheckoutStart();
	});

	// Sin cotización no hay coordinación: vuelve al carrito (`if (!store.hasQuote) return`).
	$effect(() => {
		if (!ready || !cartStore.ready) return;
		if (cartStore.lines.length === 0 && (catalog !== null || catalogStore.status === 'error')) {
			void goto('/carrito', { replace: true });
		}
	});

	// --- Campos -----------------------------------------------------------------------------
	const fields = $derived(orderedFields(settings.checkoutFields));
	const shown = $derived(visibleFields(fields, method));
	const customList = $derived(activeCustomFields(fields, method));

	// Las respuestas personalizadas se rellenan una vez con lo guardado.
	$effect(() => {
		const draft = initialDraft;
		if (!draft) return;
		for (const field of activeCustomFields(fields, 'pickup').concat(activeCustomFields(fields, 'shalom'))) {
			if (untrack(() => customValues[field.id]) === undefined) {
				customValues[field.id] = draft.customFields[field.label] ?? draft.customFields[field.id] ?? '';
			}
		}
	});

	function valueOf(kind: StandardKind | 'custom', field: CheckoutField): string {
		switch (kind) {
			case 'name':
				return firstName;
			case 'lastName':
				return lastName;
			case 'phone':
				return phone;
			case 'dni':
				return dni;
			case 'custom':
				return customValues[field.id] ?? '';
		}
	}
	function setValue(kind: StandardKind | 'custom', field: CheckoutField, raw: string): void {
		const value = filterInput(kind, raw, field);
		touched[field.id] = true;
		if (kind === 'name') firstName = value;
		else if (kind === 'lastName') lastName = value;
		else if (kind === 'phone') phone = value;
		else if (kind === 'dni') dni = value;
		else customValues[field.id] = value;
	}
	function errorOf(kind: StandardKind | 'custom', field: CheckoutField): string | null {
		if (!submitted && !touched[field.id]) return null;
		return validateField(kind, valueOf(kind, field), field, method);
	}

	// --- Fechas -----------------------------------------------------------------------------
	const schedule = $derived(new DeliverySchedule(capacityFromAvailability(catalog?.availability ?? null), () => now));
	const weekdays = $derived(schedule.weekdays(method));
	const firstSelectable = $derived(schedule.firstSelectable(method));
	const slots = $derived(desiredDate ? schedule.slotsFor(desiredDate) : []);
	const dateDescription = $derived(
		settings.texts[StorefrontText.coordinationDateBody]?.trim()
			? text(StorefrontText.coordinationDateBody)
			: deliveryScheduleMessage(method, weekdays)
	);

	/** `_clearUnavailableSelection`: una fecha u horario que ya no existe se descarta. */
	function clearUnavailable(): void {
		if (desiredDate !== null && !schedule.isSelectable(method, desiredDate)) desiredDate = null;
		if (slot !== null && !slots.includes(slot)) slot = null;
	}
	$effect(() => {
		void schedule;
		void method;
		if (ready) untrack(clearUnavailable);
	});

	function chooseMethod(next: DeliveryMethod): void {
		method = next;
		agencyError = false;
		slotError = false;
	}
	function selectDate(date: CivilDate): void {
		if (!schedule.isSelectable(method, date)) return;
		desiredDate = date;
		dateError = false;
		slotError = false;
		if (slot !== null && !schedule.slotsFor(date).includes(slot)) slot = null;
	}
	function selectAgency(next: ShalomAgency | null): void {
		agency = next
			? {
					id: next.id,
					name: displayName(next),
					address: next.address,
					locality: localityLabel(next),
					latitude: next.latitude,
					longitude: next.longitude,
					receives: next.receives
				}
			: { id: '', name: '', address: '', locality: '', latitude: null, longitude: null, receives: '' };
		agencyError = false;
	}

	// --- Envío ------------------------------------------------------------------------------
	const submitLimiter = createLimiter(10, 15_000);

	function submit(): void {
		(document.activeElement as HTMLElement | null)?.blur();
		const previousDate = desiredDate;
		const previousSlot = slot;
		clearUnavailable();
		if (previousDate !== desiredDate || (method === 'pickup' && previousSlot !== slot)) {
			notices.show(
				previousDate !== desiredDate
					? 'La fecha elegida ya no está disponible. Elige otra para continuar.'
					: 'El horario elegido ya no está disponible. Elige otro para continuar.',
				{ tone: 'info' }
			);
		}
		submitted = true;
		const formValid = shown.every((field) => {
			const kind = standardKind(field) ?? 'custom';
			return validateField(kind, valueOf(kind, field), field, method) === null;
		});
		dateError = desiredDate === null;
		slotError = method === 'pickup' && slot === null;
		agencyError = method === 'shalom' && agency.id === '';
		consentError = !termsAccepted || !privacyAccepted;
		if (!formValid || dateError || slotError || agencyError || consentError) {
			// Lleva la vista al primer error (orden visual) cuando ya se pintaron los mensajes.
			void tick().then(() => scrollToFirstError(form));
			return;
		}
		if (!submitLimiter()) {
			notices.show('Espera unos segundos antes de volver a enviar tus datos.');
			return;
		}
		const fullName = [firstName.trim(), lastName.trim()].filter((part) => part !== '').join(' ');
		const cleanPhone = phone.trim();
		const acceptedAt = new Date();
		checkoutStore.recordConsent({
			context: 'checkout_coordination',
			customerName: fullName,
			customerPhone: cleanPhone,
			timestamp: acceptedAt
		});
		const answers: Record<string, string> = {};
		if (method === 'shalom') answers[DNI_LABEL] = dni.trim();
		if (method === 'pickup') answers[PICKUP_SLOT_LABEL] = slot!;
		for (const field of customList) {
			const value = (customValues[field.id] ?? '').trim();
			if (value !== '') answers[field.label] = value;
		}
		const shalom = method === 'shalom';
		checkoutStore.update({
			name: fullName,
			phone: cleanPhone,
			deliveryMethod: method,
			destination: shalom ? `${agency.name} · ${agency.locality}` : '',
			shalomAgencyId: shalom ? agency.id : '',
			shalomAgencyName: shalom ? agency.name : '',
			shalomAgencyAddress: shalom ? agency.address : '',
			shalomAgencyLocality: shalom ? agency.locality : '',
			shalomAgencyLatitude: shalom ? agency.latitude : null,
			shalomAgencyLongitude: shalom ? agency.longitude : null,
			shalomAgencyReceives: shalom ? agency.receives : '',
			desiredDate,
			note: note.trim(),
			customFields: answers,
			termsAcceptedAt: acceptedAt.toISOString(),
			privacyAcceptedAt: acceptedAt.toISOString(),
			legalPolicyVersion: LEGAL_POLICY_VERSION,
			legalAcceptedVia: LEGAL_ACCEPTED_VIA,
			quotedAt: checkoutStore.draft.quotedAt
		});
		void goto('/revisar');
	}

	/** Nombre de quien ya nos envió una cotización desde este equipo. */
	const backAgain = $derived(checkoutStore.draft.quotedAt === null ? '' : firstWord(checkoutStore.draft.name));
	let form = $state<HTMLFormElement | undefined>(undefined);
	const options = $derived([
		{ key: 'pickup' as const, title: text(StorefrontText.coordinationPickupTitle), body: text(StorefrontText.coordinationPickupBody) },
		{ key: 'shalom' as const, title: text(StorefrontText.coordinationShalomTitle), body: text(StorefrontText.coordinationShalomBody) }
	]);
</script>

<svelte:head>
	<title>Datos · Expresiones</title>
</svelte:head>

{#snippet contactField(field: CheckoutField)}
	{@const kind = standardKind(field) ?? 'custom'}
	{@const error = errorOf(kind, field)}
	{@const label = kind === 'name' ? `${field.label !== '' ? field.label : 'Nombre'} *` : kind === 'lastName' ? `${field.label !== '' ? field.label : 'Apellidos'} *` : `${field.label} *`}
	{@const hint = fieldHint(field)}
	{@const multiline = kind === 'custom' && field.multiline}
	<div class={['campo', multiline && 'todo']} data-invalid={error ? '' : undefined}>
		<label for={`field-${field.id}`}>{label}</label>
		{#if multiline}
			<textarea
				id={`field-${field.id}`}
				class="caja"
				rows="2"
				maxlength="300"
				placeholder={hint}
				value={valueOf(kind, field)}
				oninput={(event) => setValue(kind, field, event.currentTarget.value)}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? `error-${field.id}` : undefined}
			></textarea>
		{:else}
			<input
				id={`field-${field.id}`}
				class="caja"
				type={kind === 'phone' ? 'tel' : 'text'}
				inputmode={kind === 'phone' ? 'tel' : kind === 'dni' || (kind === 'custom' && field.inputType === 'numbersOnly') ? 'numeric' : 'text'}
				autocomplete={kind === 'name' ? 'given-name' : kind === 'lastName' ? 'family-name' : kind === 'phone' ? 'tel' : 'off'}
				autocapitalize={kind === 'name' || kind === 'lastName' || (kind === 'custom' && field.inputType === 'lettersOnly') ? 'words' : 'sentences'}
				maxlength={kind === 'phone' ? 18 : kind === 'dni' ? 8 : 80}
				placeholder={hint}
				value={valueOf(kind, field)}
				oninput={(event) => {
					const input = event.currentTarget;
					setValue(kind, field, input.value);
					input.value = valueOf(kind, field);
				}}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? `error-${field.id}` : undefined}
			/>
		{/if}
		{#if error}<p class="mal" id={`error-${field.id}`} role="alert">{error}</p>{/if}
	</div>
{/snippet}

<div class="pagina">
	<CheckoutHead step={2} title="Tus datos de entrega" fallback="/carrito" />
	{#if ready && backAgain !== ''}<p class="vuelve" data-testid="welcome-back">¡Gracias por volver, <b>{backAgain}</b>! Ya pusimos tus datos.</p>{/if}
	{#if ready && cartStore.lines.length > 0 && catalog}
		<div class="cols" data-testid="coordination" data-clarity-mask="true">
			<form bind:this={form} novalidate onsubmit={(event) => event.preventDefault()}>
				<SectionCard
					number="1"
					title={text(StorefrontText.coordinationDeliveryTitle)}
					description={text(StorefrontText.coordinationDeliveryBody)}
					testid="section-delivery"
				>
					<div class="elige" role="radiogroup" aria-label="Forma de entrega">
						{#each options as option (option.key)}
							{@const selected = method === option.key}
							<button
								type="button"
								role="radio"
								aria-checked={selected}
								class={['elegible', selected && 'si']}
								data-testid={`delivery-${option.key}`}
								onclick={() => chooseMethod(option.key)}
							>
								<i><Trazo name={option.key === 'shalom' ? 'camion' : 'tienda'} /></i>
								<b>{option.title}</b>
								<small>{option.body}</small>
							</button>
						{/each}
					</div>
					{#if method === 'shalom'}
						<ShalomPicker selectedId={agency.id} showError={agencyError} onSelect={selectAgency} />
					{:else}
						<PickupSection
							name={settings.pickupLocation.name}
							address={settings.pickupLocation.address}
							latitude={settings.pickupLocation.latitude}
							longitude={settings.pickupLocation.longitude}
						/>
					{/if}
				</SectionCard>

				<SectionCard
					number="2"
					title={text(StorefrontText.coordinationContactTitle)}
					description="Usaremos estos datos solo para coordinar tu pedido."
					testid="section-contact"
				>
					<div class="campos" data-testid="contact-fields">
						{#each shown as field (field.id)}
							{@render contactField(field)}
						{/each}
					</div>
				</SectionCard>

				<SectionCard
					number="3"
					title={method === 'pickup' ? 'Día y hora de recojo' : 'Día de envío'}
					description={dateDescription}
					testid="section-date"
				>
					<div class="cuando">
						<div data-invalid={dateError ? '' : undefined}>
							{#key method}
								<DeliveryCalendar
									first={schedule.today}
									last={schedule.lastDate}
									initial={desiredDate ?? firstSelectable ?? schedule.today}
									selected={desiredDate}
									today={schedule.today}
									isSelectable={(date) => schedule.isSelectable(method, date)}
									onSelect={selectDate}
								/>
							{/key}
							{#if dateError}<p class="mal" role="alert">Selecciona una fecha.</p>{/if}
							{#if firstSelectable === null}<p class="apunte">No hay fechas disponibles para esta forma de entrega.</p>{/if}
						</div>
						<div>
							{#if method === 'pickup'}
								<p class="etiqueta">Horario de recojo</p>
								{#if desiredDate === null}<p class="apunte">Elige primero el día de recojo.</p>{/if}
								<div class="horas" role="radiogroup" aria-label="Horario de recojo" data-invalid={slotError ? '' : undefined}>
									{#each slots as option (option)}
										<button
											type="button"
											role="radio"
											aria-checked={slot === option}
											class={['elegible num', slot === option && 'si']}
											onclick={() => {
												slot = option;
												slotError = false;
											}}
										>
											{option}
										</button>
									{/each}
								</div>
								{#if slotError}<p class="mal" role="alert">Selecciona un horario de recojo.</p>{/if}
							{:else}
								<p class="etiqueta">Horario de envío</p>
								<p class="apunte">Los envíos se llevan a la agencia Shalom los días habilitados {shalomDeliveryHours.label}; no necesitas elegir un horario.</p>
							{/if}
						</div>
					</div>
				</SectionCard>

				<SectionCard
					number="4"
					title={text(StorefrontText.coordinationDetailsTitle)}
					description={text(StorefrontText.coordinationDetailsBody)}
					testid="section-note"
				>
					<textarea class="caja" rows="4" maxlength="500" aria-label="Detalles finales" placeholder={text(StorefrontText.coordinationDetailsHint)} bind:value={note}></textarea>
					<p class="cuenta num">{note.length}/500</p>
					<ConsentBox
						{termsAccepted}
						{privacyAccepted}
						showError={consentError}
						onTerms={(checked) => {
							termsAccepted = checked;
							if (termsAccepted && privacyAccepted) consentError = false;
						}}
						onPrivacy={(checked) => {
							privacyAccepted = checked;
							if (termsAccepted && privacyAccepted) consentError = false;
						}}
					/>
				</SectionCard>

				<div class="fin">
					<button type="button" class="boton" onclick={submit} data-testid="submit-coordination">Revisar mi pedido</button>
					<p class="apunte">Todavía no se envía nada: primero verás el resumen.</p>
				</div>
			</form>
			{#if lines.length > 0}<OrderSummary {lines} {productsById} {method} shalomCost={shalomCostFrom(catalog?.availability)} />{/if}
		</div>
	{:else}
		<div class="espera cargando" aria-hidden="true"></div>
	{/if}
</div>

<style>
	.vuelve {
		margin-top: 6px;
		font-size: 18px;
	}
	.vuelve b {
		font-weight: 800;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.35fr) minmax(300px, 1fr);
		align-items: start;
		gap: 14px;
		margin-top: 20px;
	}
	form {
		display: grid;
		gap: 44px;
		min-width: 0;
		padding: clamp(22px, 3vw, 42px);
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	.elige,
	.campos {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
		gap: 10px;
	}
	.campos {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 18px 14px;
	}
	.campos > :global(.todo) {
		grid-column: 1 / -1;
	}
	.elige button {
		display: grid;
		grid-template-columns: 46px 1fr;
		gap: 0 14px;
		align-items: center;
		padding: 15px 18px 15px 15px;
		text-align: left;
	}
	.elige i {
		display: grid;
		grid-row: 1 / 3;
		place-items: center;
		width: 46px;
		height: 46px;
		border-radius: 50%;
		background: var(--piel);
		color: var(--vino);
		transition:
			background-color 0.16s,
			color 0.16s;
	}
	.elige .si i {
		background: var(--vino);
		color: #fff;
	}
	.elige b {
		align-self: end;
		font-size: 17px;
		font-weight: 800;
	}
	.elige small {
		align-self: start;
	}
	small {
		display: block;
		font-size: 15px;
		line-height: 1.45;
		color: var(--suave);
	}
	.cuando {
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		gap: 24px 30px;
	}
	.etiqueta {
		margin-bottom: 8px;
		font-weight: 700;
	}
	.horas {
		display: grid;
		gap: 8px;
	}
	.horas button {
		min-height: 50px;
		padding: 0 16px;
		text-align: left;
	}
	.cuenta {
		margin: 4px 0 20px;
		font-size: 14px;
		text-align: right;
		color: var(--suave);
	}
	.fin {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 24px;
	}
	.cargando {
		height: 320px;
		margin-top: 40px;
	}
	@media (max-width: 900px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
			margin-top: 16px;
		}
	}
	@media (max-width: 640px) {
		.cuando,
		.campos {
			grid-template-columns: minmax(0, 1fr);
		}
		.fin .boton {
			width: 100%;
		}
	}
</style>

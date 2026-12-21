<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { metrics } from '#lib/metrics/client.ts';
	import { goto } from '$app/navigation';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import ConsentBox from '#lib/components/checkout/ConsentBox.svelte';
	import DeliveryCalendar from '#lib/components/checkout/DeliveryCalendar.svelte';
	import PickupSection from '#lib/components/checkout/PickupSection.svelte';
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
		type CoordinationDraft
	} from '#lib/checkout/draft.ts';
	import {
		customFields as activeCustomFields,
		fieldIcon,
		filterInput,
		orderedFields,
		standardKind,
		validateField,
		visibleFields,
		type CheckoutField,
		type DeliveryMethod,
		type StandardKind
	} from '#lib/checkout/fields.ts';
	import {
		capacityFromAvailability,
		DeliverySchedule,
		deliveryScheduleMessage
	} from '#lib/checkout/schedule.ts';
	import { displayName, localityLabel, type ShalomAgency } from '#lib/checkout/shalom.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import type { CivilDate } from '#lib/domain/capacity.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { scrollToFirstError } from '#lib/ui/scroll.ts';

	const catalog = $derived(catalogStore.catalog);
	const settings = $derived(catalog?.settings ?? emptySettings);
	const text = (key: string): string => settingsText(settings, key);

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
	let agency = $state({ id: '', name: '', address: '', locality: '', latitude: null as number | null, longitude: null as number | null });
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
			longitude: draft.shalomAgencyLongitude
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
			void goto('/carrito', { replaceState: true });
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
					longitude: next.longitude
				}
			: { id: '', name: '', address: '', locality: '', latitude: null, longitude: null };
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
			desiredDate,
			note: note.trim(),
			customFields: answers,
			termsAcceptedAt: acceptedAt.toISOString(),
			privacyAcceptedAt: acceptedAt.toISOString(),
			legalPolicyVersion: LEGAL_POLICY_VERSION,
			legalAcceptedVia: LEGAL_ACCEPTED_VIA
		});
		void goto('/revisar');
	}

	let form = $state<HTMLFormElement | undefined>(undefined);
	let cardWidth = $state(0);
	let pageWidth = $state(0);

	const inputBase =
		'field-input min-w-0 flex-1 self-stretch bg-transparent pr-4 pl-[3px] text-body-md outline-none placeholder:text-muted';
	const options = $derived([
		{ key: 'pickup' as const, title: text(StorefrontText.coordinationPickupTitle), body: text(StorefrontText.coordinationPickupBody), icon: 'storefront_outlined' as const },
		{ key: 'shalom' as const, title: text(StorefrontText.coordinationShalomTitle), body: text(StorefrontText.coordinationShalomBody), icon: 'local_shipping_outlined' as const }
	]);
</script>

<svelte:head>
	<title>Datos · Expresiones</title>
</svelte:head>

{#snippet contactField(field: CheckoutField)}
	{@const kind = standardKind(field) ?? 'custom'}
	{@const error = errorOf(kind, field)}
	{@const label = kind === 'name' ? `${field.label !== '' ? field.label : 'Nombre'} *` : kind === 'lastName' ? `${field.label !== '' ? field.label : 'Apellidos'} *` : `${field.label} *`}
	{@const hint =
		kind === 'name'
			? field.hint !== '' ? field.hint : '¿Cómo te llamas?'
			: kind === 'lastName'
				? field.hint !== '' ? field.hint : 'Tus apellidos'
				: kind === 'phone'
					? field.hint !== '' ? field.hint : '+51 999 999 999'
					: kind === 'dni'
						? field.hint !== '' && !field.hint.includes('8 dígitos') ? field.hint : '8 dígitos'
						: field.hint === '' ? 'Obligatorio' : field.hint}
	{@const icon = fieldIcon(field.icon !== '' ? field.icon : kind === 'name' || kind === 'lastName' ? 'person' : kind === 'phone' ? 'phone' : kind === 'dni' ? 'badge' : 'edit')}
	{@const multiline = kind === 'custom' && field.multiline}
	<div class={multiline ? 'col-span-full' : ''}>
		<label for={`field-${field.id}`} class="block text-[13.5px] font-bold text-ink">{label}</label>
		<div
			data-invalid={error ? '' : undefined}
			class={[
				'surface-sunken mt-[6px] flex rounded-[14px] focus-within:outline-2 focus-within:outline-rose',
				error ? 'outline-2 outline-error' : '',
				multiline ? 'min-h-[88px] items-start' : 'h-[50px] items-center'
			]}
		>
			<span class={['flex w-11 shrink-0 items-center justify-center text-rose/70', multiline ? 'h-12 pt-1' : 'h-12']}><Icon name={icon} size={20} /></span>
			{#if multiline}
				<textarea
					id={`field-${field.id}`}
					class={[inputBase, 'resize-none py-[14px]']}
					rows="2"
					maxlength="300"
					placeholder={hint}
					value={valueOf(kind, field)}
					oninput={(event) => setValue(kind, field, event.currentTarget.value)}
					aria-invalid={error ? 'true' : undefined}
				></textarea>
			{:else}
				<input
					id={`field-${field.id}`}
					class={inputBase}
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
				/>
			{/if}
		</div>
		{#if error}<p class="mt-[6px] px-1 text-[13px] text-error" role="alert">{error}</p>{/if}
	</div>
{/snippet}

{#if ready && cartStore.lines.length > 0 && catalog}
	<div class="mx-auto w-full max-w-storefront px-5 pt-3 pb-10" data-testid="coordination" data-clarity-mask="true">
		<Breadcrumb items={[{ label: 'Carrito', href: '/carrito' }, { label: 'Datos' }]} onBack={() => goBack('/carrito')} />
		<form bind:this={form} class="mt-[18px] flex flex-col gap-[18px]" novalidate onsubmit={(event) => event.preventDefault()}>
			<SectionCard
				number="1"
				icon="local_shipping_outlined"
				title={text(StorefrontText.coordinationDeliveryTitle)}
				description={text(StorefrontText.coordinationDeliveryBody)}
				testid="section-delivery"
			>
				<div bind:clientWidth={cardWidth} class="flex flex-col">
					<div class={['grid gap-1 rounded-[30px] bg-[#f5e8e5] p-1', cardWidth >= 620 ? 'grid-cols-2' : 'grid-cols-1']} role="radiogroup" aria-label="Forma de entrega">
						{#each options as option (option.key)}
							{@const selected = method === option.key}
							<button
								type="button"
								role="radio"
								aria-checked={selected}
								class={[
									'flex min-h-[96px] w-full items-center rounded-[26px] p-4 text-left transition-colors duration-[160ms]',
									selected ? 'bg-rose shadow-(--flotante)' : 'bg-transparent hover:bg-[#f0dfdb]'
								]}
								data-testid={`delivery-${option.key}`}
								onclick={() => chooseMethod(option.key)}
							>
								<Icon name={option.icon} size={24} class={selected ? 'text-[#fefaf4]' : 'text-rose'} />
								<span class="mx-3 min-w-0 flex-1">
									<span class={['block text-label-lg', selected ? 'text-[#fefaf4]' : 'text-ink']}>{option.title}</span>
									<span class={['mt-1 block text-body-sm', selected ? 'text-[#fefaf4]' : 'text-muted']}>{option.body}</span>
								</span>
								{#if selected}<Icon name="check_circle_rounded" size={24} class="text-[#fefaf4]" />{/if}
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
				</div>
			</SectionCard>

			<SectionCard
				number="2"
				icon="person_outline_rounded"
				title={text(StorefrontText.coordinationContactTitle)}
				description="Usaremos estos datos solo para coordinar tu cotización."
				testid="section-contact"
			>
				<div class="@container">
					<div class="grid grid-cols-1 gap-[18px] @min-[650px]:grid-cols-2" data-testid="contact-fields">
						{#each shown as field (field.id)}
							{@render contactField(field)}
						{/each}
					</div>
				</div>
			</SectionCard>

			<div bind:clientWidth={pageWidth} class={['flex gap-[18px]', pageWidth >= 900 ? 'flex-row items-start' : 'flex-col']}>
				<div class={pageWidth >= 900 ? 'min-w-0 flex-[5_1_0%]' : ''}>
					<SectionCard
						number="3"
						icon="calendar_month_outlined"
						title={method === 'pickup' ? 'Fecha de recojo' : 'Fecha de envío'}
						description={dateDescription}
						testid="section-date"
					>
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
						{#if dateError}<p class="mt-2 text-error" role="alert">Selecciona una fecha.</p>{/if}
						</div>
						{#if firstSelectable === null}<p class="mt-2">No hay fechas disponibles para esta forma de entrega.</p>{/if}
						<div class="mt-[18px]">
							{#if method === 'pickup'}
								<p class="text-[13.5px] font-bold text-ink">Horario de recojo</p>
								{#if desiredDate === null}
									<div class="surface-sunken mt-[10px] rounded-[14px] p-3 text-muted">Elige primero el día de recojo.</div>
								{/if}
								<div class="mt-[10px] flex flex-col gap-[10px]" role="radiogroup" aria-label="Horario de recojo" data-invalid={slotError ? '' : undefined}>
									{#each slots as option (option)}
										{@const selected = slot === option}
										<button
											type="button"
											role="radio"
											aria-checked={selected}
											class={[
												'flex min-h-[56px] w-full items-center rounded-[18px] px-4 py-[14px] text-left transition-colors duration-[140ms]',
												selected ? 'bg-rose shadow-(--flotante)' : 'surface-relief'
											]}
											onclick={() => {
												slot = option;
												slotError = false;
											}}
										>
											<span class={['flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.6px]', selected ? 'border-[#fefaf4]' : 'border-muted']}>
												{#if selected}<span class="h-[10px] w-[10px] rounded-full bg-[#fefaf4]"></span>{/if}
											</span>
											<span class="ml-[14px]">
												<span class={['block text-title-sm font-bold', selected ? 'text-[#fefaf4]' : 'text-ink']}>{option}</span>
												<span class={['mt-[2px] block text-body-sm', selected ? 'text-[#fefaf4]' : 'text-muted']}>Gratis</span>
											</span>
										</button>
									{/each}
								</div>
								{#if slotError}<p class="mt-2 text-body-sm text-error" role="alert">Selecciona un horario de recojo.</p>{/if}
							{:else}
								<p class="text-[13.5px] font-bold text-ink">Horario de envío</p>
								<div class="mt-2 flex items-start">
									<Icon name="schedule_outlined" size={20} />
									<p class="ml-[10px] min-w-0 flex-1 text-body-sm">
										Los envíos se llevan a la agencia Shalom los días habilitados {shalomDeliveryHours.label}; no necesitas elegir un horario.
									</p>
								</div>
							{/if}
						</div>
					</SectionCard>
				</div>
				<div class={pageWidth >= 900 ? 'min-w-0 flex-[6_1_0%]' : ''}>
					<SectionCard
						number="4"
						icon="notes_rounded"
						title={text(StorefrontText.coordinationDetailsTitle)}
						description={text(StorefrontText.coordinationDetailsBody)}
						testid="section-note"
					>
						<div class="relative">
							<textarea
								class="surface-sunken min-h-[124px] w-full resize-none rounded-[14px] px-4 py-4 text-body-md outline-none placeholder:text-muted focus:outline-2 focus:outline-rose"
								rows="4"
								maxlength="500"
								aria-label="Detalles finales"
								placeholder={text(StorefrontText.coordinationDetailsHint)}
								bind:value={note}
							></textarea>
							<p class="mt-[2px] mr-4 text-right text-body-sm text-muted">{note.length}/500</p>
						</div>
						<div class="mt-4">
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
						</div>
						<div class="@container mt-[18px]">
							<div class="flex flex-col items-stretch gap-[10px] @min-[620px]:flex-row @min-[620px]:items-center @min-[620px]:gap-5">
								<button type="button" class="btn-filled w-full @min-[620px]:order-2 @min-[620px]:w-[280px]" onclick={submit} data-testid="submit-coordination">
									<Icon name="arrow_forward_rounded" size={19} />Revisar mi cotización
								</button>
								<p class="text-center text-body-sm @min-[620px]:order-1 @min-[620px]:flex-1 @min-[620px]:text-left">
									Revisa tus datos antes de continuar al resumen.
								</p>
							</div>
						</div>
					</SectionCard>
				</div>
			</div>
		</form>
	</div>
{:else}
	<div class="mx-auto w-full max-w-storefront px-5 pt-3 pb-10">
		<div class="h-[180px] animate-pulse rounded-card surface-sunken" aria-hidden="true"></div>
	</div>
{/if}

<div class="h-6"></div>
<StoreFooter />

<style>
	/* El autorrelleno del navegador pinta el input: se tapa con el tono hundido del contenedor. */
	.field-input:-webkit-autofill,
	.field-input:-webkit-autofill:focus {
		-webkit-text-fill-color: #3b2529;
		box-shadow: 0 0 0 60px #f8f2ea inset;
		caret-color: #3b2529;
		border-radius: 14px;
	}
</style>

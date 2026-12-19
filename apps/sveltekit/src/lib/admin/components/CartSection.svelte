<script lang="ts">
	import { tick } from 'svelte';
	import { trackUnsaved } from '../unsaved.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import LeafletMap from '#lib/components/checkout/LeafletMap.svelte';
	import { fieldIcon, type CheckoutField } from '#lib/checkout/fields.ts';
	import { parseSettings } from '#lib/catalog/settings.ts';
	import { humanError, errorKind } from '../errors.ts';
	import { notify } from '../notify.ts';
	import { applySchedule, hasGaps, hourlySlots, rangeForSlots, rangeLabel, scheduleFormFrom, slotsForNewPickupDay, weekdayNames, weekdays } from '../schedule.ts';
	import {
		applyCart, checkoutFieldMax, initialCheckoutFields, isEssentialField, moveField, pickupFormFrom, pickupPreview, scopeLabels, validateAppliedField, validateCartForm, type PickupForm
	} from '../settings.ts';
	import CheckoutFieldEditor from './CheckoutFieldEditor.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Field from './Field.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';
	import Switch from './Switch.svelte';
	import TimeRangeDialog from './TimeRangeDialog.svelte';

	type Mutate = (data: Record<string, unknown>) => Record<string, unknown>;
	interface Props {
		/** `site_settings.data` y `availability.data` vigentes al abrir. */
		settings: Record<string, unknown>;
		availability: Record<string, unknown>;
		onsavesettings: (mutate: Mutate) => Promise<void>;
		onsaveavailability: (mutate: Mutate) => Promise<void>;
		/** Lanza un error con `code: '40001'` si alguna de las dos filas cambió en el servidor desde que se cargó. */
		onprecheck: () => Promise<void>;
		/** Vuelve a leer ambas filas; las nuevas props llegan sin desmontar el componente. */
		onrefresh: () => Promise<void>;
	}
	let { settings, availability, onsavesettings, onsaveavailability, onprecheck, onrefresh }: Props = $props();

	interface Draft {
		pickup: PickupForm;
		fields: CheckoutField[];
		pickupDays: number[];
		shalomDays: number[];
		slots: Record<number, string[]>;
	}
	function draftFrom(settingsData: Record<string, unknown>, availabilityData: Record<string, unknown>): Draft {
		const parsed = parseSettings(settingsData as never);
		const schedule = scheduleFormFrom(availabilityData);
		return {
			pickup: pickupFormFrom(parsed),
			fields: initialCheckoutFields(parsed.checkoutFields),
			pickupDays: schedule.pickupDays,
			shalomDays: schedule.shalomDays,
			slots: schedule.slotsByWeekday
		};
	}
	// svelte-ignore state_referenced_locally
	const first = draftFrom(settings, availability);
	/** Lo último que se sabe del servidor; sirve para distinguir lo que la persona editó de lo que no. */
	let base: Draft = $state.raw(structuredClone(first));
	let pickup = $state(first.pickup);
	let fields = $state<CheckoutField[]>(first.fields);
	let pickupDays = $state<number[]>(first.pickupDays);
	let shalomDays = $state<number[]>(first.shalomDays);
	let slots = $state<Record<number, string[]>>(first.slots);
	let editorIndex = $state<number | null>(null);
	let removeIndex = $state<number | null>(null);
	let hoursDay = $state<number | null>(null);
	let addressError = $state<string | null>(null);
	let saving = $state(false);
	let refreshing = $state(false);
	let problem = $state<{ text: string; conflict: boolean } | null>(null);
	let width = $state(0);
	const settingsPart = (draft: { pickup: PickupForm; fields: CheckoutField[] }) => JSON.stringify([draft.pickup, draft.fields]);
	const availabilityPart = (draft: { pickupDays: number[]; shalomDays: number[]; slots: Record<number, string[]> }) => JSON.stringify([draft.pickupDays, draft.shalomDays, draft.slots]);
	let settingsBase = $state(settingsPart(first));
	let availabilityBase = $state(availabilityPart(first));
	const settingsDirty = $derived(settingsPart({ pickup, fields }) !== settingsBase);
	const availabilityDirty = $derived(availabilityPart({ pickupDays, shalomDays, slots }) !== availabilityBase);
	const dirty = $derived(settingsDirty || availabilityDirty);
	const twoColumns = $derived(width - 48 >= 900);
	const preview = $derived(pickupPreview(pickup));
	const sortedPickup = $derived([...pickupDays].sort((a, b) => a - b));

	function toggleDay(list: number[], day: number, enabled: boolean): number[] {
		return enabled ? [...list.filter((d) => d !== day), day] : list.filter((d) => d !== day);
	}
	function setPickup(day: number, enabled: boolean) {
		pickupDays = toggleDay(pickupDays, day, enabled);
		if (enabled && slots[day] === undefined) slots[day] = slotsForNewPickupDay(availability, day);
	}

	function applyField(result: CheckoutField) {
		const index = editorIndex === null || editorIndex < 0 ? null : editorIndex;
		const issue = validateAppliedField(fields, index, result);
		if (issue) return void notify.error(issue);
		if (index === null) fields = [...fields, result];
		else fields = fields.map((item, position) => (position === index ? result : item));
		editorIndex = null;
	}

	function applyHours(start: number, end: number) {
		const day = hoursDay;
		hoursDay = null;
		if (day === null) return;
		slots[day] = hourlySlots(start, end);
	}

	const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

	/** Trae lo último del servidor y conserva lo que la persona editó; lo no editado toma lo nuevo. */
	async function refresh() {
		if (refreshing || saving) return;
		refreshing = true;
		try {
			await onrefresh();
			await tick();
			const next = draftFrom(settings, availability);
			const old = base;
			const draftPickup = $state.snapshot(pickup) as PickupForm;
			const mergedPickup = { ...next.pickup } as Record<string, unknown>;
			for (const key of Object.keys(draftPickup) as (keyof PickupForm)[]) {
				if (!same(draftPickup[key], old.pickup[key])) mergedPickup[key] = draftPickup[key];
			}
			pickup = mergedPickup as unknown as PickupForm;
			if (same($state.snapshot(fields), old.fields)) fields = next.fields;
			if (same($state.snapshot(pickupDays), old.pickupDays)) pickupDays = next.pickupDays;
			if (same($state.snapshot(shalomDays), old.shalomDays)) shalomDays = next.shalomDays;
			const draftSlots = $state.snapshot(slots) as Record<number, string[]>;
			const mergedSlots: Record<number, string[]> = { ...next.slots };
			for (const key of Object.keys(draftSlots).map(Number)) {
				if (!same(draftSlots[key], old.slots[key])) mergedSlots[key] = draftSlots[key];
			}
			for (const day of pickupDays) mergedSlots[day] ??= slotsForNewPickupDay(availability, day);
			slots = mergedSlots;
			base = structuredClone(next);
			settingsBase = settingsPart(next);
			availabilityBase = availabilityPart(next);
			problem = null;
			notify.info('Se cargó lo último del servidor y se conservaron tus cambios. Revisa y vuelve a pulsar Publicar.');
		} catch (caught) {
			notify.error(humanError(caught, 'cargar lo último'));
		} finally {
			refreshing = false;
		}
	}

	const conflictText = 'Otra persona cambió esta configuración mientras editabas.';
	function reportFailure(caught: unknown, published: boolean, publishedWhat: string, missingWhat: string) {
		const conflict = errorKind(caught) === 'conflict';
		const lead = conflict ? conflictText : humanError(caught, 'publicar los cambios');
		const tail = published
			? `Se publicaron ${publishedWhat}; ${missingWhat} no se publicaron. Vuelve a pulsar Publicar.`
			: conflict
				? 'No se publicó nada.'
				: 'No se publicó nada. Vuelve a pulsar Publicar.';
		problem = { text: `${lead} ${tail}`, conflict };
		// El error queda en la barra (persistente); no se duplica en un aviso flotante.
	}

	async function save() {
		if (saving) return;
		const verdict = validateCartForm({ address: pickup.address, editingField: editorIndex !== null, pickupDays, shalomDays, slotsByWeekday: slots, fields });
		addressError = verdict.address ?? null;
		if (verdict.address) return;
		if (verdict.notice) return void notify.error(verdict.notice);
		const submittedSettings = settingsPart({ pickup, fields });
		const submittedAvailability = availabilityPart({ pickupDays, shalomDays, slots });
		const doSettings = settingsDirty;
		const doAvailability = availabilityDirty;
		const form = { pickupDays: [...pickupDays], shalomDays: [...shalomDays], slotsByWeekday: $state.snapshot(slots) as Record<number, string[]> };
		const settingsDraft = { pickup: $state.snapshot(pickup) as PickupForm, fields: $state.snapshot(fields) as CheckoutField[] };
		saving = true;
		problem = null;
		let settingsPublished = false;
		try {
			await onprecheck();
			if (doSettings) {
				await onsavesettings((data) => applyCart(data, settingsDraft.pickup, settingsDraft.fields));
				settingsPublished = true;
				settingsBase = submittedSettings;
			}
			if (doAvailability) {
				await onsaveavailability((data) => applySchedule(data, form));
				availabilityBase = submittedAvailability;
			}
			base = structuredClone({ ...$state.snapshot(base), ...settingsDraft, pickupDays: form.pickupDays, shalomDays: form.shalomDays, slots: form.slotsByWeekday }) as Draft;
			notify.success('Entrega, días y formulario actualizados.');
		} catch (caught) {
			reportFailure(caught, settingsPublished, 'los campos del formulario y la dirección', 'los días y horarios');
		} finally {
			saving = false;
			// El foco vuelve a «Publicar cambios» (no se pierde en la página).
			await tick();
			document.querySelector<HTMLElement>('[data-testid="cart-publish"]')?.focus({ preventScroll: true });
		}
	}

	const chipClass = (selected: boolean) => [
		'inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-label-lg font-semibold',
		selected ? 'border-ink bg-ink text-white' : 'border-border bg-surface text-ink'
	];
	const iconCircle = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft';
	$effect(() => trackUnsaved('CartSection', () => dirty || editorIndex !== null || hoursDay !== null));
</script>

{#snippet dayPicker(icon: 'storefront_outlined' | 'local_shipping_outlined', title: string, selected: number[], onchange: (day: number, enabled: boolean) => void, testid: string)}
	<div data-testid={testid}>
		<div class="flex items-center gap-[10px]">
			<Icon name={icon} size={21} />
			<p class="min-w-0 flex-1 text-label-lg">{title}</p>
		</div>
		<div class="mt-3 flex flex-wrap gap-2">
			{#each weekdays as day (day)}
				<button type="button" aria-pressed={selected.includes(day)} class={chipClass(selected.includes(day))} onclick={() => onchange(day, !selected.includes(day))}>
					{#if selected.includes(day)}<Icon name="check_rounded" size={18} />{/if}{weekdayNames[day]}
				</button>
			{/each}
		</div>
	</div>
{/snippet}

<form
	novalidate
	bind:clientWidth={width}
	class="admin-page !pb-4"
	aria-busy={saving}
	data-testid="admin-cart"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<SectionIntro title="Entrega y formulario" description="Configura los datos que solicitarás, la ubicación del recojo y las fechas disponibles para cada forma de entrega." />
	<fieldset disabled={saving} class="m-0 min-w-0 border-0 p-0">
	<div class="mt-[18px] grid items-start gap-[18px]" style:grid-template-columns={twoColumns ? 'minmax(0, 7fr) minmax(0, 4fr)' : 'minmax(0, 1fr)'}>
		<section class="rounded-card border border-border bg-surface p-5">
			<div class="flex items-center gap-3">
				<span class={iconCircle}><Icon name="storefront_outlined" size={24} /></span>
				<div class="min-w-0">
					<h2 class="text-title-lg">Recojo en Huancayo</h2>
					<p class="text-body-sm text-muted">Esta ubicación aparecerá dentro del formulario.</p>
				</div>
			</div>
			<div class="mt-[18px]">
				<Field label="Dirección del local" placeholder="Pje. Porvenir 149, Huancayo 12001" multiline rows={2} maxRows={4} maxlength={160} bind:value={pickup.address} error={addressError} testid="pickup-address" oninput={() => (addressError = null)} />
			</div>
			<div class="mt-[14px]">
				<LeafletMap mode="pickup" height={280} store={{ name: preview.name, address: preview.address, latitude: preview.latitude, longitude: preview.longitude }} />
				<p class="mt-2 text-body-sm text-muted">El punto del mapa no cambia al editar la dirección.</p>
			</div>
		</section>

		<section class="rounded-card border border-border bg-surface p-5" style:grid-row={twoColumns ? '1 / span 2' : undefined} style:grid-column={twoColumns ? '2' : undefined} data-testid="delivery-days">
			<div class="flex items-start gap-3">
				<span class={iconCircle}><Icon name="calendar_month_outlined" size={24} /></span>
				<div class="min-w-0">
					<h2 class="text-title-lg">Días de entrega</h2>
					<p class="text-body-sm text-muted">Se publican junto con este formulario.</p>
				</div>
			</div>
			<div class="mt-[18px]">{@render dayPicker('storefront_outlined', 'Recojo en Huancayo', pickupDays, setPickup, 'pickup-days')}</div>
			<div class="mt-5">
				<div class="flex items-center gap-[10px]">
					<Icon name="schedule_outlined" size={21} />
					<p class="min-w-0 flex-1 text-label-lg">Horarios de atención</p>
				</div>
				<p class="mt-[5px] text-body-sm text-muted">Configura desde qué hora hasta qué hora atiendes cada día (formato de 24 horas).</p>
				<div class="mt-3">
					{#if sortedPickup.length === 0}
						<p class="text-body-sm text-muted">Selecciona primero los días de recojo.</p>
					{:else}
						{#each sortedPickup as day (day)}
							<div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-border py-2 pr-2 pl-3" data-testid="pickup-hours-row">
								<!-- El día nunca se encoge debajo de su ancho: si no caben juntos, el horario baja a la línea siguiente. -->
								<p class="flex-1 text-label-lg whitespace-nowrap">{weekdayNames[day]}</p>
								<button type="button" class="ml-auto flex min-h-12 max-w-full items-center gap-2 rounded-pill border-[1.2px] border-border px-4 text-left font-semibold sm:px-[22px]" data-testid="pickup-hours-{day}" onclick={() => (hoursDay = day)}>
									<Icon name="schedule_outlined" size={18} class="shrink-0" />{rangeLabel(slots[day] ?? [])}
								</button>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		</section>

		<section class="rounded-card border border-border bg-surface p-5" data-testid="shalom-section">
			{@render dayPicker('local_shipping_outlined', 'Envíos por Shalom', shalomDays, (day, enabled) => (shalomDays = toggleDay(shalomDays, day, enabled)), 'shalom-days')}
		</section>
	</div>

	<section class="mt-[18px] rounded-card border border-border bg-surface p-5" data-testid="checkout-fields">
		<div class={['flex gap-3', width - 88 < 520 ? 'flex-col' : 'items-center']}>
			<div class="flex min-w-0 flex-1 items-center gap-3">
				<span class={iconCircle}><Icon name="person_outline_rounded" size={24} /></span>
				<div class="min-w-0">
					<h2 class="text-title-lg">Tus datos de contacto</h2>
					<p class="text-body-sm text-muted">Cada forma de entrega pide solo los datos necesarios. Los campos adicionales pueden dirigirse a recojo, Shalom o ambos.</p>
				</div>
			</div>
			<button
				type="button"
				class={['btn-filled disabled:bg-border disabled:text-muted', width - 88 < 520 ? 'self-end' : '']}
				title="Agregar campo al formulario"
				disabled={fields.length >= checkoutFieldMax}
				data-testid="add-field"
				onclick={() => (editorIndex = -1)}
			>
				<Icon name="edit_outlined" size={24} />Agregar campo
			</button>
		</div>
		<p class="mt-[14px] text-label-lg">Campos del formulario (puedes ordenarlos y editarlos)</p>
		<p class="mt-1 text-body-sm text-muted">Quien compra debe completar todos los campos, salvo los marcados como «Opcional».</p>
		<div class="mt-2">
			{#if editorIndex !== null}
				{#key editorIndex}
					<CheckoutFieldEditor initial={editorIndex < 0 ? null : fields[editorIndex]} onapply={applyField} oncancel={() => (editorIndex = null)} />
				{/key}
			{:else if fields.length === 0}
				<div class="rounded-[16px] border border-border bg-canvas px-[18px] py-[26px] text-center text-body-lg">Pulsa el lápiz para agregar otra pregunta al formulario.</div>
			{:else}
				<div class="flex flex-col">
					{#each fields as item, index (item.id)}
						<div class={['mt-[10px] w-full grid items-center gap-x-3 md:grid-cols-[minmax(0,1fr)_auto] rounded-[14px] border border-border py-[10px] pr-2 pl-[14px]', item.enabled ? 'bg-surface' : 'bg-canvas']} data-testid="checkout-field">
							<div class="flex items-center">
								<span class="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name={fieldIcon(item.icon)} size={20} /></span>
								<div class="mx-[10px] min-w-0 flex-1">
									<p class="break-words text-title-sm">{item.label}</p>
									<p class="break-words text-body-sm text-muted">{[scopeLabels[item.scope], item.required ? '' : 'Opcional', item.multiline ? 'Respuesta larga' : 'Respuesta corta'].filter((part) => part !== '').join(' · ')}</p>
								</div>
								<Switch compact checked={item.enabled} label="Mostrar {item.label}" stateText={{ on: 'Visible', off: 'Oculto' }} onchange={(value) => (fields[index] = { ...item, enabled: value })} />
							</div>
							{#if item.hint !== '' && item.hint.trim().toLowerCase() !== 'obligatorio'}<p class="order-last text-body-sm text-muted md:col-span-2">{item.hint}</p>{/if}
							<div class="mt-1 flex justify-end">
								<button type="button" class="flex h-11 w-11 items-center justify-center disabled:opacity-30" title="Subir" aria-label="Subir {item.label}" disabled={index === 0} onclick={() => (fields = moveField(fields, index, -1))}><Icon name="keyboard_arrow_up_rounded" size={24} /></button>
								<button type="button" class="flex h-11 w-11 items-center justify-center disabled:opacity-30" title="Bajar" aria-label="Bajar {item.label}" disabled={index === fields.length - 1} onclick={() => (fields = moveField(fields, index, 1))}><Icon name="keyboard_arrow_down_rounded" size={24} /></button>
								<button type="button" class="flex h-11 w-11 items-center justify-center" title="Editar campo" aria-label="Editar {item.label}" onclick={() => (editorIndex = index)}><Icon name="edit_outlined" size={24} /></button>
								{#if !isEssentialField(item)}
									<button type="button" class="flex h-11 w-11 items-center justify-center text-error" title="Quitar campo" aria-label="Quitar {item.label}" onclick={() => (removeIndex = index)}><Icon name="delete_outline_rounded" size={24} /></button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</section>
	</fieldset>

	{#if dirty || saving || problem !== null}
		<div class="sticky bottom-0 z-20 mt-5 flex flex-col items-stretch justify-end gap-2 rounded-t-card border border-border bg-surface px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:gap-5" data-testid="cart-bar">
			{#if problem !== null}
				<p role="alert" class="min-w-0 flex-1 text-body-sm font-semibold text-error" data-testid="cart-problem">{problem.text}</p>
				{#if problem.conflict}
					<button type="button" class="min-h-11 rounded-pill border-[1.2px] border-border px-4 font-semibold text-ink hover:bg-canvas" disabled={refreshing || saving} data-testid="cart-refresh" onclick={() => void refresh()}>
						{#if refreshing}<Spinner />{/if}Ver lo último y conservar mis cambios
					</button>
				{/if}
			{:else}
				<span role="status" class="text-center text-xs font-semibold text-rose-deep">Tienes cambios sin publicar</span>
			{/if}
			<button type="submit" class="btn-filled aria-disabled:bg-border aria-disabled:text-muted" aria-disabled={saving} data-testid="cart-publish">
				{#if saving}<Spinner light />Publicando…{:else}<Icon name="cloud_upload_outlined" size={24} />Publicar cambios{/if}
			</button>
		</div>
	{/if}
</form>

{#if hoursDay !== null}
	{@const range = rangeForSlots(slots[hoursDay] ?? [])}
	<TimeRangeDialog
		dayName={weekdayNames[hoursDay]}
		start={range?.start ?? 420}
		end={range?.end ?? 480}
		hasExisting={range !== null}
		gapLabel={hasGaps(slots[hoursDay] ?? []) ? rangeLabel(slots[hoursDay] ?? []) : null}
		onapply={applyHours}
		oncancel={() => (hoursDay = null)}
	/>
{/if}

{#if removeIndex !== null}
	{@const doomed = fields[removeIndex]}
	<ConfirmDialog
		title="Quitar campo"
		message={`«${doomed?.label ?? ''}» dejará de pedirse en el formulario cuando publiques los cambios.`}
		cancelLabel="Conservar campo"
		confirmLabel="Quitar campo"
		danger
		oncancel={() => (removeIndex = null)}
		onconfirm={() => {
			const target = removeIndex;
			removeIndex = null;
			if (target !== null) fields = fields.filter((_, position) => position !== target);
		}}
	/>
{/if}

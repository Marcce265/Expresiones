<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import LeafletMap from '#lib/components/checkout/LeafletMap.svelte';
	import { fieldIcon, type CheckoutField } from '#lib/checkout/fields.ts';
	import { parseSettings } from '#lib/catalog/settings.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { applySchedule, hourlySlots, rangeForSlots, rangeLabel, scheduleFormFrom, slotsForNewPickupDay, validateRange, weekdayNames, weekdays } from '../schedule.ts';
	import {
		applyCart, checkoutFieldMax, initialCheckoutFields, isEssentialField, moveField, pickupFormFrom, pickupPreview, scopeLabels, validateAppliedField, validateCartForm
	} from '../settings.ts';
	import CheckoutFieldEditor from './CheckoutFieldEditor.svelte';
	import Field from './Field.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';
	import TimeRangeDialog from './TimeRangeDialog.svelte';

	type Mutate = (data: Record<string, unknown>) => Record<string, unknown>;
	interface Props {
		/** `site_settings.data` y `availability.data` vigentes al abrir. */
		settings: Record<string, unknown>;
		availability: Record<string, unknown>;
		onsavesettings: (mutate: Mutate) => Promise<void>;
		onsaveavailability: (mutate: Mutate) => Promise<void>;
	}
	let { settings, availability, onsavesettings, onsaveavailability }: Props = $props();

	// svelte-ignore state_referenced_locally
	const parsed = parseSettings(settings as never);
	let pickup = $state(pickupFormFrom(parsed));
	let fields = $state<CheckoutField[]>(initialCheckoutFields(parsed.checkoutFields));
	// svelte-ignore state_referenced_locally
	const schedule = scheduleFormFrom(availability);
	let pickupDays = $state<number[]>(schedule.pickupDays);
	let shalomDays = $state<number[]>(schedule.shalomDays);
	let slots = $state<Record<number, string[]>>(schedule.slotsByWeekday);
	let editorIndex = $state<number | null>(null);
	let hoursDay = $state<number | null>(null);
	let addressError = $state<string | null>(null);
	let saving = $state(false);
	let width = $state(0);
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
		const problem = validateAppliedField(fields, index, result);
		if (problem) return void notices.show(problem, { tone: 'error' });
		if (index === null) fields = [...fields, result];
		else fields = fields.map((item, position) => (position === index ? result : item));
		editorIndex = null;
	}

	function applyHours(start: number, end: number) {
		const day = hoursDay;
		hoursDay = null;
		if (day === null) return;
		const problem = validateRange(start, end);
		if (problem) return void notices.show(problem, { tone: 'error' });
		slots[day] = hourlySlots(start, end);
	}

	async function save() {
		if (saving) return;
		const verdict = validateCartForm({ address: pickup.address, editingField: editorIndex !== null, pickupDays, shalomDays, slotsByWeekday: slots, fields });
		addressError = verdict.address ?? null;
		if (verdict.address) return;
		if (verdict.notice) return void notices.show(verdict.notice, { tone: 'error' });
		saving = true;
		const form = { pickupDays: [...pickupDays], shalomDays: [...shalomDays], slotsByWeekday: $state.snapshot(slots) as Record<number, string[]> };
		const results = await Promise.allSettled([
			onsavesettings((data) => applyCart(data, pickup, fields)),
			onsaveavailability((data) => applySchedule(data, form))
		]);
		saving = false;
		const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
		if (failed) notices.show(`No se pudo guardar: ${failed.reason instanceof Error ? failed.reason.message : failed.reason}`, { tone: 'error' });
		else notices.show('Entrega, días y formulario actualizados.');
	}

	const chipClass = (selected: boolean) => [
		'min-h-[34px] rounded-pill border px-4 text-label-lg font-semibold',
		selected ? 'border-ink bg-ink text-white' : 'border-border bg-surface text-ink'
	];
	const iconCircle = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft';
</script>

{#snippet dayPicker(icon: 'storefront_outlined' | 'local_shipping_outlined', title: string, selected: number[], onchange: (day: number, enabled: boolean) => void, testid: string)}
	<div data-testid={testid}>
		<div class="flex items-center gap-[10px]">
			<Icon name={icon} size={21} />
			<p class="min-w-0 flex-1 text-label-lg">{title}</p>
		</div>
		<div class="mt-3 flex flex-wrap gap-2">
			{#each weekdays as day (day)}
				<button type="button" aria-pressed={selected.includes(day)} class={chipClass(selected.includes(day))} onclick={() => onchange(day, !selected.includes(day))}>{weekdayNames[day]}</button>
			{/each}
		</div>
	</div>
{/snippet}

<form
	novalidate
	bind:clientWidth={width}
	class="mx-auto max-w-[1280px] px-6 pt-[26px] pb-24"
	data-testid="admin-cart"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<SectionIntro eyebrow="Carrito y coordinación" title="Entrega y formulario" description="Configura los datos que solicitarás, la ubicación del recojo y las fechas disponibles para cada forma de entrega." />
	<div class={['mt-[18px]', twoColumns ? 'flex items-start gap-[18px]' : 'flex flex-col gap-[18px]']}>
		<section class={['rounded-card border border-border bg-surface p-5', twoColumns ? 'min-w-0 flex-[7]' : '']}>
			<div class="flex items-center gap-3">
				<span class={iconCircle}><Icon name="storefront_outlined" size={24} /></span>
				<div class="min-w-0">
					<h2 class="text-title-lg">Recojo en Huancayo</h2>
					<p class="text-body-sm text-muted">Esta ubicación aparecerá dentro del formulario.</p>
				</div>
			</div>
			<div class="mt-[18px]">
				<Field label="Dirección del local" placeholder="Pje. Porvenir 149, Huancayo 12001" multiline rows={2} bind:value={pickup.address} error={addressError} testid="pickup-address" oninput={() => (addressError = null)} />
			</div>
			<div class="mt-[14px]">
				<LeafletMap mode="pickup" height={280} store={{ name: preview.name, address: preview.address, latitude: preview.latitude, longitude: preview.longitude }} />
			</div>
		</section>

		<section class={['rounded-card border border-border bg-surface p-5', twoColumns ? 'min-w-0 flex-[4]' : '']} data-testid="delivery-days">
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
				<p class="mt-[5px] text-body-sm text-muted">Configura desde qué hora hasta qué hora atiendes cada día.</p>
				<div class="mt-3">
					{#if sortedPickup.length === 0}
						<p class="text-body-sm text-muted">Selecciona primero los días de recojo.</p>
					{:else}
						{#each sortedPickup as day (day)}
							<div class="mb-2 flex items-center rounded-[14px] border border-border py-2 pr-2 pl-3" data-testid="pickup-hours-row">
								<p class="min-w-0 flex-1 text-label-lg">{weekdayNames[day]}</p>
								<button type="button" class="flex min-h-12 items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" data-testid="pickup-hours-{day}" onclick={() => (hoursDay = day)}>
									<Icon name="schedule_outlined" size={18} />{rangeLabel(slots[day] ?? [])}
								</button>
							</div>
						{/each}
					{/if}
				</div>
			</div>
			<hr class="my-8 border-border" />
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
		<div class="mt-2">
			{#if editorIndex !== null}
				{#key editorIndex}
					<CheckoutFieldEditor initial={editorIndex < 0 ? null : fields[editorIndex]} onapply={applyField} oncancel={() => (editorIndex = null)} />
				{/key}
			{:else if fields.length === 0}
				<div class="rounded-[16px] border border-border bg-canvas px-[18px] py-[26px] text-center text-body-lg">Pulsa el lápiz para agregar otra pregunta al formulario.</div>
			{:else}
				<div class="flex flex-wrap gap-3">
					{#each fields as item, index (item.id)}
						<div class={['mt-[10px] w-full max-w-[320px] rounded-[14px] border border-border py-[10px] pr-2 pl-[14px]', item.enabled ? 'bg-surface' : 'bg-canvas']} data-testid="checkout-field">
							<div class="flex items-center">
								<span class="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name={fieldIcon(item.icon)} size={20} /></span>
								<div class="mx-[10px] min-w-0 flex-1">
									<p class="truncate text-title-sm">{item.label}</p>
									<p class="truncate text-body-sm text-muted">{[scopeLabels[item.scope], 'Obligatorio', item.multiline ? 'Respuesta larga' : 'Respuesta corta'].join(' · ')}</p>
								</div>
								<button
									type="button"
									role="switch"
									aria-checked={item.enabled}
									aria-label="Mostrar {item.label}"
									class={['relative h-8 w-[52px] shrink-0 rounded-full border-2 transition-colors duration-150', item.enabled ? 'border-rose bg-rose' : 'border-border bg-border']}
									onclick={() => (fields[index] = { ...item, enabled: !item.enabled })}
								>
									<span class={['absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-150', item.enabled ? 'left-[22px] h-6 w-6 bg-white' : 'left-1.5 h-4 w-4 bg-muted']}></span>
								</button>
							</div>
							{#if item.hint !== ''}<p class="mt-2 truncate text-body-sm text-muted">{item.hint}</p>{/if}
							<div class="mt-1 flex justify-end">
								<button type="button" class="flex h-9 w-9 items-center justify-center disabled:opacity-30" title="Subir" aria-label="Subir {item.label}" disabled={index === 0} onclick={() => (fields = moveField(fields, index, -1))}><Icon name="keyboard_arrow_up_rounded" size={24} /></button>
								<button type="button" class="flex h-9 w-9 items-center justify-center disabled:opacity-30" title="Bajar" aria-label="Bajar {item.label}" disabled={index === fields.length - 1} onclick={() => (fields = moveField(fields, index, 1))}><Icon name="keyboard_arrow_down_rounded" size={24} /></button>
								<button type="button" class="flex h-9 w-9 items-center justify-center" title="Editar campo" aria-label="Editar {item.label}" onclick={() => (editorIndex = index)}><Icon name="edit_outlined" size={24} /></button>
								{#if !isEssentialField(item)}
									<button type="button" class="flex h-9 w-9 items-center justify-center text-error" title="Quitar campo" aria-label="Quitar {item.label}" onclick={() => (fields = fields.filter((_, position) => position !== index))}><Icon name="delete_outline_rounded" size={24} /></button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</section>

	<div class="mt-5 flex justify-end">
		<button type="submit" class="btn-filled disabled:bg-border disabled:text-muted" disabled={saving} data-testid="cart-publish">
			{#if saving}<Spinner light />{:else}<Icon name="cloud_upload_outlined" size={24} />{/if}Publicar cambios
		</button>
	</div>
</form>

{#if hoursDay !== null}
	{@const range = rangeForSlots(slots[hoursDay] ?? [])}
	<TimeRangeDialog dayName={weekdayNames[hoursDay]} start={range?.start ?? 420} end={range?.end ?? 480} onapply={applyHours} oncancel={() => (hoursDay = null)} />
{/if}

<script lang="ts">
	import EeIcon from './ee/EeIcon.svelte';
	import ModuleHeader from './ee/ModuleHeader.svelte';
	import { humanError } from '../errors.ts';
	import { notify } from '../notify.ts';
	import { amount, parseDecimal } from '../form.ts';
	import { shalomDeliveryHours } from '#lib/domain/capacity.ts';
	import { shalomCostFrom, type ShalomCost } from '#lib/domain/shipping.ts';
	import { deliveryViewFrom, nextShift, setClosure, setShalomCost, setShifts, storeToday, toggleWeekday, validateShalomCost, validateShifts, type Closure, type Shift } from '../schedule.ts';

	type Mutate = (data: Record<string, unknown>) => Record<string, unknown>;
	interface Props {
		/** `availability.data` vigente. */
		availability: Record<string, unknown>;
		/** Guarda con control de versión y devuelve cuando la fila nueva ya llegó. */
		onsave: (mutate: Mutate) => Promise<void>;
		/** Vuelve a leer la fila (tras un error o un cambio de otra persona). */
		onrefresh: () => Promise<void>;
	}
	let { availability, onsave, onrefresh }: Props = $props();

	const names = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
	/** Lo que se ve: lo guardado más el cambio que se está enviando (respuesta inmediata). */
	let pending = $state<Mutate[]>([]);
	const current = $derived(pending.reduce((data, mutate) => safe(mutate, data), availability));
	const view = $derived(deliveryViewFrom(current));
	const cost = $derived(shalomCostFrom(current));

	function safe(mutate: Mutate, data: Record<string, unknown>) {
		try {
			return mutate(data);
		} catch {
			return data;
		}
	}

	let queue: Promise<void> = Promise.resolve();
	/** Guarda cada cambio al momento, de uno en uno; si falla, lo deshace y lo dice (nunca un éxito falso). */
	function commit(mutate: Mutate, done: string) {
		pending = [...pending, mutate];
		queue = queue.then(async () => {
			try {
				await onsave(mutate);
				notify.success(done);
			} catch (caught) {
				notify.error(`No se guardó el cambio. ${humanError(caught, 'guardar las entregas')}`, {
					label: 'Recargar',
					run: () => void onrefresh()
				});
			} finally {
				pending = pending.filter((item) => item !== mutate);
			}
		});
	}

	function toggleDay(kind: 'pickup' | 'shalom', day: number) {
		const list = kind === 'pickup' ? view.pickup : view.shalom;
		const removing = list.includes(day);
		const last = removing && list.length === 1;
		commit(
			(data) => toggleWeekday(data, kind, day),
			last ? (kind === 'pickup' ? 'Sin días de recojo: la tienda no ofrecerá recojo' : 'Sin días de envío: la tienda no ofrecerá Shalom') : 'Días actualizados'
		);
	}

	// ── Turnos de atención ──
	/** «Horario distinto por día»: se abre solo si ya hay días con turnos diferentes. */
	let perDay = $state<boolean | null>(null);
	const byDay = $derived(perDay ?? !view.uniform);

	/** Guarda los turnos de unos días tras validarlos; si no son válidos, avisa y no guarda. */
	function saveShifts(days: number[] | 'all', shifts: Shift[], input?: HTMLInputElement, previous?: string) {
		const problem = validateShifts(shifts);
		if (problem) {
			if (input && previous !== undefined) input.value = previous;
			notify.error(problem);
			return;
		}
		commit((data) => setShifts(data, days, shifts), 'Horario actualizado');
	}
	function changeTime(days: number[] | 'all', shifts: Shift[], index: number, field: 'from' | 'to', input: HTMLInputElement) {
		const previous = shifts[index][field];
		if (!input.value) {
			input.value = previous;
			notify.error('Completa las horas de cada turno.');
			return;
		}
		const next = shifts.map((shift, position) => (position === index ? { ...shift, [field]: input.value } : shift));
		saveShifts(days, next, input, previous);
	}
	function addShift(days: number[] | 'all', shifts: Shift[]) {
		const proposal = nextShift(shifts);
		if (!proposal) return void notify.error('No queda tiempo en el día para otro turno.');
		saveShifts(days, [...shifts, proposal]);
	}
	function removeShift(days: number[] | 'all', shifts: Shift[], index: number) {
		saveShifts(
			days,
			shifts.filter((_, position) => position !== index)
		);
	}
	function sameForAll() {
		perDay = false;
		if (!view.uniform && view.pickup.length) saveShifts('all', view.shifts[view.pickup[0]]);
	}

	// ── Transporte de Shalom ──
	const shown = (field: keyof ShalomCost) => (field === 'bulkFrom' ? String(cost.bulkFrom) : amount(cost[field] / 100));
	function changeCost(field: keyof ShalomCost, input: HTMLInputElement) {
		const typed = parseDecimal(input.value);
		const value = typed === null ? NaN : field === 'bulkFrom' ? typed : Math.round(typed * 100);
		const problem = validateShalomCost({ ...cost, [field]: value });
		if (problem || value === cost[field]) {
			input.value = shown(field);
			if (problem) notify.error(problem);
			return;
		}
		commit((data) => setShalomCost(data, { [field]: value }), 'Transporte actualizado');
	}

	// ── Calendario de cierres ──
	const today = storeToday();
	let year = $state(today.year);
	let month = $state(today.month);
	const monthLabel = $derived(
		new Date(year, month, 1).toLocaleString('es-PE', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
	);
	const offset = $derived((new Date(year, month, 1).getDay() + 6) % 7);
	const last = $derived(new Date(year, month + 1, 0).getDate());
	const prefix = $derived(`${year}-${String(month + 1).padStart(2, '0')}-`);
	const inMonth = $derived(Object.keys(view.closures).filter((date) => date.startsWith(prefix)).sort());
	let selected = $state<string | null>(null);
	function shift(delta: number) {
		const next = new Date(year, month + delta, 1);
		year = next.getFullYear();
		month = next.getMonth();
		selected = null;
	}
	const closureLabels: Record<Closure | 'open', string> = { open: 'Abierto', pickup: 'Sin recojo', shalom: 'Sin Shalom', all: 'Cerrado' };
	const closureOptions: (Closure | 'open')[] = ['open', 'pickup', 'shalom', 'all'];
	function longDate(iso: string) {
		const [y, m, d] = iso.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
	}
	function choose(date: string, closure: Closure | 'open') {
		if ((view.closures[date] ?? 'open') === closure) return;
		commit((data) => setClosure(data, date, closure), 'Calendario actualizado');
	}
	const summary = $derived(
		inMonth.length
			? inMonth.map((date) => `${Number(date.slice(-2))} ${view.closures[date] === 'all' ? 'cerrado' : view.closures[date] === 'pickup' ? 'sin recojo' : 'sin Shalom'}`).join(' · ')
			: 'Sin cierres este mes.'
	);
</script>

{#snippet days(kind: 'pickup' | 'shalom')}
	{@const list = kind === 'pickup' ? view.pickup : view.shalom}
	<div class="days" data-testid="days-{kind}">
		{#each names as name, index (name)}
			<button type="button" aria-label="{name} de {kind === 'pickup' ? 'recojo' : 'envío'}" aria-pressed={list.includes(index + 1)} onclick={() => toggleDay(kind, index + 1)}>{name[0]}</button>
		{/each}
	</div>
{/snippet}

{#snippet shiftRows(target: number[] | 'all', shifts: Shift[], label: string)}
	{#each shifts as item, index (index)}
		<div class="times shift" data-testid="shift">
			De <input class="field" type="time" aria-label="Inicio del turno {index + 1}{label}" value={item.from} data-testid={index === 0 && target === 'all' ? 'pickup-from' : undefined} onchange={(event) => changeTime(target, shifts, index, 'from', event.currentTarget)} />
			a <input class="field" type="time" aria-label="Fin del turno {index + 1}{label}" value={item.to} data-testid={index === 0 && target === 'all' ? 'pickup-to' : undefined} onchange={(event) => changeTime(target, shifts, index, 'to', event.currentTarget)} />
			{#if shifts.length > 1}
				<button type="button" class="tiny" aria-label="Quitar el turno {index + 1}{label}" title="Quitar turno" data-testid="shift-remove" onclick={() => removeShift(target, shifts, index)}><EeIcon name="trash" /></button>
			{/if}
		</div>
	{/each}
	{#if shifts.length < 3}
		<button type="button" class="quiet add-shift" data-testid="shift-add" onclick={() => addShift(target, shifts)}><EeIcon name="plus" />Agregar turno{label ? ` (${label.slice(3)})` : ''}</button>
	{/if}
{/snippet}

{#snippet soles(field: 'cents' | 'bulkCents', label: string)}
	<div class="money"><span aria-hidden="true">S/</span><input class="field" inputmode="decimal" autocomplete="off" aria-label={label} value={shown(field)} data-testid="cost-{field}" onchange={(event) => changeCost(field, event.currentTarget)} /></div>
{/snippet}

<div data-testid="admin-delivery">
	<ModuleHeader kicker="Días, horarios y cierres" title="Entregas" />
	<div class="stack delivery-stack">
		<div class="block">
			<div class="row"><h3>Recojo en la tienda</h3><span class="kicker">Huancayo</span></div>
			{@render days('pickup')}
			{#if view.pickup.length === 0}
				<p class="caption" data-testid="pickup-off">Sin días de recojo: la tienda no ofrece recojo. Marca un día para volver a atender.</p>
			{:else}
				<div class="row hours-head">
					<b class="section-title">Horario de atención</b>
					<button type="button" class="quiet" data-testid="hours-mode" onclick={() => (byDay ? sameForAll() : (perDay = true))}
						>{byDay ? 'Mismo horario todos los días' : 'Horario distinto por día'}</button
					>
				</div>
				{#if byDay}
					{#each view.pickup as day (day)}
						<div class="day-hours" data-testid="day-hours">
							<b>{names[day - 1]}</b>
							{@render shiftRows([day], view.shifts[day], ` · ${names[day - 1]}`)}
						</div>
					{/each}
				{:else}
					{@render shiftRows('all', view.common, '')}
				{/if}
				<p class="caption">¿Almuerzas a mediodía? Agrega un segundo turno: por ejemplo, de 9:00 a 13:00 y de 15:00 a 19:00.</p>
			{/if}
		</div>
		<div class="block">
			<div class="row"><h3>Envío por Shalom</h3><span class="kicker">Agencias</span></div>
			{@render days('shalom')}
			<p class="caption shalom-hours" data-testid="shalom-hours">
				{#if view.shalom.length}Entrega en agencia los días marcados, {shalomDeliveryHours.label}{:else}Sin días de envío: la tienda no ofrece Shalom. Marca un día para volver a enviar.{/if}
			</p>
			{#if view.shalom.length}
				<div class="cost" data-testid="shalom-cost">
					<b class="section-title">Transporte y embalaje</b>
					<div class="cost-row">
						<span>Hasta {cost.bulkFrom - 1} {cost.bulkFrom === 2 ? 'unidad' : 'unidades'}</span>
						{@render soles('cents', 'Transporte de un pedido corriente, en soles')}
					</div>
					<div class="cost-row">
						<span class="from">
							Desde <input class="field" inputmode="numeric" autocomplete="off" aria-label="Unidades desde las que cambia el transporte" value={shown('bulkFrom')} data-testid="cost-from" onchange={(event) => changeCost('bulkFrom', event.currentTarget)} /> unidades
						</span>
						{@render soles('bulkCents', 'Transporte de un pedido grande, en soles')}
					</div>
					<p class="caption">Se suma al pedido cuando el cliente elige Shalom. Si pones 0, sale gratis. Se cuenta todo lo que lleva: cada paquete o rollo es 1.</p>
				</div>
			{/if}
		</div>
		<div class="block">
			<div class="row">
				<h3>Cerrar días</h3>
				<div class="cal-head">
					<button type="button" class="tiny" aria-label="Mes anterior" title="Mes anterior" onclick={() => shift(-1)}><EeIcon name="left" /></button>
					<b data-testid="calendar-month">{monthLabel}</b>
					<button type="button" class="tiny" aria-label="Mes siguiente" title="Mes siguiente" onclick={() => shift(1)}><EeIcon name="right" /></button>
				</div>
			</div>
			<p class="caption">Toca una fecha y elige: cerrado todo el día, sin recojo o sin Shalom (vacaciones, feriados o días sin envío).</p>
			<div class="calendar" data-testid="calendar">
				{#each names as name (name)}<b>{name[0]}</b>{/each}
				{#each { length: offset } as _, index (index)}<span></span>{/each}
				{#each { length: last } as _, index (index)}
					{@const iso = prefix + String(index + 1).padStart(2, '0')}
					{@const state = view.closures[iso]}
					<button
						type="button"
						class:today={year === today.year && month === today.month && index + 1 === today.day}
						class:partial={state === 'pickup' || state === 'shalom'}
						class:selected={selected === iso}
						data-date={iso}
						aria-label="{index + 1} de {monthLabel}{state ? ` · ${closureLabels[state].toLowerCase()}` : ''}"
						aria-pressed={state === 'all'}
						aria-expanded={selected === iso}
						onclick={() => (selected = selected === iso ? null : iso)}>{index + 1}</button
					>
				{/each}
			</div>
			{#if selected}
				{@const current = view.closures[selected] ?? 'open'}
				<div class="closure" data-testid="closure-panel">
					<b>{longDate(selected)}</b>
					<div class="seg" role="group" aria-label="Qué se atiende el {longDate(selected)}">
						{#each closureOptions as option (option)}
							<button type="button" aria-pressed={current === option} data-closure={option} onclick={() => choose(selected!, option)}>{closureLabels[option]}</button>
						{/each}
					</div>
				</div>
			{/if}
			<p class="caption" data-testid="calendar-summary">{summary}</p>
		</div>
		<p class="caption">Los cambios se guardan al momento en la tienda.</p>
	</div>
</div>

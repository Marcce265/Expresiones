<script lang="ts">
	import EeIcon from './ee/EeIcon.svelte';
	import ModuleHeader from './ee/ModuleHeader.svelte';
	import { humanError } from '../errors.ts';
	import { notify } from '../notify.ts';
	import { deliveryViewFrom, setPickupHours, setShalomCutoff, storeToday, toggleClosedDate, toggleWeekday } from '../schedule.ts';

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
	const view = $derived(deliveryViewFrom(pending.reduce((data, mutate) => safe(mutate, data), availability)));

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
		// Sin ningún día la tienda vuelve a sus días por defecto: se pide dejar al menos uno.
		if (list.length === 1 && list[0] === day) {
			notify.error(`Deja al menos un día de ${kind === 'pickup' ? 'recojo' : 'envío'} marcado.`);
			return;
		}
		commit((data) => toggleWeekday(data, kind, day), 'Días actualizados');
	}

	function changeHours(field: 'from' | 'to', input: HTMLInputElement) {
		const from = field === 'from' ? input.value : view.from;
		const to = field === 'to' ? input.value : view.to;
		if (!input.value || from >= to) {
			input.value = view[field];
			notify.error('La hora de inicio debe ser anterior al cierre.');
			return;
		}
		commit((data) => setPickupHours(data, from, to), 'Horario actualizado');
	}

	function changeUntil(input: HTMLInputElement) {
		if (!input.value) {
			input.value = view.until;
			notify.error('Indica la hora límite de entrega en agencia.');
			return;
		}
		const value = input.value;
		commit((data) => setShalomCutoff(data, value), 'Horario actualizado');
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
	const marked = $derived(view.closed.filter((date) => date.startsWith(prefix)).map((date) => Number(date.slice(-2))));
	function shift(delta: number) {
		const next = new Date(year, month + delta, 1);
		year = next.getFullYear();
		month = next.getMonth();
	}
	function toggleDate(date: string) {
		commit((data) => toggleClosedDate(data, date), 'Calendario actualizado');
	}
</script>

{#snippet days(kind: 'pickup' | 'shalom')}
	{@const list = kind === 'pickup' ? view.pickup : view.shalom}
	<div class="days" data-testid="days-{kind}">
		{#each names as name, index (name)}
			<button type="button" aria-label="{name} de {kind === 'pickup' ? 'recojo' : 'envío'}" aria-pressed={list.includes(index + 1)} onclick={() => toggleDay(kind, index + 1)}>{name[0]}</button>
		{/each}
	</div>
{/snippet}

<div data-testid="admin-delivery">
	<ModuleHeader kicker="Días, horarios y cierres" title="Entregas" />
	<div class="stack delivery-stack">
		<div class="block">
			<div class="row"><h3>Recojo en la tienda</h3><span class="kicker">Huancayo</span></div>
			{@render days('pickup')}
			<div class="times">
				De <input class="field" type="time" aria-label="Inicio de recojo" value={view.from} data-testid="pickup-from" onchange={(event) => changeHours('from', event.currentTarget)} />
				a <input class="field" type="time" aria-label="Fin de recojo" value={view.to} data-testid="pickup-to" onchange={(event) => changeHours('to', event.currentTarget)} />
			</div>
		</div>
		<div class="block">
			<div class="row"><h3>Envío por Shalom</h3><span class="kicker">Agencias</span></div>
			{@render days('shalom')}
			<div class="times">
				Entrega en agencia hasta las <input class="field until" type="time" aria-label="Hora límite de envío" value={view.until} data-testid="shalom-until" onchange={(event) => changeUntil(event.currentTarget)} />
			</div>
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
			<p class="caption">Toca una fecha para marcar un cierre por vacaciones o feriado. Vuelve a tocarla para abrirla.</p>
			<div class="calendar" data-testid="calendar">
				{#each names as name (name)}<b>{name[0]}</b>{/each}
				{#each { length: offset } as _, index (index)}<span></span>{/each}
				{#each { length: last } as _, index (index)}
					{@const iso = prefix + String(index + 1).padStart(2, '0')}
					<button
						type="button"
						class:today={year === today.year && month === today.month && index + 1 === today.day}
						data-date={iso}
						aria-label="{index + 1} de {monthLabel}"
						aria-pressed={view.closed.includes(iso)}
						onclick={() => toggleDate(iso)}>{index + 1}</button
					>
				{/each}
			</div>
			<p class="caption" data-testid="calendar-summary">{marked.length ? `Días de cierre del mes · ${marked.join(', ')}` : 'Sin cierres adicionales este mes.'}</p>
		</div>
		<p class="caption">Los cambios se guardan al momento en la tienda.</p>
	</div>
</div>

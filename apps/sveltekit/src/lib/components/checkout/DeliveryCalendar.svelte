<script lang="ts">
	import Trazo from '#lib/components/Trazo.svelte';
	import type { CivilDate } from '#lib/domain/capacity.ts';
	import { civilDate, formatLongDate, formatMonthYear, monthGrid } from '#lib/checkout/schedule.ts';

	/** `_DeliveryCalendar`: un mes a la vez, solo las fechas habilitadas se pueden elegir. */
	interface Props {
		first: CivilDate;
		last: CivilDate;
		/** Mes que se muestra al abrir (la fecha elegida o la primera disponible). */
		initial: CivilDate;
		selected: CivilDate | null;
		today: CivilDate;
		isSelectable: (date: CivilDate) => boolean;
		onSelect: (date: CivilDate) => void;
	}
	let { first, last, initial, selected, today, isSelectable, onSelect }: Props = $props();

	const toMonth = (date: CivilDate): { year: number; month: number } => ({
		year: Number(date.slice(0, 4)),
		month: Number(date.slice(5, 7))
	});
	const index = (value: { year: number; month: number }): number => value.year * 12 + value.month - 1;

	// Se mantiene entre cambios de entrega: el padre vuelve a crear el calendario con `{#key}`.
	// svelte-ignore state_referenced_locally
	let shown = $state(toMonth(initial));

	const firstMonth = $derived(toMonth(first));
	const lastMonth = $derived(toMonth(last));
	const month = $derived.by(() => {
		const position = index(shown);
		if (position < index(firstMonth)) return firstMonth;
		if (position > index(lastMonth)) return lastMonth;
		return shown;
	});
	const canGoBack = $derived(index(month) > index(firstMonth));
	const canGoForward = $derived(index(month) < index(lastMonth));
	const grid = $derived(monthGrid(month.year, month.month));
	const rows = $derived(Math.floor((grid.offset + grid.days + 6) / 7));

	function shift(delta: number): void {
		const position = index(month) + delta;
		shown = { year: Math.floor(position / 12), month: (position % 12) + 1 };
	}
	function cell(row: number, column: number): { day: number; date: CivilDate } | null {
		const day = row * 7 + column - grid.offset + 1;
		if (day < 1 || day > grid.days) return null;
		return { day, date: civilDate(month.year, month.month, day) };
	}
	const weekdays = [
		['L', 'Lunes'],
		['M', 'Martes'],
		['M', 'Miércoles'],
		['J', 'Jueves'],
		['V', 'Viernes'],
		['S', 'Sábado'],
		['D', 'Domingo']
	] as const;
</script>

<div class="cal" data-testid="delivery-calendar">
	<div class="mes">
		<button type="button" aria-label="Mes anterior" title="Mes anterior" disabled={!canGoBack} onclick={() => shift(-1)}><Trazo name="izq" size={20} /></button>
		<p aria-live="polite" data-testid="calendar-month">{formatMonthYear(month.year, month.month)}</p>
		<button type="button" aria-label="Mes siguiente" title="Mes siguiente" disabled={!canGoForward} onclick={() => shift(1)}><Trazo name="der" size={20} /></button>
	</div>
	<div class="dias">
		{#each weekdays as [letter, name], position (position)}<abbr title={name}>{letter}</abbr>{/each}
	</div>
	<div class="dias num" role="group" aria-label="Calendario de fechas">
		{#each { length: rows * 7 } as _, position (position)}
			{@const item = cell(Math.floor(position / 7), position % 7)}
			{#if item}
				{@const enabled = item.date >= first && item.date <= last && isSelectable(item.date)}
				{@const isSelected = enabled && item.date === selected}
				<button
					type="button"
					class={[enabled && item.date === today && 'hoy']}
					disabled={!enabled}
					aria-label={formatLongDate(item.date)}
					aria-pressed={isSelected}
					data-date={item.date}
					onclick={() => onSelect(item.date)}
				>
					{item.day}
				</button>
			{:else}
				<span></span>
			{/if}
		{/each}
	</div>
</div>

<style>
	.cal {
		border: 1px solid var(--borde);
		border-radius: 24px;
		padding: 8px 10px 12px;
		background: #fff;
	}
	.mes {
		display: grid;
		grid-template-columns: 44px 1fr 44px;
		align-items: center;
		text-align: center;
	}
	.mes p::first-letter {
		text-transform: uppercase;
	}
	.mes button {
		display: grid;
		place-items: center;
		height: 44px;
		color: var(--vino);
		transition: transform 0.12s var(--sale);
	}
	.mes button:active {
		transform: scale(0.92);
	}
	.mes button:disabled {
		opacity: 0.25;
		transform: none;
	}
	.dias {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 4px;
	}
	abbr {
		padding: 4px 0;
		font-size: 14px;
		text-align: center;
		text-decoration: none;
		color: var(--suave);
	}
	.dias button {
		min-height: 42px;
		border-radius: 14px;
		background: var(--piel);
		font-weight: 800;
		transition:
			background-color 0.14s,
			color 0.14s;
	}
	.dias button:disabled {
		background: none;
		font-weight: 400;
		color: #77586080;
		cursor: default;
	}
	.dias .hoy {
		box-shadow: inset 0 0 0 1px var(--oro);
	}
	.dias [aria-pressed='true'] {
		background: var(--vino);
		color: #fff;
	}
	@media (hover: hover) {
		.dias button:not(:disabled, [aria-pressed='true']):hover {
			background: #f6cfd7;
		}
	}
</style>

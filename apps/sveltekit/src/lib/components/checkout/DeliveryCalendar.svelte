<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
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

<div class="surface-sunken rounded-[18px] p-3" data-testid="delivery-calendar">
	<div class="flex items-center">
		<button
			type="button"
			class="surface-relief flex h-11 w-11 items-center justify-center rounded-full text-rose transition-transform duration-[120ms] active:scale-95 disabled:text-muted disabled:opacity-45"
			aria-label="Mes anterior"
			title="Mes anterior"
			disabled={!canGoBack}
			onclick={() => shift(-1)}
		>
			<Icon name="chevron_left_rounded" size={24} />
		</button>
		<p class="flex-1 text-center text-title-sm font-bold first-letter:uppercase" aria-live="polite" data-testid="calendar-month">
			{formatMonthYear(month.year, month.month)}
		</p>
		<button
			type="button"
			class="surface-relief flex h-11 w-11 items-center justify-center rounded-full text-rose transition-transform duration-[120ms] active:scale-95 disabled:text-muted disabled:opacity-45"
			aria-label="Mes siguiente"
			title="Mes siguiente"
			disabled={!canGoForward}
			onclick={() => shift(1)}
		>
			<Icon name="chevron_right_rounded" size={24} />
		</button>
	</div>
	<div class="mt-3 grid grid-cols-7 gap-[6px]">
		{#each weekdays as [letter, name], position (position)}
			<span class="text-center text-label-sm font-bold text-muted" aria-label={name}>{letter}</span>
		{/each}
	</div>
	<div class="mt-2 grid grid-cols-7 gap-[6px]" role="group" aria-label="Calendario de fechas">
		{#each { length: rows * 7 } as _, position (position)}
			{@const item = cell(Math.floor(position / 7), position % 7)}
			{#if item}
				{@const enabled = item.date >= first && item.date <= last && isSelectable(item.date)}
				{@const isSelected = enabled && item.date === selected}
				{@const isToday = enabled && item.date === today}
				<button
					type="button"
					class={[
						'aspect-square w-full max-w-[45px] min-w-0 justify-self-center rounded-full text-body-md transition-colors duration-[140ms]',
						isSelected
							? 'bg-rose font-extrabold text-[#fefaf4] shadow-(--flotante)'
							: enabled
								? 'bg-[#f5ece5] text-ink hover:bg-pink-soft'
								: 'bg-transparent text-muted/50',
						isToday && !isSelected ? 'outline outline-1 outline-rose' : ''
					]}
					disabled={!enabled}
					aria-label={formatLongDate(item.date)}
					aria-pressed={isSelected}
					data-date={item.date}
					onclick={() => onSelect(item.date)}
				>
					{item.day}
				</button>
			{:else}
				<div></div>
			{/if}
		{/each}
	</div>
</div>

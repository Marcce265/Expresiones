<script lang="ts">
	import { formatMinutes, parseClock } from '../schedule.ts';

	interface Props {
		dayName: string;
		start: number;
		end: number;
		onapply: (start: number, end: number) => void;
		oncancel: () => void;
	}
	let { dayName, start, end, onapply, oncancel }: Props = $props();
	// svelte-ignore state_referenced_locally
	let from = $state(formatMinutes(start));
	// svelte-ignore state_referenced_locally
	let to = $state(formatMinutes(end));
	const inputClass = 'min-h-12 w-full rounded-input border border-border bg-surface px-4 text-[16px] focus:border-[1.4px] focus:border-rose focus:outline-none';
	function apply() {
		const a = parseClock(from);
		const b = parseClock(to);
		if (a !== null && b !== null) onapply(a, b);
	}
</script>

<div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-6" role="dialog" aria-modal="true" aria-label="Horario de atención · {dayName}">
	<form
		class="w-full max-w-[360px] rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(0,0,0,0.25)]"
		aria-label="Horario de atención · {dayName}"
		data-testid="time-range-dialog"
		onsubmit={(event) => {
			event.preventDefault();
			apply();
		}}
	>
		<h2 class="font-display text-headline-sm">Horario · {dayName}</h2>
		<label class="mt-4 block text-label-md text-muted">
			Hora de inicio
			<input type="time" class={[inputClass, 'mt-1 text-ink']} bind:value={from} required data-testid="time-start" />
		</label>
		<label class="mt-3 block text-label-md text-muted">
			Hora de fin
			<input type="time" class={[inputClass, 'mt-1 text-ink']} bind:value={to} required data-testid="time-end" />
		</label>
		<div class="mt-6 flex justify-end gap-2">
			<button type="button" class="min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={oncancel}>Cancelar</button>
			<button type="submit" class="btn-filled" data-testid="time-apply">Aceptar</button>
		</div>
	</form>
</div>

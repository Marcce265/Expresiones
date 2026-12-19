<script lang="ts">
	import { modal } from '../dialog.ts';
	import { discardCopy } from '../copy.ts';
	import { formatMinutes, parseClock, suggestedEnd, validateRange } from '../schedule.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';

	interface Props {
		dayName: string;
		start: number;
		end: number;
		/** Con horario previo el fin queda como estaba; sin él, sigue al inicio (+ 60 min). */
		hasExisting?: boolean;
		/** Texto de las franjas actuales cuando tienen pausas (p. ej. «09:00 – 13:00, 15:00 – 18:00»). */
		gapLabel?: string | null;
		onapply: (start: number, end: number) => void;
		oncancel: () => void;
	}
	let { dayName, start, end, hasExisting = true, gapLabel = null, onapply, oncancel }: Props = $props();
	// svelte-ignore state_referenced_locally
	const initialFrom = formatMinutes(start);
	// svelte-ignore state_referenced_locally
	const initialTo = formatMinutes(end);
	let from = $state(initialFrom);
	let to = $state(initialTo);
	let endTouched = false;
	let endError = $state<string | null>(null);
	let startError = $state<string | null>(null);
	let confirmGaps = $state(false);
	let askDiscard = $state(false);
	const id = `time-${Math.random().toString(36).slice(2, 9)}`;
	const changed = $derived(from !== initialFrom || to !== initialTo);
	const startMinutes = $derived(parseClock(from));
	const endMinutes = $derived(parseClock(to));

	function startChanged() {
		startError = null;
		endError = null;
		confirmGaps = false;
		if (hasExisting || endTouched) return;
		const minutes = parseClock(from);
		if (minutes !== null) to = formatMinutes(suggestedEnd(minutes));
	}
	function endChanged() {
		endTouched = true;
		endError = null;
		confirmGaps = false;
	}
	function safeClose() {
		if (changed) askDiscard = true;
		else oncancel();
	}
	const inputClass = 'min-h-12 w-full rounded-input border border-border bg-surface px-4 text-[16px] focus:border-[1.4px] focus:border-rose focus:outline-none';
	function apply() {
		const a = parseClock(from);
		const b = parseClock(to);
		startError = a === null ? 'Indica la hora de inicio.' : null;
		endError = b === null ? 'Indica la hora de fin.' : null;
		if (a === null || b === null) return;
		const problem = validateRange(a, b);
		if (problem) {
			endError = problem;
			return;
		}
		if (gapLabel !== null && !confirmGaps) {
			confirmGaps = true;
			return;
		}
		onapply(a, b);
	}
</script>

<div
	class="admin-backdrop fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 sm:p-6"
	role="presentation"
	onclick={(event) => {
		if (event.target === event.currentTarget) safeClose();
	}}
>
	<div
		class="admin-dialog max-h-[calc(100dvh-32px)] w-full max-w-[360px] overflow-y-auto rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(0,0,0,0.25)]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="{id}-title"
		data-testid="time-range-dialog"
		use:modal={{ onclose: safeClose }}
	>
		<form
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				apply();
			}}
		>
		<h2 id="{id}-title" class="font-display text-headline-sm">Horario · {dayName}</h2>
		<label class="mt-4 block text-label-md text-muted">
			Hora de inicio (24 h)
			<input
				type="time"
				class={[inputClass, 'mt-1 text-ink']}
				bind:value={from}
				data-autofocus
				data-testid="time-start"
				aria-invalid={startError !== null}
				aria-describedby={startError ? `${id}-start-error` : undefined}
				oninput={startChanged}
			/>
		</label>
		{#if startError}<p id="{id}-start-error" class="mt-1 text-[13px] text-error" role="alert" data-testid="time-start-error">{startError}</p>{/if}
		<label class="mt-3 block text-label-md text-muted">
			Hora de fin (24 h)
			<input
				type="time"
				class={[inputClass, 'mt-1 text-ink']}
				bind:value={to}
				data-testid="time-end"
				aria-invalid={endError !== null}
				aria-describedby={endError ? `${id}-end-error` : undefined}
				oninput={endChanged}
			/>
		</label>
		{#if endError}<p id="{id}-end-error" class="mt-1 text-[13px] text-error" role="alert" data-testid="time-end-error">{endError}</p>{/if}
		{#if startMinutes !== null && endMinutes !== null && endMinutes > startMinutes}
			<p class="mt-3 text-body-sm text-muted" data-testid="time-summary">Atiendes de {formatMinutes(startMinutes)} a {formatMinutes(endMinutes)}.</p>
		{/if}
		{#if confirmGaps && gapLabel !== null}
			<p class="mt-3 rounded-[12px] bg-pink-soft p-3 text-body-sm text-ink" role="alert" data-testid="time-gaps-warning">
				Este día tiene pausas ({gapLabel}). Si aceptas, se reemplazan por un solo horario continuo, sin pausas.
			</p>
		{/if}
		<div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
			<button type="button" class="min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={safeClose}>Cancelar</button>
			<button type="submit" class="btn-filled" data-testid="time-apply">{confirmGaps ? 'Reemplazar y aceptar' : 'Aceptar'}</button>
		</div>
		</form>
	</div>
</div>
{#if askDiscard}
	<ConfirmDialog
		title={discardCopy.title}
		message={discardCopy.message}
		cancelLabel={discardCopy.keep}
		confirmLabel={discardCopy.discard}
		danger
		oncancel={() => (askDiscard = false)}
		onconfirm={oncancel}
	/>
{/if}

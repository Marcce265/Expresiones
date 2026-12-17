<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		value: number;
		/** Cantidad escrita o saltos de 10 (el dueño decide si es válida). */
		onChange: (value: number) => void;
		onDecrease: (() => void) | null;
		onIncrease: (() => void) | null;
		compact?: boolean;
		label?: string;
	}
	let { value, onChange, onDecrease, onIncrease, compact = false, label = 'Cantidad' }: Props = $props();

	let text = $state('');
	let focused = $state(false);
	$effect(() => {
		if (!focused) text = String(value);
	});

	function commit(): void {
		focused = false;
		const entered = Number.parseInt(text, 10);
		if (Number.isInteger(entered) && entered >= 1 && entered <= 100000) onChange(entered);
		text = String(value);
	}

	// Mantener presionado cambia de 10 en 10 (500 ms, como `onLongPress`).
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let held = false;
	function startHold(step: () => void): void {
		held = false;
		clearTimeout(holdTimer);
		holdTimer = setTimeout(() => {
			held = true;
			step();
		}, 500);
	}
	function release(): void {
		clearTimeout(holdTimer);
	}
	function click(action: (() => void) | null): void {
		if (held) {
			held = false;
			return;
		}
		action?.();
	}
</script>

<div
	class={['flex items-center rounded-[14px] border border-border bg-surface', compact ? 'h-7' : 'h-12']}
	role="group"
	aria-label={label}
>
	<button
		type="button"
		class={['flex shrink-0 items-center justify-center rounded-[13px]', compact ? 'h-[26px] w-[26px]' : 'h-[46px] w-11', onDecrease ? 'text-ink' : 'cursor-default text-[#bdb9b1]']}
		aria-label="Reducir cantidad"
		title="Reducir cantidad. Mantén presionado para cambiar de 10 en 10."
		disabled={onDecrease === null}
		onpointerdown={() => startHold(() => onChange(value > 10 ? value - 10 : 1))}
		onpointerup={release}
		onpointerleave={release}
		onpointercancel={release}
		onclick={() => click(onDecrease)}
	>
		<Icon name="remove" size={compact ? 15 : 19} />
	</button>
	<input
		class="min-w-0 flex-1 bg-transparent p-0 text-center text-label-lg outline-none"
		inputmode="numeric"
		autocomplete="off"
		aria-label={label}
		bind:value={text}
		onfocus={() => (focused = true)}
		onblur={commit}
		oninput={() => (text = text.replace(/\D/g, ''))}
		onkeydown={(event) => {
			if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
		}}
	/>
	<button
		type="button"
		class={['flex shrink-0 items-center justify-center rounded-[13px]', compact ? 'h-[26px] w-[26px]' : 'h-[46px] w-11', onIncrease ? 'text-ink' : 'cursor-default text-[#bdb9b1]']}
		aria-label="Aumentar cantidad"
		title="Aumentar cantidad. Mantén presionado para cambiar de 10 en 10."
		disabled={onIncrease === null}
		onpointerdown={() => startHold(() => onChange(value + 10))}
		onpointerup={release}
		onpointerleave={release}
		onpointercancel={release}
		onclick={() => click(onIncrease)}
	>
		<Icon name="add" size={compact ? 15 : 19} />
	</button>
</div>

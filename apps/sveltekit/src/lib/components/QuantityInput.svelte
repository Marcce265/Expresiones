<script lang="ts">
	import Trazo from './Trazo.svelte';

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

<div class={['pasos', compact && 'chico']} role="group" aria-label={label}>
	<button
		type="button"
		aria-label="Reducir cantidad"
		title="Reducir cantidad. Mantén presionado para cambiar de 10 en 10."
		disabled={onDecrease === null}
		onpointerdown={() => startHold(() => onChange(value > 10 ? value - 10 : 1))}
		onpointerup={release}
		onpointerleave={release}
		onpointercancel={release}
		onclick={() => click(onDecrease)}
	>
		<Trazo name="menos" size={compact ? 18 : 20} />
	</button>
	<input
		class="num"
		inputmode="numeric"
		autocomplete="off"
		aria-label={label}
		bind:value={text}
		onfocus={(event) => {
			focused = true;
			event.currentTarget.select();
		}}
		onblur={commit}
		oninput={() => (text = text.replace(/\D/g, ''))}
		onkeydown={(event) => {
			if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
		}}
	/>
	<button
		type="button"
		aria-label="Aumentar cantidad"
		title="Aumentar cantidad. Mantén presionado para cambiar de 10 en 10."
		disabled={onIncrease === null}
		onpointerdown={() => startHold(() => onChange(value + 10))}
		onpointerup={release}
		onpointerleave={release}
		onpointercancel={release}
		onclick={() => click(onIncrease)}
	>
		<Trazo name="mas" size={compact ? 18 : 20} />
	</button>
</div>

<style>
	.pasos {
		display: grid;
		grid-template-columns: 46px 44px 46px;
		align-items: center;
		width: max-content;
		border-radius: 999px;
		background: var(--fondo);
	}
	button {
		border-radius: 50%;
		display: grid;
		place-items: center;
		height: 50px;
		user-select: none;
		-webkit-touch-callout: none;
		transition: transform 0.16s var(--sale);
	}
	button:active {
		transform: scale(0.92);
	}
	button:disabled {
		opacity: 0.3;
		cursor: default;
		transform: none;
	}
	input {
		width: 44px;
		height: 50px;
		padding: 0;
		background: none;
		outline: 0;
		font-weight: 800;
		text-align: center;
	}
	.pasos:has(input:focus) {
		box-shadow: 0 0 0 2px var(--vino);
	}
	.chico {
		grid-template-columns: 42px 40px 42px;
	}
	.chico button,
	.chico input {
		height: 42px;
	}
	.chico input {
		width: 40px;
	}
</style>

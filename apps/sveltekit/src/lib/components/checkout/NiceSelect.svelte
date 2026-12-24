<script lang="ts">
	import { tick } from 'svelte';
	import Trazo from '#lib/components/Trazo.svelte';

	/**
	 * Desplegable de la tienda con el estilo de la tienda, en lugar de la
	 * lista nativa del sistema. Patrón «select-only combobox» de WAI-ARIA: botón + lista de opciones,
	 * con teclado (flechas, Inicio/Fin, Enter/Espacio, Escape y búsqueda por letras).
	 */
	interface Props {
		label: string;
		value: string | null;
		options: readonly string[];
		placeholder?: string;
		/** Cómo se muestra cada opción (el valor no cambia). */
		format?: (value: string) => string;
		onchange: (value: string | null) => void;
	}
	let { label, value, options, placeholder = 'Elegir', format = (value) => value, onchange }: Props = $props();

	const uid = $props.id();
	let open = $state(false);
	let active = $state(-1);
	let root = $state<HTMLDivElement | null>(null);
	let list = $state<HTMLUListElement | null>(null);
	let button = $state<HTMLButtonElement | null>(null);
	let typed = '';
	let typedTimer: ReturnType<typeof setTimeout> | undefined;

	const enabled = $derived(options.length > 0);
	const current = $derived(value !== null && options.includes(value) ? value : null);

	async function show(index = options.indexOf(current ?? '')): Promise<void> {
		if (!enabled) return;
		open = true;
		active = index >= 0 ? index : 0;
		await tick();
		scrollToActive('center');
	}
	function hide(focusButton = true): void {
		open = false;
		if (focusButton) button?.focus();
	}
	function choose(index: number): void {
		const next = options[index];
		if (next === undefined) return;
		hide();
		if (next !== current) onchange(next);
	}
	function scrollToActive(block: ScrollLogicalPosition = 'nearest'): void {
		list?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block });
	}
	function move(index: number): void {
		active = Math.max(0, Math.min(options.length - 1, index));
		void tick().then(() => scrollToActive());
	}
	function typeAhead(key: string): void {
		clearTimeout(typedTimer);
		typed += key.toLowerCase();
		typedTimer = setTimeout(() => (typed = ''), 600);
		const start = open ? active + (typed.length === 1 ? 1 : 0) : 0;
		const ordered = [...options.slice(start), ...options.slice(0, start)];
		const found = ordered.find((option) => option.toLowerCase().startsWith(typed));
		if (found === undefined) return;
		const index = options.indexOf(found);
		if (open) move(index);
		else void show(index);
	}
	function onkeydown(event: KeyboardEvent): void {
		if (!enabled) return;
		const { key } = event;
		if (!open) {
			if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
				event.preventDefault();
				void show();
			} else if (key.length === 1 && /\S/.test(key)) typeAhead(key);
			return;
		}
		if (key === 'ArrowDown') move(active + 1);
		else if (key === 'ArrowUp') move(active - 1);
		else if (key === 'Home') move(0);
		else if (key === 'End') move(options.length - 1);
		else if (key === 'PageDown') move(active + 8);
		else if (key === 'PageUp') move(active - 8);
		else if (key === 'Enter' || key === ' ') choose(active);
		else if (key === 'Escape') hide();
		else if (key === 'Tab') {
			hide(false);
			return;
		} else if (key.length === 1 && /\S/.test(key)) typeAhead(key);
		else return;
		event.preventDefault();
	}
</script>

<svelte:document
	onpointerdown={(event) => {
		if (open && root && !root.contains(event.target as Node)) hide(false);
	}}
/>

<div class="nice relative min-w-0" bind:this={root}>
	<span class="etiqueta" id="{uid}-label">{label}</span>
	<button
		bind:this={button}
		type="button"
		role="combobox"
		class={['field', !enabled && 'off', open && 'open']}
		aria-labelledby="{uid}-label"
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls="{uid}-list"
		aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
		aria-disabled={!enabled}
		data-testid={`select-${label.toLowerCase()}`}
		onclick={() => (open ? hide() : void show())}
		{onkeydown}
	>
		<span class={['truncate', current === null && 'text-muted']}>{current === null ? placeholder : format(current)}</span>
		<span class="chev" aria-hidden="true"><Trazo name="abajo" size={18} /></span>
	</button>
	{#if open}
		<ul bind:this={list} id="{uid}-list" role="listbox" aria-labelledby="{uid}-label" class="menu" tabindex="-1">
			{#each options as option, index (option)}
				{@const selected = option === current}
				<!-- El teclado lo maneja el combobox (aria-activedescendant); el clic es para ratón y toque. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="{uid}-o{index}"
					role="option"
					aria-selected={selected}
					data-index={index}
					class={[index === active && 'active', selected && 'selected']}
					onpointermove={() => (active = index)}
					onclick={() => choose(index)}
				>
					<span class="truncate">{format(option)}</span>
					{#if selected}<Trazo name="ok" size={18} />{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.etiqueta {
		display: block;
		margin-bottom: 6px;
		font-weight: 700;
	}
	.field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		height: 50px;
		padding: 0 12px 0 16px;
		border: 1px solid var(--borde);
		border-radius: 16px;
		background: #fff;
		text-align: left;
		transition:
			border-color 160ms,
			box-shadow 160ms;
	}
	.field:focus-visible,
	.field.open {
		border-color: var(--vino);
		outline: 0;
		box-shadow: 0 0 0 1px var(--vino);
	}
	.field.off {
		background: none;
		border-color: var(--linea);
		cursor: default;
	}
	.chev {
		display: grid;
		place-items: center;
		color: var(--vino);
		transition: transform 180ms var(--sale);
	}
	.open .chev {
		transform: rotate(180deg);
	}
	.menu {
		position: absolute;
		z-index: 40;
		top: calc(100% + 6px);
		left: 0;
		min-width: 100%;
		width: max-content;
		max-width: min(320px, 82vw);
		max-height: min(300px, 46vh);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 6px;
		border-radius: 20px;
		background: #fff;
		box-shadow: 0 16px 36px #5a283338;
		transform-origin: top center;
		animation: abrir 170ms var(--sale);
		scrollbar-width: thin;
		scrollbar-color: var(--oro) transparent;
	}
	.menu li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 44px;
		padding: 0 12px;
		border-radius: 14px;
		cursor: pointer;
	}
	.menu li.active {
		background: var(--piel);
	}
	.menu li.selected {
		color: var(--vino);
		font-weight: 800;
	}
	@keyframes abrir {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.menu,
		.chev {
			animation: none;
			transition: none;
		}
	}
</style>

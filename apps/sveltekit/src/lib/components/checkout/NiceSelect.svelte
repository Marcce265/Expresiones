<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	/**
	 * Desplegable de la tienda con el estilo del HTML aprobado (crema con relieve), en lugar de la
	 * lista nativa del sistema. Patrón «select-only combobox» de WAI-ARIA: botón + lista de opciones,
	 * con teclado (flechas, Inicio/Fin, Enter/Espacio, Escape y búsqueda por letras).
	 */
	interface Props {
		label: string;
		value: string | null;
		options: readonly string[];
		placeholder?: string;
		onchange: (value: string | null) => void;
	}
	let { label, value, options, placeholder = 'Elegir', onchange }: Props = $props();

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
	<span class="block text-[13.5px] font-bold text-ink" id="{uid}-label">{label}</span>
	<button
		bind:this={button}
		type="button"
		role="combobox"
		class={['field mt-[6px]', !enabled && 'off', open && 'open']}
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
		<span class={['truncate', current === null && 'text-muted']}>{current ?? placeholder}</span>
		<span class="chev" aria-hidden="true"><Icon name="keyboard_arrow_down_rounded" size={22} /></span>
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
					<span class="truncate">{option}</span>
					{#if selected}<Icon name="check_rounded" size={18} />{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		height: 46px;
		padding: 0 10px 0 14px;
		border-radius: 14px;
		background: linear-gradient(155deg, #f8f2ea, #fcf8f2);
		box-shadow: var(--bajo);
		font-size: 14px;
		text-align: left;
		color: var(--color-ink);
		transition: box-shadow 160ms ease-out;
	}
	.field:focus-visible,
	.field.open {
		outline: 2px solid var(--color-rose);
		outline-offset: 1px;
	}
	.field.off {
		background: #f1e9e1;
		opacity: 0.7;
		cursor: default;
	}
	.chev {
		display: grid;
		place-items: center;
		color: var(--color-rose);
		transition: transform 180ms cubic-bezier(0.2, 0, 0, 1);
	}
	.open .chev {
		transform: rotate(180deg);
	}
	.menu {
		position: absolute;
		z-index: 40;
		left: 0;
		right: 0;
		top: calc(100% + 6px);
		max-height: min(300px, 46vh);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 6px;
		border-radius: 18px;
		background: linear-gradient(145deg, #fffbf4, #fcf8f2 47%, #faf4ec);
		box-shadow:
			0 12px 32px #6b322426,
			0 2px 6px #6b32241a,
			inset 0 1px 1px #fffcf6;
		transform-origin: top center;
		animation: abrir 170ms cubic-bezier(0.2, 0, 0, 1);
		scrollbar-width: thin;
		scrollbar-color: #e3c9c7 transparent;
	}
	.menu li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 42px;
		padding: 0 12px;
		border-radius: 12px;
		font-size: 14px;
		color: var(--color-ink);
		cursor: pointer;
		scroll-margin: 6px;
	}
	.menu li.active {
		background: #f7e4e599;
	}
	.menu li.selected {
		background: var(--color-pink-soft);
		color: var(--color-rose-deep);
		font-weight: 700;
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

<script lang="ts">
	interface Props {
		checked: boolean;
		label: string;
		description?: string;
		onchange: (value: boolean) => void;
		/** Muestra «Visible» / «Oculto» (u otros textos) junto al interruptor. */
		stateText?: { on: string; off: string };
		/** Sin título ni descripción: solo el interruptor (la etiqueta accesible sigue siendo `label`). */
		compact?: boolean;
		disabled?: boolean;
	}
	let { checked, label, description = '', onchange, stateText, compact = false, disabled = false }: Props = $props();

	const control = $derived(
		[
			'flex h-11 shrink-0 items-center gap-2 rounded-full disabled:opacity-60',
			stateText ? 'min-w-[44px] px-1' : 'min-w-[52px] justify-center'
		]
	);
</script>

<div class={['flex items-center gap-4 transition-colors', compact ? '' : 'py-2 hover:bg-pink-soft/40 focus-within:bg-pink-soft/40']}>
	{#if !compact}
		<div class="min-w-0 flex-1">
			<p class="text-[14px] leading-[1.4] font-semibold">{label}</p>
			{#if description !== ''}<p class="text-[12px] leading-[1.4] text-muted">{description}</p>{/if}
		</div>
	{/if}
	<button
		type="button"
		role="switch"
		aria-checked={checked}
		aria-label={label}
		{disabled}
		class={control}
		onclick={() => onchange(!checked)}
	>
		{#if stateText}<span class="min-w-[52px] text-right text-label-md text-muted">{checked ? stateText.on : stateText.off}</span>{/if}
		<span class={['relative block h-8 w-[52px] shrink-0 rounded-full border-2 transition-colors duration-150', checked ? 'border-rose bg-rose' : 'border-border bg-border']}>
			<span
				class={['absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-150', checked ? 'left-[22px] h-6 w-6 bg-white' : 'left-1.5 h-4 w-4 bg-muted']}
			></span>
		</span>
	</button>
</div>

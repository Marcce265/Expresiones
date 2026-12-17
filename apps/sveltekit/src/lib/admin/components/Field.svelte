<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		label: string;
		value: string;
		error?: string | null;
		placeholder?: string;
		type?: string;
		inputmode?: 'text' | 'numeric' | 'decimal' | 'email';
		multiline?: boolean;
		rows?: number;
		upper?: boolean;
		prefix?: string;
		icon?: IconName;
		maxlength?: number;
		autocomplete?: string;
		center?: boolean;
		large?: boolean;
		testid?: string;
		suffix?: Snippet;
		oninput?: () => void;
		onenter?: () => void;
		autofocus?: boolean;
	}
	let {
		label,
		value = $bindable(),
		error = null,
		placeholder = '',
		type = 'text',
		inputmode = 'text',
		multiline = false,
		rows = 3,
		upper = false,
		prefix = '',
		icon,
		maxlength,
		autocomplete = 'off',
		center = false,
		large = false,
		testid,
		suffix,
		oninput,
		onenter,
		autofocus = false
	}: Props = $props();

	/** `UppercaseTextInputFormatter`: mayúsculas al escribir sin mover el cursor. */
	function handleInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
		if (upper) {
			const start = el.selectionStart;
			const end = el.selectionEnd;
			const next = el.value.toUpperCase();
			if (next !== el.value) {
				el.value = next;
				el.setSelectionRange(start, end);
			}
		}
		value = el.value;
		oninput?.();
	}
	let focused = $state(false);
	const floated = $derived(focused || value !== '' || prefix !== '' || large);
	const border = $derived(error ? 'border-error' : 'border-border focus-within:border-rose');
</script>

<div class="min-w-0">
	<div class={['relative flex rounded-input border bg-surface', 'focus-within:border-[1.4px]', border]}>
		<span
			class={[
				'pointer-events-none absolute z-10 max-w-[calc(100%-24px)] truncate leading-[1.2] text-muted transition-all duration-100',
				floated ? '-top-[9px] left-3 bg-surface px-1 text-[12px]' : ['top-[17px] text-[15px]', icon ? 'left-12' : 'left-4']
			]}>{label}</span
		>
		{#if icon}
			<span class="flex w-12 shrink-0 items-center justify-center text-muted" aria-hidden="true"><Icon name={icon} size={20} /></span>
		{/if}
		{#if prefix}<span class="flex items-center pl-4 text-[16px] text-muted">{prefix}</span>{/if}
		{#if multiline}
			<textarea
				class="min-w-0 flex-1 resize-none bg-transparent px-4 py-[15px] text-[15px] leading-[22.5px] outline-none placeholder:text-muted/70"
				{rows}
				placeholder={floated ? placeholder : ''}
				{value}
				{maxlength}
				aria-label={label}
				data-testid={testid}
				onfocus={() => (focused = true)}
				onblur={() => (focused = false)}
				oninput={handleInput}
			></textarea>
		{:else}
			<!-- svelte-ignore a11y_autofocus -->
			<input
				{type}
				{inputmode}
				autocomplete={autocomplete as 'off'}
				placeholder={floated ? placeholder : ''}
				{value}
				{maxlength}
				{autofocus}
				onfocus={() => (focused = true)}
				onblur={() => (focused = false)}
				aria-label={label}
				aria-invalid={error ? 'true' : undefined}
				data-testid={testid}
				class={[
					'min-w-0 flex-1 bg-transparent py-[15px] leading-[22px] outline-none placeholder:text-muted/70',
					prefix ? 'pl-1' : icon ? 'pl-0' : 'pl-4',
					suffix ? 'pr-0' : 'pr-4',
					large ? 'text-[24px] font-bold tracking-[6px]' : 'text-[15px]',
					center ? 'text-center' : ''
				]}
				oninput={handleInput}
				onkeydown={(event) => {
					if (event.key === 'Enter') onenter?.();
				}}
			/>
		{/if}
		{#if suffix}{@render suffix()}{/if}
	</div>
	{#if error}<p class="mt-1 px-4 text-[12px] text-error">{error}</p>{/if}
</div>

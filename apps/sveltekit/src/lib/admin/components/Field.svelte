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
		/** Con valor, el campo multilínea crece con el texto hasta este número de líneas (`maxLines`). */
		maxRows?: number;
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
		/** Ayuda bajo el campo (se anuncia junto con la etiqueta). */
		help?: string;
		/** Solo dígitos (códigos de verificación, teléfonos): filtra lo escrito y lo pegado. */
		digits?: boolean;
		name?: string;
		/** Cuenta los caracteres cuando se acerca al límite (`maxlength`). */
		counter?: boolean;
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
		maxRows,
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
		autofocus = false,
		help = '',
		digits = false,
		name,
		counter = true
	}: Props = $props();

	const uid = `f-${Math.random().toString(36).slice(2, 9)}`;
	const describedBy = $derived(
		[error ? `${uid}-error` : '', help ? `${uid}-help` : ''].filter(Boolean).join(' ') || undefined
	);
	const showCounter = $derived(
		counter && !digits && maxlength !== undefined && (value ?? "").length >= Math.floor(maxlength * 0.8)
	);

	/** `UppercaseTextInputFormatter`: mayúsculas al escribir sin mover el cursor. */
	function handleInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
		if (digits) {
			const clean = el.value.replace(/\D+/g, '').slice(0, maxlength ?? undefined);
			if (clean !== el.value) el.value = clean;
		}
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
	let area: HTMLTextAreaElement | undefined = $state();
	$effect(() => {
		void value;
		if (!area || maxRows === undefined) return;
		const limit = maxRows * 22.5 + 30;
		area.style.height = 'auto';
		const needed = area.scrollHeight;
		area.style.height = `${Math.min(needed, limit)}px`;
		area.style.overflowY = needed > limit ? 'auto' : 'hidden';
	});
	let focused = $state(false);
	const floated = $derived(focused || value !== '' || prefix !== '' || large);
	const border = $derived(error ? 'border-error' : 'border-field-edge focus-within:border-rose');
</script>

<div class="min-w-0">
	<div class={['relative flex rounded-input border bg-surface', 'focus-within:border-[1.4px]', border]}>
		<span
			class={[
				'pointer-events-none absolute z-10 max-w-[calc(100%-24px)] truncate leading-[1.2] text-muted transition-all duration-100',
				floated ? '-top-[9px] left-3 bg-surface px-1 text-[12px]' : ['top-[17px] text-[16px]', icon ? 'left-12' : 'left-4']
			]}>{label}</span
		>
		{#if icon}
			<span class="flex w-12 shrink-0 items-center justify-center text-muted" aria-hidden="true"><Icon name={icon} size={20} /></span>
		{/if}
		{#if prefix}<span class="flex items-center pl-4 text-[16px] text-muted">{prefix}</span>{/if}
		{#if multiline}
			<textarea
				bind:this={area}
				class="min-w-0 flex-1 resize-none bg-transparent px-4 py-[15px] text-[16px] leading-[22.5px] outline-none placeholder:text-muted"
				{rows}
				placeholder={floated ? placeholder : ''}
				{value}
				{maxlength}
				{name}
				aria-label={label}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={describedBy}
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
				maxlength={digits ? undefined : maxlength}
				{name}
				{autofocus}
				onfocus={() => (focused = true)}
				onblur={() => (focused = false)}
				aria-label={label}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={describedBy}
				data-testid={testid}
				class={[
					'min-w-0 flex-1 bg-transparent py-[15px] leading-[22px] outline-none placeholder:text-muted',
					prefix ? 'pl-1' : icon ? 'pl-0' : 'pl-4',
					suffix ? 'pr-0' : 'pr-4',
					large ? 'text-[24px] font-bold tracking-[6px]' : 'text-[16px]',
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
	{#if error || help || showCounter}
		<div class="mt-1 flex items-start gap-3 px-4 text-[13px] leading-[1.4]">
			<div class="min-w-0 flex-1">
				{#if error}<p id="{uid}-error" class="font-medium text-error">{error}</p>{/if}
				{#if help}<p id="{uid}-help" class="text-muted">{help}</p>{/if}
			</div>
			{#if showCounter && maxlength !== undefined}
				<span
					class={['shrink-0 tabular-nums', value.length >= maxlength ? 'text-error' : 'text-muted']}
					aria-live="polite">{value.length}/{maxlength}</span
				>
			{/if}
		</div>
	{/if}
</div>

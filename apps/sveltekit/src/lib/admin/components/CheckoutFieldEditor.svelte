<script lang="ts">
	import { untrack } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { fieldIcon, type CheckoutField } from '#lib/checkout/fields.ts';
	import { iconOptions, inputTypeLabels, scopeLabels, requiredMessage } from '../settings.ts';
	import { modal } from '../dialog.ts';
	import { discardCopy } from '../copy.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Field from './Field.svelte';
	import Switch from './Switch.svelte';

	interface Props {
		initial: CheckoutField | null;
		onapply: (field: CheckoutField) => void;
		oncancel: () => void;
	}
	let { initial: initialProp, onapply, oncancel }: Props = $props();
	/** El campo en edición se fija al abrir el editor (el padre lo recrea con `{#key}`). */
	const initial = untrack(() => initialProp);

	let label = $state(initial?.label ?? '');
	let hint = $state(initial?.hint ?? '');
	let icon = $state(initial?.icon ?? 'edit');
	let scope = $state<CheckoutField['scope']>(initial?.scope ?? 'both');
	let inputType = $state<CheckoutField['inputType']>(initial?.inputType ?? 'any');
	let multiline = $state(initial?.multiline ?? false);
	let enabled = $state(initial?.enabled ?? true);
	let error = $state<string | null>(null);
	let askCancel = $state(false);
	let width = $state(0);

	const changed = $derived(
		initial === null
			? label !== '' || hint !== '' || icon !== 'edit' || scope !== 'both' || inputType !== 'any' || multiline || !enabled
			: label !== initial.label || hint !== initial.hint || icon !== initial.icon || scope !== initial.scope || inputType !== initial.inputType || multiline !== initial.multiline || enabled !== initial.enabled
	);

	const titleId = `field-editor-${Math.random().toString(36).slice(2, 9)}`;
	/** Cancelación segura: con cambios pregunta antes de descartar. */
	function safeCancel() {
		if (changed) askCancel = true;
		else oncancel();
	}

	function submit() {
		if (label.trim() === '') {
			error = requiredMessage;
			return;
		}
		onapply({
			id: initial?.id ?? `field_${Date.now()}${Math.floor(Math.random() * 1000)}`,
			label: label.trim(),
			icon,
			hint: hint.trim(),
			required: true,
			multiline,
			enabled,
			scope,
			inputType
		});
	}
	const chip = (selected: boolean) => [
		'flex min-h-11 items-center gap-1.5 rounded-pill border px-3 py-[5px] text-label-lg',
		selected ? 'border-rose bg-rose font-semibold text-white' : 'border-border bg-surface font-medium'
	];
</script>

<div
	bind:clientWidth={width}
	class="rounded-[16px] border border-border bg-pink-soft/[0.42] p-[18px]"
	data-testid="field-editor"
	role="dialog"
	aria-modal="true"
	aria-labelledby={titleId}
	use:modal={{ onclose: safeCancel }}
>
	<h3 id={titleId} class="text-title-md">{initial === null ? 'Agregar campo' : 'Editar campo'}</h3>
	<form
		novalidate
		class="mt-[14px]"
		onsubmit={(event) => {
			event.preventDefault();
			submit();
		}}
	>
		<div class="grid gap-3" style:grid-template-columns={width >= 760 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'}>
			<Field label="Nombre del campo" placeholder="Ej. DNI para la agencia" maxlength={60} autofocus bind:value={label} error={error} testid="field-label" oninput={() => (error = null)} />
			<Field label="Texto de ayuda (opcional)" maxlength={100} bind:value={hint} testid="field-hint" />
		</div>
		<p class="mt-3 text-label-lg">¿Dónde aparecerá?</p>
		<div class="mt-2 flex flex-wrap gap-2" role="group" aria-label="¿Dónde aparecerá?">
			{#each Object.entries(scopeLabels) as [key, text] (key)}
				<button type="button" class={chip(scope === key)} aria-pressed={scope === key} onclick={() => (scope = key as typeof scope)}>{text}</button>
			{/each}
		</div>
		<p class="mt-[14px] text-label-lg">Tipo de caracteres permitidos</p>
		<div class="mt-2 flex flex-wrap gap-2" role="group" aria-label="Tipo de caracteres permitidos">
			{#each Object.entries(inputTypeLabels) as [key, text] (key)}
				<button type="button" class={chip(inputType === key)} aria-pressed={inputType === key} onclick={() => (inputType = key as typeof inputType)}>{text}</button>
			{/each}
		</div>
		<p class="mt-[14px] text-label-lg">Icono del campo</p>
		<div class="mt-2 flex flex-wrap gap-2" role="group" aria-label="Icono del campo">
			{#each iconOptions as option (option.key)}
				<button type="button" title={option.label} class={chip(icon === option.key)} aria-pressed={icon === option.key} onclick={() => (icon = option.key)}>
					<Icon name={fieldIcon(option.key)} size={18} />{option.label}
				</button>
			{/each}
		</div>
		<div class="mt-2 flex flex-wrap gap-x-3">
			<div class="w-[245px]"><Switch checked={multiline} label="Respuesta larga" description="Cuadro de varias líneas." onchange={(value) => (multiline = value)} /></div>
			<div class="w-[180px]"><Switch checked={enabled} label="Visible" onchange={(value) => (enabled = value)} /></div>
		</div>
		<div class={['mt-2 flex gap-2', width < 320 ? '' : 'justify-end']}>
			<button type="button" class={['min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep', width < 320 ? 'flex-1' : '']} onclick={safeCancel}>Cancelar</button>
			<button type="submit" class={['btn-filled', width < 320 ? 'flex-1' : '']} data-testid="field-apply">Aplicar</button>
		</div>
	</form>
</div>
{#if askCancel}
	<ConfirmDialog title={discardCopy.title} message="Se descartará este campo y los cambios que no hayas aplicado." cancelLabel={discardCopy.keep} confirmLabel={discardCopy.discard} danger oncancel={() => (askCancel = false)} onconfirm={oncancel} />
{/if}

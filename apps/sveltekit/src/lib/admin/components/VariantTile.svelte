<script lang="ts">
	import { touchDrag } from '../touch-drag.ts';
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import Field from './Field.svelte';
	import StatusSelector from './StatusSelector.svelte';
	import type { VariantDraft } from '../types.ts';

	interface Props {
		draft: VariantDraft;
		imageUrl: string | null;
		uploading: boolean;
		error?: string | null;
		onpick: () => void;
		onremove: () => void;
		ondragstart: () => void;
		ondrop: () => void;
		ontouchdrop: (target: string) => void;
		/** Subir/bajar sin arrastrar (`-1` sube, `1` baja). */
		onmove?: (direction: -1 | 1) => void;
		canUp?: boolean;
		canDown?: boolean;
	}
	let { draft = $bindable(), imageUrl, uploading, error = null, onpick, onremove, ondragstart, ondrop, ontouchdrop, onmove, canUp = true, canDown = true }: Props = $props();
	let over = $state(false);
	// Un arrastre (ratón o dedo) no debe contar como toque que abre el selector de foto.
	let dragged = false;
	function pickFromPhoto() {
		if (dragged) {
			dragged = false;
			return;
		}
		if (!uploading) onpick();
	}
</script>

<div
	class={[
		'@container h-full rounded-[16px] border p-[10px]',
		over ? 'border-2 border-ink' : 'border-border',
		draft.active ? 'bg-surface' : 'bg-canvas'
	]}
	data-testid="variant-tile"
	data-slug={draft.slug}
	data-drop-id={draft.slug}
	role="group"
	ondragover={(event) => {
		event.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(event) => {
		event.preventDefault();
		over = false;
		ondrop();
	}}
>
	<div class="flex flex-col gap-3 @min-[560px]:flex-row @min-[560px]:gap-[14px]">
		<div class="flex flex-row-reverse items-center justify-between gap-2">
			<div class="flex items-center gap-1 @min-[560px]:flex-col">
				<button
					type="button"
					class="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white disabled:bg-ink/45"
					title="Cambiar foto"
					aria-label="Cambiar foto de {draft.name || 'la variante'}"
					disabled={uploading}
					onclick={onpick}
				>
					{#if uploading}<span class="inline-block h-[13px] w-[13px] animate-spin rounded-full border-2 border-white border-t-transparent"></span>{:else}<Icon name="photo_camera_rounded" size={20} />{/if}
				</button>
				<button
					type="button"
					class={['flex h-11 w-11 items-center justify-center rounded-full text-white', draft.active ? 'bg-ink' : 'bg-ink/[0.32]']}
					title={draft.active ? 'Ocultar del catálogo' : 'Mostrar en el catálogo'}
					aria-label={draft.active ? 'Ocultar del catálogo' : 'Mostrar en el catálogo'}
					onclick={() => (draft.active = !draft.active)}
				>
					<Icon name={draft.active ? 'visibility_rounded' : 'visibility_off_rounded'} size={20} />
				</button>
				<button
					type="button"
					class="flex h-11 w-11 items-center justify-center rounded-full border border-error/50 bg-white text-error"
					title="Quitar esta opción"
					aria-label="Quitar esta opción {draft.name}"
					onclick={onremove}
				>
					<Icon name="delete_outline_rounded" size={20} />
				</button>
				{#if onmove}
					<!-- Ordenar sin arrastrar (EDI-05): en celular el arrastre largo es incómodo con muchas variantes. -->
					<button
						type="button"
						class="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-ink disabled:opacity-35"
						title="Subir"
						aria-label="Subir {draft.name || 'esta opción'}"
						data-testid="variant-up"
						disabled={!canUp}
						onclick={() => onmove(-1)}
					>
						<Icon name="keyboard_arrow_up_rounded" size={22} />
					</button>
					<button
						type="button"
						class="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-ink disabled:opacity-35"
						title="Bajar"
						aria-label="Bajar {draft.name || 'esta opción'}"
						data-testid="variant-down"
						disabled={!canDown}
						onclick={() => onmove(1)}
					>
						<Icon name="keyboard_arrow_down_rounded" size={22} />
					</button>
				{/if}
			</div>
			<!-- La foto es solo el asa de arrastre: el teclado usa la cámara y los botones Subir/Bajar. -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div
				class="relative aspect-square w-20 shrink-0 cursor-grab overflow-hidden rounded-[14px] border border-border bg-canvas @min-[560px]:w-[112px] @min-[560px]:flex-none"
				draggable="true"
				use:touchDrag={{
					enabled: true,
					onstart: () => {
						dragged = true;
						ondragstart();
					},
					ondrop: ontouchdrop
				}}
				aria-hidden="true"
				title="Toca para cambiar la foto; arrástrala para cambiar el orden"
				data-testid="variant-photo"
				onpointerdown={() => (dragged = false)}
				onclick={pickFromPhoto}
				ondragstart={(event) => {
					dragged = true;
					event.dataTransfer?.setData('text/plain', draft.slug);
					ondragstart();
				}}
			>
				{#if imageUrl}
					<div class={['absolute inset-0', draft.active ? '' : 'opacity-55']}>
						<ProductVisual src={imageUrl} label={draft.name} />
					</div>
				{:else}
					<div class="absolute inset-0 flex items-center gap-1 @min-[560px]:flex-col justify-center">
						<span class="rounded-full border border-border bg-surface p-3 text-muted"><Icon name="add_a_photo_outlined" size={26} /></span>
					</div>
				{/if}
			</div>
		</div>
		<div class="flex min-w-0 flex-1 flex-col gap-[10px] pt-[2px]">
			<div class="grid grid-cols-1 gap-3 @min-[440px]:grid-cols-[minmax(0,1fr)_130px]">
				<Field label="Nombre *" placeholder="Ej. Verde militar" upper bind:value={draft.name} {error} testid="variant-name" />
				<Field label="Código / SKU" placeholder="Ej. XS-1" upper bind:value={draft.sku} testid="variant-sku" />
			</div>
			{#if !draft.active}
				<p class="flex items-center gap-1.5 text-label-lg text-muted" data-testid="variant-hidden">
					<Icon name="visibility_off_rounded" size={16} />Oculta en la tienda
				</p>
			{/if}
			<StatusSelector value={draft.status} onchange={(value) => (draft.status = value)} testid="variant-status" />
		</div>
	</div>
</div>

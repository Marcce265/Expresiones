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
	}
	let { draft = $bindable(), imageUrl, uploading, error = null, onpick, onremove, ondragstart, ondrop, ontouchdrop }: Props = $props();
	let over = $state(false);
</script>

<div
	class={['@container h-full rounded-[16px] border bg-surface p-[10px]', over ? 'border-2 border-ink' : 'border-border']}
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
		<div class="flex items-start gap-[10px]">
			<div class="flex flex-col items-center">
				<button
					type="button"
					class="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white disabled:bg-ink/45"
					title="Cambiar foto"
					aria-label="Cambiar foto de {draft.name || 'la variante'}"
					disabled={uploading}
					onclick={onpick}
				>
					{#if uploading}<span class="inline-block h-[13px] w-[13px] animate-spin rounded-full border-2 border-white border-t-transparent"></span>{:else}<Icon name="photo_camera_rounded" size={16} />{/if}
				</button>
				<button
					type="button"
					class={['mt-1.5 flex h-8 w-8 items-center justify-center rounded-full text-white', draft.active ? 'bg-ink' : 'bg-ink/[0.32]']}
					title={draft.active ? 'Ocultar del catálogo' : 'Mostrar en el catálogo'}
					aria-label={draft.active ? 'Ocultar del catálogo' : 'Mostrar en el catálogo'}
					aria-pressed={!draft.active}
					onclick={() => (draft.active = !draft.active)}
				>
					<Icon name={draft.active ? 'visibility_rounded' : 'visibility_off_rounded'} size={16} />
				</button>
				<button
					type="button"
					class="mt-[18px] flex h-8 w-8 items-center justify-center rounded-full border border-error/50 bg-white text-error"
					title="Quitar esta opción"
					aria-label="Quitar esta opción {draft.name}"
					onclick={onremove}
				>
					<Icon name="delete_outline_rounded" size={16} />
				</button>
			</div>
			<div
				class="relative aspect-square min-w-0 flex-1 cursor-grab overflow-hidden rounded-[14px] border border-border bg-canvas @min-[560px]:w-[250px] @min-[560px]:flex-none"
				draggable="true"
				use:touchDrag={{ enabled: true, onstart: ondragstart, ondrop: ontouchdrop }}
				role="img"
				aria-label="Foto de {draft.name || 'la variante'}; arrastra para cambiar el orden"
				title="Arrastra la foto para cambiar el orden"
				ondragstart={(event) => {
					event.dataTransfer?.setData('text/plain', draft.slug);
					ondragstart();
				}}
			>
				{#if imageUrl}
					<ProductVisual src={imageUrl} label={draft.name} />
				{:else}
					<div class="absolute inset-0 flex flex-col items-center justify-center">
						<span class="rounded-full border border-border bg-surface p-3 text-muted"><Icon name="add_a_photo_outlined" size={26} /></span>
						<p class="mt-2 text-body-sm font-semibold text-muted">Sin foto</p>
						<p class="mt-0.5 text-[10px] text-muted">Toca la cámara</p>
					</div>
				{/if}
			</div>
		</div>
		<div class="flex min-w-0 flex-1 flex-col gap-[10px] pt-[2px]">
			<div class="grid grid-cols-2 gap-[10px]">
				<Field label="Nombre *" placeholder="Ej. Verde militar" upper bind:value={draft.name} {error} testid="variant-name" />
				<Field label="Código / SKU" placeholder="Ej. XS-1" upper bind:value={draft.sku} testid="variant-sku" />
			</div>
			<StatusSelector value={draft.status} onchange={(value) => (draft.status = value)} testid="variant-status" />
		</div>
	</div>
</div>

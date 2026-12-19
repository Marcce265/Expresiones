<script lang="ts">
	import { trackUnsaved } from '../unsaved.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { resolveHeroImage } from '#lib/catalog/images.ts';
	import { assertValidUpload, imageAccept, isHeicFile, uploadSingleImage } from '../images.ts';
	import { applyHero, heroFormFrom, heroImageFrom, validateHero } from '../settings.ts';
	import { modal } from '../dialog.ts';
	import { discardCopy } from '../copy.ts';
	import { humanError } from '../errors.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';

	type Bucket = Parameters<typeof uploadSingleImage>[0];
	interface Props {
		data: Record<string, unknown>;
		bucket: Bucket;
		supabaseUrl: string;
		onsave: (apply: (data: Record<string, unknown>) => Record<string, unknown>) => Promise<void>;
		onclose: (saved: boolean) => void;
	}
	let { data, bucket, supabaseUrl, onsave, onclose }: Props = $props();

	// svelte-ignore state_referenced_locally
	const initial = heroFormFrom(data);
	let form = $state(structuredClone(initial));
	let preview = $state<string | null>(null);
	let imageName = $state<string | null>(null);
	let pending = $state<File | null>(null);
	let picking = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let askCancel = $state(false);
	let input: HTMLInputElement | undefined = $state();
	// svelte-ignore state_referenced_locally
	const current = resolveHeroImage(heroImageFrom(data));
	const dirty = $derived(form.adminDescription !== initial.adminDescription || form.eyebrow !== initial.eyebrow || form.title !== initial.title || form.subtitle !== initial.subtitle || pending !== null);

	function requestCancel() {
		if (saving) return;
		if (!dirty) onclose(false);
		else askCancel = true;
	}

	function chosen(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		picking = true;
		try {
			assertValidUpload(file);
			if (preview) URL.revokeObjectURL(preview);
			pending = file;
			imageName = file.name;
			// El navegador no muestra HEIC: se conserva la vista actual hasta guardar.
			preview = isHeicFile(file) ? null : URL.createObjectURL(file);
			error = null;
		} catch (caught) {
			error = caught instanceof Error ? caught.message : String(caught);
		} finally {
			picking = false;
			if (input) input.value = '';
		}
	}

	async function save() {
		if (picking || saving) return;
		const invalid = validateHero(form);
		if (invalid) {
			error = invalid;
			return;
		}
		saving = true;
		error = null;
		try {
			let imageUrl: string | null = null;
			if (pending) {
				const path = await uploadSingleImage(bucket, pending, 'site/home');
				imageUrl = `${supabaseUrl}/storage/v1/object/public/catalog/${path}`;
			}
			const next = { ...form, imageUrl };
			await onsave((stored) => applyHero(stored, next));
			onclose(true);
		} catch (caught) {
			saving = false;
			error = humanError(caught, 'guardar la portada');
		}
	}
	$effect(() => trackUnsaved('hero', () => dirty));
</script>

<div class="admin-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-[18px]" role="presentation">
	<div class="admin-dialog max-h-full w-full max-w-[760px] overflow-y-auto rounded-dialog border border-border bg-surface p-5 shadow-[0_12px_32px_rgba(0,0,0,0.25)] min-[600px]:p-7" role="dialog" aria-modal="true" aria-labelledby="hero-editor-title" data-testid="hero-editor" use:modal={{ onclose: requestCancel }}>
		<div class="flex items-start">
			<h2 id="hero-editor-title" class="min-w-0 flex-1 font-display text-headline-md">Cambiar portada</h2>
			<button type="button" class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full disabled:opacity-40" aria-label="Cerrar" title="Cerrar" disabled={saving} onclick={requestCancel}><Icon name="close_rounded" size={24} /></button>
		</div>
		<p class="mt-[6px] text-body-md text-muted">Es lo primero que ven tus clientes al entrar a la tienda.</p>
		<div class="mt-5 aspect-[2.4] overflow-hidden rounded-[18px] bg-pink-soft">
			<img src={preview ?? current} alt="" class="h-full w-full object-cover" data-testid="hero-preview" />
		</div>
		<input bind:this={input} type="file" accept={imageAccept} class="hidden" data-testid="hero-file" onchange={chosen} />
		<button type="button" data-autofocus class="mt-[10px] flex min-h-12 items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:opacity-60" disabled={saving || picking} onclick={() => input?.click()}>
			<Icon name="image_outlined" size={24} />{imageName === null ? 'Cambiar imagen de portada' : `Imagen elegida: ${imageName}`}
		</button>
		<div class="mt-[18px] flex flex-col gap-[14px]">
			<Field label="Etiqueta de la portada" bind:value={form.eyebrow} testid="hero-eyebrow" />
			<Field label="Título de la portada" bind:value={form.title} testid="hero-title" />
			<Field label="Descripción de la portada" multiline rows={3} maxRows={6} bind:value={form.subtitle} testid="hero-subtitle" />
		</div>
		{#if error}<p class="mt-[14px] text-error" role="alert">{error}</p>{/if}
		<div class="mt-[22px] flex sm:justify-end">
			<button type="button" class="btn-filled w-full sm:w-auto disabled:bg-border disabled:text-muted" disabled={saving || picking} data-testid="hero-save" onclick={() => void save()}>
				{#if saving}<Spinner light />{:else}<Icon name="save_outlined" size={24} />{/if}{saving ? 'Guardando…' : 'Guardar cambios'}
			</button>
		</div>
	</div>
</div>
{#if askCancel}
	<ConfirmDialog title={discardCopy.title} message={discardCopy.message} cancelLabel={discardCopy.keep} confirmLabel={discardCopy.discard} danger oncancel={() => (askCancel = false)} onconfirm={() => onclose(false)} />
{/if}

<script lang="ts">
	import { trackUnsaved } from '../unsaved.svelte.ts';
	import { resolveHeroImage } from '#lib/catalog/images.ts';
	import EeIcon from './ee/EeIcon.svelte';
	import ModuleHeader from './ee/ModuleHeader.svelte';
	import { assertValidUpload, imageAccept, isHeicFile, uploadCoverImage } from '../images.ts';
	import { applyHero, heroFormFrom, heroImageFrom, validateHero } from '../settings.ts';
	import { humanError } from '../errors.ts';
	import { notify } from '../notify.ts';

	type Bucket = Parameters<typeof uploadCoverImage>[0];
	interface Props {
		/** `site_settings.data` vigente. */
		data: Record<string, unknown>;
		bucket: Bucket;
		supabaseUrl: string;
		onsave: (apply: (data: Record<string, unknown>) => Record<string, unknown>) => Promise<void>;
	}
	let { data, bucket, supabaseUrl, onsave }: Props = $props();

	// svelte-ignore state_referenced_locally
	let base = $state(heroFormFrom(data));
	// svelte-ignore state_referenced_locally
	let title = $state(base.title);
	// svelte-ignore state_referenced_locally
	let text = $state(base.subtitle);
	let pending = $state<File | null>(null);
	let localPreview = $state<string | null>(null);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let input: HTMLInputElement | undefined = $state();

	/** Imagen guardada: la de la tienda o, si no hay, ninguna (se ve el ramo sobre el degradado). */
	const stored = $derived.by(() => {
		const value = heroImageFrom(data).trim();
		return value === '' ? null : resolveHeroImage(value);
	});
	const shown = $derived(localPreview ?? (pending ? null : stored));
	const compact = $derived(title.length > 30 || text.length > 60);
	const dirty = $derived(title !== base.title || text !== base.subtitle || pending !== null);

	function chosen(event: Event) {
		const element = event.currentTarget as HTMLInputElement;
		const file = element.files?.[0];
		element.value = '';
		if (!file) return;
		try {
			assertValidUpload(file);
			if (localPreview) URL.revokeObjectURL(localPreview);
			pending = file;
			// El navegador no muestra HEIC: se ve la guardada hasta publicar (el recorte se hace al guardar).
			localPreview = isHeicFile(file) ? null : URL.createObjectURL(file);
			error = null;
		} catch (caught) {
			error = caught instanceof Error ? caught.message : String(caught);
		}
	}

	async function publish() {
		if (saving || title.trim() === '') return;
		const form = { ...base, title, subtitle: text, imageUrl: null as string | null };
		const invalid = validateHero(form);
		if (invalid) {
			error = text.trim() === '' ? 'Escribe el texto de la portada.' : invalid;
			return;
		}
		saving = true;
		error = null;
		try {
			if (pending) {
				const path = await uploadCoverImage(bucket, pending, 'site/home');
				form.imageUrl = `${supabaseUrl}/storage/v1/object/public/catalog/${path}`;
			}
			await onsave((current) => applyHero(current, form));
			base = { ...base, title: title.trim(), subtitle: text.trim() };
			title = base.title;
			text = base.subtitle;
			pending = null;
			if (localPreview) URL.revokeObjectURL(localPreview);
			localPreview = null;
			notify.success('Portada guardada');
		} catch (caught) {
			error = `No se guardó la portada. ${humanError(caught, 'guardar la portada')} Tus cambios siguen aquí.`;
		} finally {
			saving = false;
		}
	}

	$effect(() => trackUnsaved('hero', () => dirty));
</script>

<div data-testid="admin-cover">
	<ModuleHeader kicker="Lo primero que ven tus clientes" title="Portada" />
	<div class="stack cover-stack">
		<div class="cover-image" data-testid="cover-preview">
			<span class="bouquet" hidden={shown !== null} aria-hidden="true">💐</span>
			{#if shown}<img alt="Portada" src={shown} data-testid="hero-preview" />{/if}
			<div class:compact>
				<h2>{title}</h2>
				<p>{text}</p>
			</div>
		</div>
		<button type="button" class="lift full" disabled={saving} onclick={() => input?.click()}><EeIcon name="camera" />Cambiar imagen</button>
		<input bind:this={input} type="file" hidden accept={imageAccept} data-testid="hero-file" onchange={chosen} />
		<label>Título<input class="field" maxlength="54" data-testid="hero-title" bind:value={title} /></label>
		<label>Texto<input class="field" maxlength="98" data-testid="hero-subtitle" bind:value={text} /></label>
		{#if error}<p class="error" role="alert" data-testid="hero-error">{error}</p>{/if}
		<button type="button" class="solid full" disabled={!title.trim() || saving} data-testid="hero-save" onclick={() => void publish()}><EeIcon name="save" />{saving ? 'Guardando…' : 'Guardar portada'}</button>
		<p class="caption">La portada se publica en la tienda al guardar. La imagen nueva se recorta en horizontal (16:9).</p>
	</div>
</div>

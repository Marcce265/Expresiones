<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { applyTextsForm, contentSections, textsFormFrom, validateTextsForm, type TextsErrors } from '../settings.ts';
	import Field from './Field.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		/** `site_settings.data` vigente al abrir. */
		data: Record<string, unknown>;
		onsave: (apply: (data: Record<string, unknown>) => Record<string, unknown>) => Promise<void>;
	}
	let { data, onsave }: Props = $props();

	// svelte-ignore state_referenced_locally
	const original = textsFormFrom(data);
	let form = $state(structuredClone(original));
	let errors = $state<TextsErrors>({});
	let saving = $state(false);
	let width = $state(0);
	let openSections = $state<Record<string, boolean>>(Object.fromEntries(contentSections.map((section) => [section.title, section.initiallyExpanded === true])));
	const twoColumns = $derived(width >= 760 + 40 + 48);

	async function save() {
		if (saving) return;
		errors = validateTextsForm(form);
		if (Object.keys(errors).length > 0) return;
		saving = true;
		try {
			await onsave((current) => applyTextsForm(current, original, form));
			notices.show('Contenido actualizado.');
		} catch (caught) {
			notices.show(`No se pudo guardar: ${caught instanceof Error ? caught.message : caught}`, { tone: 'error' });
		} finally {
			saving = false;
		}
	}
</script>

<form
	novalidate
	bind:clientWidth={width}
	class="mx-auto max-w-[1120px] px-6 pt-[26px] pb-24"
	data-testid="admin-content"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	<SectionIntro
		eyebrow="Configuración pública"
		title="Edita lo que leen tus clientes"
		description="Actualiza la marca, el contacto, los textos comerciales, las preguntas frecuentes y la política de privacidad. Los cambios se publican en la web y la aplicación."
	/>
	<div class="mt-[18px] flex items-start gap-3 rounded-[16px] bg-pink-soft p-4">
		<Icon name="visibility_outlined" size={20} class="mt-0.5" />
		<div>
			<p class="text-label-lg font-bold">Contenido centralizado</p>
			<p class="text-body-sm">Los botones y mensajes técnicos conservan nombres claros; todo el contenido comercial y legal se administra aquí.</p>
		</div>
	</div>

	<section class="mt-[18px] rounded-card border border-border bg-surface p-5">
		<div class="flex items-center gap-[10px]">
			<Icon name="storefront_outlined" size={24} />
			<h2 class="text-title-lg">Marca y contacto</h2>
		</div>
		<div class="mt-4 grid gap-x-3 gap-y-[14px]" style:grid-template-columns={twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'}>
			<Field label="Nombre de la marca" bind:value={form.values['brand.name']} error={errors.brandName} testid="content-brand" />
			<div>
				<Field label="WhatsApp" inputmode="numeric" bind:value={form.whatsapp} error={errors.whatsapp} testid="content-whatsapp" />
				{#if !errors.whatsapp}<p class="mt-1 px-4 text-[12px] text-muted">Código de país y número. Ej. 51956744914.</p>{/if}
			</div>
			<div style:grid-column={twoColumns ? 'span 2' : undefined}>
				<Field label="Descripción corta de la marca" bind:value={form.values['brand.tagline']} testid="content-tagline" />
			</div>
		</div>
	</section>

	{#each contentSections as section (section.title)}
		{@const expanded = openSections[section.title]}
		<section class="mt-[14px] overflow-hidden rounded-card border border-border bg-surface" data-testid="content-section">
			<button
				type="button"
				class="flex w-full items-center px-5 py-[5px] text-left hover:bg-pink-soft/30"
				aria-expanded={expanded}
				onclick={() => (openSections[section.title] = !expanded)}
			>
				<span class="my-[14px] flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name={section.icon} size={20} /></span>
				<span class="mx-4 min-w-0 flex-1">
					<span class="block text-title-lg">{section.title}</span>
					<span class="block text-body-md">{section.description}</span>
				</span>
				<Icon name="expand_more_rounded" size={24} class={expanded ? 'rotate-180 text-rose-deep transition-transform duration-200' : 'transition-transform duration-200'} />
			</button>
			{#if expanded}
				<div class="grid gap-x-3 gap-y-[14px] px-5 pt-3 pb-[22px]" style:grid-template-columns={twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'}>
					{#each section.fields as spec (spec.key)}
						<div style:grid-column={spec.multiline && twoColumns ? 'span 2' : undefined}>
							<Field label={spec.label} multiline={spec.multiline} rows={3} bind:value={form.values[spec.key]} testid="text-{spec.key}" />
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{/each}

	<div class="mt-[20px] flex justify-end">
		<button type="submit" class="btn-filled disabled:bg-border disabled:text-muted" disabled={saving} data-testid="content-publish">
			{#if saving}<Spinner light />{:else}<Icon name="cloud_upload_outlined" size={24} />{/if}Publicar cambios
		</button>
	</div>
</form>

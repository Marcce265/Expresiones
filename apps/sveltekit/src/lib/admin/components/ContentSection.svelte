<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { trackUnsaved } from '../unsaved.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { discardCopy } from '../copy.ts';
	import { errorKind, humanError } from '../errors.ts';
	import { notify } from '../notify.ts';
	import {
		applyTextsForm,
		changedFields,
		contentSections,
		defaultText,
		errorOrder,
		fieldTestId,
		limits,
		mergeIntoDraft,
		normalizeWhatsapp,
		notShownLabel,
		sectionOfKey,
		textsFormFrom,
		validateTextsForm,
		whatsappLink,
		type TextsErrors
	} from '../settings.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Field from './Field.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		/** `site_settings.data` vigente. Si cambia (tras publicar o releer) no se vuelve a montar la sección. */
		data: Record<string, unknown>;
		onsave: (apply: (data: Record<string, unknown>) => Record<string, unknown>) => Promise<void>;
		/** Vuelve a leer `site_settings`; después llega `data` nueva. */
		onrefresh?: () => Promise<void>;
	}
	let { data, onsave, onrefresh }: Props = $props();

	// svelte-ignore state_referenced_locally
	let baseline = $state(textsFormFrom(data));
	// svelte-ignore state_referenced_locally
	let form = $state($state.snapshot(baseline));
	// svelte-ignore state_referenced_locally
	let seenData = data;

	// Datos nuevos: lo no editado toma lo nuevo, lo editado se conserva; no se pliega nada ni se mueve el scroll.
	$effect(() => {
		const next = data;
		untrack(() => {
			if (next === seenData) return;
			seenData = next;
			const fresh = textsFormFrom(next);
			form = mergeIntoDraft(baseline, fresh, form);
			baseline = fresh;
		});
	});

	const changed = $derived(changedFields(baseline, form));
	const dirty = $derived(changed.length > 0);
	let errors = $state<TextsErrors>({});
	const errorCount = $derived(errorOrder(errors).length);
	let saving = $state(false);
	let published = $state(false);
	let blocked = $state<{ kind: 'conflict' | 'permission' | 'session'; message: string } | null>(null);
	let confirmDiscard = $state<'bar' | 'blocked' | null>(null);
	let refreshing = $state(false);
	let width = $state(0);
	let root: HTMLElement | undefined = $state();
	let publishButton: HTMLButtonElement | undefined = $state();
	let openSections = $state<Record<string, boolean>>(
		Object.fromEntries(contentSections.map((section) => [section.title, section.initiallyExpanded === true]))
	);
	const twoColumns = $derived(width >= 760 + 40 + 48);
	const link = $derived(whatsappLink(form.whatsapp));
	const shownNumber = $derived(normalizeWhatsapp(form.whatsapp) || '51…');
	const barVisible = $derived(dirty || saving || errorCount > 0 || blocked !== null || published);

	$effect(() => {
		if (dirty) published = false;
	});

	async function focusField(key: string) {
		const section = sectionOfKey(key);
		if (section !== null && !openSections[section]) {
			openSections[section] = true;
			await tick();
		}
		const el = root?.querySelector<HTMLElement>(`[data-testid="${fieldTestId(key)}"]`);
		if (!el) return;
		el.focus({ preventScroll: true });
		el.scrollIntoView({ block: 'center' });
	}

	const errorKeys = { brandName: 'brand.name', whatsapp: 'whatsapp' } as const;

	async function save() {
		if (saving) return;
		errors = validateTextsForm(form);
		const order = errorOrder(errors);
		if (order.length > 0) {
			await tick();
			void focusField(errorKeys[order[0]]);
			return;
		}
		if (!dirty) {
			notify.info('No hay cambios por publicar.');
			return;
		}
		saving = true;
		blocked = null;
		try {
			await onsave((current) => applyTextsForm(current, baseline, form));
			published = true;
			notify.success('Contenido actualizado.');
		} catch (caught) {
			const kind = errorKind(caught);
			const message = humanError(caught, 'publicar el contenido');
			if (kind === 'conflict' || kind === 'permission' || kind === 'session') blocked = { kind, message };
			else notify.error(message);
		} finally {
			saving = false;
			await tick();
			publishButton?.focus({ preventScroll: true });
		}
	}

	async function refreshKeepingMine() {
		if (!onrefresh || refreshing) return;
		refreshing = true;
		try {
			await onrefresh();
			blocked = null;
		} catch (caught) {
			notify.error(humanError(caught, 'leer lo último'));
		} finally {
			refreshing = false;
		}
	}

	function discard() {
		const after = confirmDiscard;
		confirmDiscard = null;
		form = $state.snapshot(baseline);
		errors = {};
		blocked = null;
		if (after === 'blocked') void refreshKeepingMine();
	}

	function reset(key: string) {
		form.values[key] = defaultText(key);
	}

	$effect(() => trackUnsaved('ContentSection', () => dirty));
</script>

{#snippet restore(key: string)}
	{#if (form.values[key] ?? '').trim() !== defaultText(key)}
		<button
			type="button"
			class="mt-1 ml-3 inline-flex min-h-11 items-center rounded-pill px-3 text-[13px] font-semibold text-rose-deep underline-offset-2 hover:underline"
			onclick={() => reset(key)}
			data-testid="reset-{key}">Restablecer texto original</button
		>
	{/if}
{/snippet}

<form
	novalidate
	bind:this={root}
	bind:clientWidth={width}
	class="admin-page"
	inert={saving}
	data-testid="admin-content"
	onsubmit={(event) => event.preventDefault()}
>
	<SectionIntro title="Contenido de la web" description="Edita la información que ven tus clientes en la tienda." />
	<nav class="-mx-4 mt-4 flex h-11 snap-x gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Secciones de contenido">
		{#each contentSections as section, index (section.title)}
			<button
				type="button"
				aria-label={'Ir a ' + section.title}
				class="h-11 shrink-0 snap-start rounded-pill border border-border bg-surface px-4 text-[13px] font-semibold whitespace-nowrap hover:bg-pink-soft"
				onclick={() => {
					openSections[section.title] = true;
					requestAnimationFrame(() => document.getElementById('content-' + index)?.scrollIntoView({ block: 'start' }));
				}}>{section.title}</button
			>
		{/each}
	</nav>
	<section class="mt-[18px] rounded-card border border-border bg-surface p-5">
		<div class="flex items-center gap-[10px]">
			<Icon name="storefront_outlined" size={24} />
			<h2 class="text-title-lg">Marca y contacto</h2>
		</div>
		<p class="mt-2 text-[13px] text-muted">Aparece en: pie de página y Revisar (solo el número de WhatsApp). Si dejas un texto vacío se usa el texto original.</p>
		<div class="mt-4 grid gap-x-3 gap-y-[14px]" style:grid-template-columns={twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'}>
			<div>
				<Field
					label="Nombre de la marca"
					bind:value={form.values['brand.name']}
					error={errors.brandName}
					maxlength={limits.brandName}
					help={notShownLabel}
					oninput={() => (errors.brandName = undefined)}
					testid="content-brand"
				/>
				{@render restore('brand.name')}
			</div>
			<div>
				<Field
					label="WhatsApp"
					inputmode="numeric"
					bind:value={form.whatsapp}
					error={errors.whatsapp}
					maxlength={24}
					counter={false}
					help={`Así lo verán tus clientes: wa.me/${shownNumber}`}
					oninput={() => (errors.whatsapp = undefined)}
					testid="content-whatsapp"
				/>
				{#if link}
					<a
						href={link}
						target="_blank"
						rel="noopener noreferrer"
						class="mt-1 ml-3 inline-flex min-h-11 items-center gap-1 rounded-pill px-3 text-[13px] font-semibold text-rose-deep underline"
						data-testid="content-whatsapp-test">Probar enlace de WhatsApp</a
					>
				{/if}
			</div>
			<div style:grid-column={twoColumns ? 'span 2' : undefined}>
				<Field
					label="Descripción corta de la marca"
					multiline
					rows={2}
					maxRows={10}
					maxlength={limits.tagline}
					bind:value={form.values['brand.tagline']}
					help={notShownLabel}
					testid="content-tagline"
				/>
				{@render restore('brand.tagline')}
			</div>
		</div>
	</section>

	{#each contentSections as section, index (section.title)}
		{@const expanded = openSections[section.title]}
		<section class="mt-[14px] overflow-hidden rounded-card border border-border bg-surface" id={'content-' + index} data-testid="content-section">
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
				<p class="px-5 text-[13px] text-muted">Aparece en: {section.appearsIn}. Si dejas un texto vacío se usa el texto original.</p>
				<div class="mt-3 grid gap-x-3 gap-y-[14px] px-5 pb-[22px]" style:grid-template-columns={twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)'}>
					{#each section.fields as spec (spec.key)}
						<div style:grid-column={spec.multiline && twoColumns ? 'span 2' : undefined}>
							<Field
								label={spec.label}
								multiline={spec.multiline}
								rows={spec.multiline ? 3 : 1}
								maxRows={10}
								maxlength={spec.maxlength}
								help={spec.notShown ? notShownLabel : ''}
								bind:value={form.values[spec.key]}
								testid="text-{spec.key}"
							/>
							{@render restore(spec.key)}
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{/each}

	{#if barVisible}
		<div class="sticky bottom-0 z-20 mt-5 flex flex-col gap-2 rounded-t-card border border-border bg-surface px-4 py-3 shadow-sm" data-testid="content-bar">
			{#if blocked}
				<div role="alert" class="rounded-input border border-error bg-surface p-3 text-[13px] leading-[1.4] text-error" data-testid="content-blocked">
					<p class="font-medium">{blocked.message}</p>
					{#if blocked.kind === 'conflict' || blocked.kind === 'permission'}
						<div class="mt-2 flex flex-col gap-2 sm:flex-row">
							{#if blocked.kind === 'conflict'}<button type="button" class="min-h-11 rounded-pill border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-pink-soft disabled:opacity-60" disabled={refreshing || !onrefresh} onclick={() => void refreshKeepingMine()} data-testid="content-keep-mine">
								Ver lo último y conservar mis cambios
							</button>{/if}
							<button type="button" class="min-h-11 rounded-pill border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-pink-soft" onclick={() => (confirmDiscard = 'blocked')} data-testid="content-drop-mine">
								Descartar mis cambios
							</button>
						</div>
					{/if}
				</div>
			{/if}
			<div class="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-5">
				<span role="status" class="flex flex-wrap items-center justify-center gap-x-3 text-center text-[13px] font-semibold text-rose-deep sm:justify-end">
					{#if errorCount > 0}
						<span data-testid="content-error-summary">Hay {errorCount} {errorCount === 1 ? 'campo' : 'campos'} por corregir</span>
						<button type="button" class="min-h-11 underline" onclick={() => void focusField(errorKeys[errorOrder(errors)[0]])}>Ir al primero</button>
					{:else if dirty}
						<span data-testid="content-change-count">{changed.length} {changed.length === 1 ? 'cambio' : 'cambios'} sin publicar</span>
						<button type="button" class="min-h-11 underline" onclick={() => void focusField(changed[0])}>Ver el primero</button>
					{:else if published}
						<span>Cambios publicados</span>
					{/if}
				</span>
				{#if dirty}
					<button type="button" class="min-h-11 rounded-pill border border-border bg-surface px-5 text-[14px] font-semibold text-ink hover:bg-pink-soft" onclick={() => (confirmDiscard = 'bar')} data-testid="content-discard">
						Descartar cambios
					</button>
				{/if}
				<button bind:this={publishButton} type="button" class="btn-filled disabled:bg-border disabled:text-muted" disabled={saving} onclick={() => void save()} data-testid="content-publish">
					{#if saving}<Spinner light />{:else}<Icon name="cloud_upload_outlined" size={24} />{/if}{saving ? 'Publicando…' : 'Publicar cambios'}
				</button>
			</div>
		</div>
	{/if}
</form>

{#if confirmDiscard !== null}
	<ConfirmDialog
		title={discardCopy.title}
		message={discardCopy.message}
		cancelLabel={discardCopy.keep}
		confirmLabel={discardCopy.discard}
		danger
		oncancel={() => (confirmDiscard = null)}
		onconfirm={discard}
	/>
{/if}

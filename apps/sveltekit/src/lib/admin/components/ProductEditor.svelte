<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { catalogImageUrl } from '#lib/catalog/images.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import Field from './Field.svelte';
	import StatusSelector from './StatusSelector.svelte';
	import Switch from './Switch.svelte';
	import VariantTile from './VariantTile.svelte';
	import {
		AdminSaveError,
		deleteFamily,
		saveFamily,
		type AdminDb
	} from '../data.ts';
	import {
		addTier,
		buildPayload,
		draftSnapshot,
		hidesVariants,
		newPresentation,
		newProductSlug,
		newVariantDraft,
		normalizedDocumentId,
		replaceImage,
		tierHint,
		validateDraft
	} from '../form.ts';
	import { uploadImageSet } from '../images.ts';
	import { editableModules, moduleLabels, type ModuleKey, type ProductDraft, type VariantDraft } from '../types.ts';

	type Bucket = Parameters<typeof uploadImageSet>[0];

	interface Props {
		initial: ProductDraft;
		db: AdminDb;
		bucket: Bucket;
		supabaseUrl: string;
		/** Recarga el producto desde la base (tras un conflicto de revisión). */
		reload: () => Promise<ProductDraft | null>;
		onfinish: (result: 'created' | 'updated' | 'deleted') => void;
		onclose: () => void;
	}
	let { initial, db, bucket, supabaseUrl, reload, onfinish, onclose }: Props = $props();

	// svelte-ignore state_referenced_locally
	let draft = $state<ProductDraft>(structuredClone($state.snapshot(initial)) as ProductDraft);
	// svelte-ignore state_referenced_locally
	let baseline = $state(draftSnapshot(draft));
	let saving = $state(false);
	let uploading = $state(false);
	let error = $state<string | null>(null);
	let conflict = $state(false);
	let attempted = $state(false);
	let confirm = $state<null | 'cancel' | 'delete' | { variant: VariantDraft }>(null);
	let innerWidth = $state(1280);
	let bodyWidth = $state(1000);
	let input: HTMLInputElement | undefined = $state();
	let pickTarget: VariantDraft | null = null;
	let draggingVariant: string | null = null;

	const isMobile = $derived(innerWidth < 768);
	const wide = $derived(bodyWidth >= 940);
	const twoColumns = $derived(bodyWidth >= 1180);
	const validation = $derived(validateDraft(draft));
	const fieldErrors = $derived(attempted ? validation.fields : {});
	const packs = $derived(draft.presentations !== null);
	const noVariantEditor = $derived(hidesVariants(draft.slug));
	const noVariants = $derived(draft.variants.length === 0 || noVariantEditor);
	const tierQuantities = $derived(new Set(draft.tiers.map((tier) => Number.parseInt(tier.quantity.trim(), 10))));
	const busy = $derived(saving || uploading);

	const preview = (path: string): string | null => catalogImageUrl(path, supabaseUrl);

	function requestCancel() {
		if (busy) return;
		if (draftSnapshot(draft) === baseline) onclose();
		else confirm = 'cancel';
	}

	async function save() {
		if (busy) return;
		attempted = true;
		const result = validateDraft(draft);
		if (Object.keys(result.fields).length > 0 || result.banner !== null) {
			error = result.banner;
			conflict = false;
			return;
		}
		const slug = draft.isNew ? newProductSlug(draft) : draft.slug;
		if (slug === '') {
			error = 'El producto necesita un identificador.';
			return;
		}
		saving = true;
		error = null;
		conflict = false;
		try {
			await saveFamily(db, buildPayload(draft, slug));
			onfinish(draft.isNew ? 'created' : 'updated');
		} catch (caught) {
			error = caught instanceof Error ? caught.message : String(caught);
			conflict = caught instanceof AdminSaveError && caught.kind === 'conflict';
		} finally {
			saving = false;
		}
	}

	async function recharge() {
		saving = true;
		try {
			const fresh = await reload();
			if (fresh) {
				draft = fresh;
				baseline = draftSnapshot(fresh);
				error = null;
				conflict = false;
				attempted = false;
			} else {
				error = 'El producto ya no existe en el catálogo.';
				conflict = false;
			}
		} catch (caught) {
			error = `No se pudo recargar el producto: ${caught instanceof Error ? caught.message : caught}`;
		} finally {
			saving = false;
		}
	}

	async function remove() {
		confirm = null;
		saving = true;
		try {
			await deleteFamily(db, draft.slug);
			onfinish('deleted');
		} catch (caught) {
			error = `No se pudo eliminar el producto: ${caught instanceof Error ? caught.message : caught}`;
			saving = false;
		}
	}

	function pick(variant: VariantDraft | null) {
		if (busy) return;
		pickTarget = variant;
		input?.click();
	}

	async function onFile(event: Event) {
		const element = event.currentTarget as HTMLInputElement;
		const file = element.files?.[0];
		element.value = '';
		if (!file) return;
		uploading = true;
		error = null;
		try {
			const folderId = draft.isNew ? normalizedDocumentId(draft.name) : draft.slug;
			const folder = pickTarget === null ? `products/${folderId}` : `products/${folderId}/variants`;
			const uploaded = await uploadImageSet(bucket, file, folder);
			const image = replaceImage(uploaded.detailPath, uploaded.thumbPath);
			if (pickTarget === null) draft.image = image;
			else pickTarget.image = image;
		} catch (caught) {
			error = `No se pudo subir la imagen: ${caught instanceof Error ? caught.message : caught}`;
		} finally {
			uploading = false;
		}
	}

	function addVariant(atEnd: boolean) {
		const variant = newVariantDraft();
		draft.variants = atEnd ? [...draft.variants, variant] : [variant, ...draft.variants];
	}

	function dropVariant(target: string) {
		const from = draft.variants.findIndex((variant) => variant.slug === draggingVariant);
		const to = draft.variants.findIndex((variant) => variant.slug === target);
		draggingVariant = null;
		if (from < 0 || to < 0 || from === to) return;
		const next = [...draft.variants];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved);
		draft.variants = next;
	}

	function confirmRemoveVariant(variant: VariantDraft) {
		draft.variants = draft.variants.filter((item) => item !== variant);
		confirm = null;
	}
</script>

<svelte:window bind:innerWidth />

{#snippet card(title: string, subtitle: string | null, body: Snippet, testid?: string)}
	<section class="rounded-[16px] border border-border bg-surface p-5" data-testid={testid}>
		<h2 class="text-title-md font-bold">{title}</h2>
		{#if subtitle}<p class="mt-[3px] text-body-sm text-muted">{subtitle}</p>{/if}
		<div class="mt-4 flex flex-col gap-[14px]">{@render body()}</div>
	</section>
{/snippet}

{#snippet imageCard()}
	{#snippet body()}
		<div class="relative aspect-[1.35] overflow-hidden rounded-[16px] border border-border bg-white">
			<button type="button" class="absolute inset-0 block cursor-pointer" aria-label="Cambiar foto de {draft.name.trim() || 'Imagen del producto'}" disabled={uploading} onclick={() => pick(null)}>
				<ProductVisual src={preview(draft.image.preview)} label={draft.name.trim() || 'Imagen del producto'} category={draft.category} />
			</button>
			<span class="pointer-events-none absolute top-2 right-2 flex h-[34px] w-[34px] items-center justify-center rounded-full bg-ink text-white shadow-[0_0_8px_rgba(0,0,0,0.2)]" title="Cambiar portada" role="img" aria-label="Cambiar portada">
				{#if uploading}<span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></span>{:else}<Icon name="edit_rounded" size={18} />{/if}
			</span>
		</div>
	{/snippet}
	{@render card('Imagen principal', 'Foto de portada que se mostrará en el catálogo', body, 'editor-image')}
{/snippet}

{#snippet infoCard()}
	{#snippet body()}
		<Field label="Nombre del producto *" placeholder="Ej. Limpiapipas premium 8 mm" upper bind:value={draft.name} error={fieldErrors.name} testid="product-name" />
		<div class="relative">
			<span class="pointer-events-none absolute -top-[9px] left-3 z-10 bg-surface px-1 text-[12px] leading-[1.2] text-muted">Módulo / Categoría *</span>
			<div class="relative flex rounded-input border border-border bg-[#faf5f5] focus-within:border-[1.4px] focus-within:border-rose">
				<span class="flex w-12 shrink-0 items-center justify-center text-muted" aria-hidden="true"><Icon name="category_outlined" size={20} /></span>
				<select class="min-w-0 flex-1 appearance-none bg-transparent py-[15px] pr-10 text-[15px] leading-[22px] outline-none" aria-label="Módulo / Categoría" data-testid="product-category" bind:value={draft.category}>
					{#each editableModules as key (key)}<option value={key}>{moduleLabels[key]}</option>{/each}
					{#if !editableModules.includes(draft.category)}<option value={draft.category}>{moduleLabels[draft.category]}</option>{/if}
				</select>
				<span class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"><Icon name="arrow_drop_down" size={24} /></span>
			</div>
		</div>
		<Field label="Código / SKU" placeholder="Ej. XS" upper bind:value={draft.sku} testid="product-sku" />
		<div class="flex items-start gap-2 rounded-[12px] border border-border bg-canvas px-3 py-[10px]">
			<Icon name="swap_vert_rounded" size={18} class="mt-0.5 text-muted" />
			<p class="flex-1 text-body-sm">
				{draft.isNew
					? 'El producto nuevo se agregará al final del catálogo. Después podrás moverlo con las flechas o arrastrándolo desde la grilla.'
					: 'Para subir o bajar este producto usa las flechas o arrástralo desde la grilla del catálogo. Ya no necesitas escribir un número.'}
			</p>
		</div>
		<Field label="Descripción" placeholder="Detalles, material, dimensiones o uso recomendado..." multiline rows={3} upper bind:value={draft.description} testid="product-description" />
	{/snippet}
	{@render card('Información básica', 'Datos visibles y clasificación del producto', body, 'editor-info')}
{/snippet}

{#snippet pricingCard()}
	{#snippet body()}
		{#if packs && draft.presentations}
			<p>Indica cuántas unidades contiene cada paquete y su precio completo. El paquete se vende completo.</p>
			<div class="flex flex-col gap-2" data-testid="presentations">
				{#each draft.presentations as pack (pack.key)}
					<div class="@container rounded-[14px] border border-border bg-surface py-3 pr-2 pl-3" data-testid="presentation-row">
						<div class="flex items-start gap-2">
							<div class="grid min-w-0 flex-1 grid-cols-2 gap-[10px] @min-[700px]:grid-cols-4">
								<Field label="Nombre" bind:value={pack.label} error={fieldErrors[`pack:${pack.key}:label`]} />
								<Field label="Cantidad" inputmode="numeric" bind:value={pack.contentQuantity} error={fieldErrors[`pack:${pack.key}:quantity`]} />
								<Field label="Unidad" placeholder="Ej. varillas" bind:value={pack.contentUnit} />
								<Field label="Precio por paquete (S/)" inputmode="decimal" placeholder="Ej. 8.00" bind:value={pack.price} error={fieldErrors[`pack:${pack.key}:price`]} testid="pack-price" />
							</div>
							<button type="button" class="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px]" title="Quitar presentación" aria-label="Quitar presentación {pack.label}" onclick={() => (draft.presentations = (draft.presentations ?? []).filter((item) => item !== pack))}><Icon name="delete_outline_rounded" size={24} /></button>
						</div>
						<div class="mt-1 flex items-center gap-2 pl-1">
							<input id={pack.key} type="checkbox" class="accent-[var(--color-rose)]" bind:checked={pack.isActive} />
							<label for={pack.key} class="text-body-sm">Publicada en el catálogo</label>
						</div>
					</div>
				{/each}
			</div>
			<div>
				<button type="button" class="flex min-h-11 items-center gap-1 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={() => (draft.presentations = [...(draft.presentations ?? []), newPresentation(draft.presentations ?? [])])}><Icon name="add_rounded" size={17} />Agregar presentación</button>
			</div>
		{:else}
			<div class="max-w-[280px]">
				<Field label="Precio base (S/) *" prefix="S/ " inputmode="decimal" placeholder="0.00" bind:value={draft.basePrice} error={fieldErrors.basePrice} testid="product-base-price" />
			</div>
			<div class="flex flex-col gap-[6px]">
				<p class="text-label-lg font-bold">Por cantidad</p>
				<div class="flex flex-wrap gap-2">
					<button type="button" class="flex min-h-12 items-center gap-1 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:text-muted/60" disabled={tierQuantities.has(12)} onclick={() => (draft.tiers = addTier(draft.tiers, 12))}><Icon name="add_rounded" size={17} />Docena</button>
					<button type="button" class="flex min-h-12 items-center gap-1 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:text-muted/60" disabled={tierQuantities.has(100)} onclick={() => (draft.tiers = addTier(draft.tiers, 100))}><Icon name="add_rounded" size={17} />Ciento</button>
					<button type="button" class="flex min-h-11 items-center gap-1 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={() => (draft.tiers = addTier(draft.tiers, null))}><Icon name="add_rounded" size={17} />Otra cantidad</button>
				</div>
			</div>
			{#if draft.tiers.length > 0}
				<div class="flex flex-col gap-2" data-testid="tiers">
					{#each draft.tiers as tier (tier.key)}
						<div class="@container rounded-[14px] border border-border bg-surface py-3 pr-2 pl-3" data-testid="tier-row">
							<div class="flex flex-col gap-[6px] @min-[520px]:flex-row @min-[520px]:items-start @min-[520px]:gap-[10px]">
								<div class="flex min-w-0 items-start gap-[10px] @min-[520px]:contents">
									<div class="min-w-0 flex-1 @min-[520px]:w-[130px] @min-[520px]:flex-none"><Field label="Cantidad" inputmode="numeric" bind:value={tier.quantity} error={fieldErrors[`tier:${tier.key}:quantity`]} testid="tier-quantity" /></div>
									<div class="min-w-0 flex-1 @min-[520px]:w-[180px] @min-[520px]:flex-none"><Field label="Precio por unidad (S/)" inputmode="decimal" placeholder="Ej. 4.00" bind:value={tier.unitPrice} error={fieldErrors[`tier:${tier.key}:unitPrice`]} testid="tier-price" /></div>
									<p class="hidden min-w-0 flex-1 pt-[18px] text-body-sm @min-[520px]:block" data-testid="tier-hint">{tierHint(tier)}</p>
									<button type="button" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] @min-[520px]:mt-1" title="Quitar precio por cantidad" aria-label="Quitar precio por cantidad" onclick={() => (draft.tiers = draft.tiers.filter((item) => item !== tier))}><Icon name="delete_outline_rounded" size={24} /></button>
								</div>
								<p class="text-body-sm @min-[520px]:hidden" data-testid="tier-hint-narrow">{tierHint(tier)}</p>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		{/if}
	{/snippet}
	{@render card('Precios', null, body, 'editor-pricing')}
{/snippet}

{#snippet visibilityCard()}
	{#snippet body()}
		<div class="-my-2 flex flex-col">
			<Switch checked={draft.isActive} label="Publicado en catálogo" description="Visible para los clientes en la tienda" onchange={(value) => (draft.isActive = value)} />
			{#if noVariants}
				<hr class="my-[7px] border-border" />
				<div class="py-1"><StatusSelector value={draft.stockStatus} onchange={(value) => (draft.stockStatus = value)} testid="product-status" /></div>
			{/if}
			<hr class="my-[7px] border-border" />
			<Switch checked={draft.isFeatured} label="Producto destacado" description="Aparece en inicio y recomendaciones destacadas" onchange={(value) => (draft.isFeatured = value)} />
			<hr class="my-[7px] border-border" />
			<Switch checked={draft.priceIsEstimate} label="Precio por revisar" description="Muestra etiqueta 'A consultar' en vez del precio fijo" onchange={(value) => (draft.priceIsEstimate = value)} />
		</div>
	{/snippet}
	{@render card('Visibilidad y Estado', 'Controla si se muestra y cómo se presenta a los clientes', body, 'editor-visibility')}
{/snippet}

<div class={['fixed inset-0 z-[60] flex items-center justify-center', isMobile ? 'bg-canvas' : 'bg-black/[0.54] p-3']} role="presentation">
	<div
		class={['flex min-h-0 w-full flex-col overflow-hidden bg-canvas', isMobile ? 'h-full' : 'max-h-full max-w-[1680px] rounded-[20px]']}
		style:height={isMobile ? undefined : 'auto'}
		style:max-height={isMobile ? undefined : 'calc(100dvh - 24px)'}
		role="dialog"
		aria-modal="true"
		aria-label={draft.isNew ? 'Nuevo producto' : `Editar ${draft.name}`}
		data-testid="product-editor"
	>
		<header class={['flex shrink-0 items-center border-b border-border bg-surface pr-4', isMobile ? 'py-[14px] pl-4' : 'pt-[18px] pb-4 pl-6']}>
			<div class="min-w-0 flex-1">
				<p class="text-label-sm font-semibold tracking-[1.05px] text-muted">{draft.isNew ? 'CREAR EN EL CATÁLOGO' : 'EDITAR EN EL CATÁLOGO'}</p>
				<h1 class={['mt-1 truncate font-display font-bold', isMobile ? 'text-[20px]' : 'text-headline-sm']}>{draft.isNew ? 'Nuevo producto' : draft.name}</h1>
			</div>
			<button type="button" class="flex h-11 w-11 items-center justify-center rounded-[13px] disabled:opacity-40" title="Cerrar" aria-label="Cerrar" disabled={busy} onclick={requestCancel}><Icon name="close_rounded" size={24} /></button>
		</header>

		<div class="min-h-0 flex-1 overflow-y-auto" bind:clientWidth={bodyWidth} data-testid="editor-scroll">
			<div style:padding={isMobile ? '12px 12px 0' : '24px 24px 0'}>
				{#if wide}
					<div class="flex items-start gap-5">
						<div class="flex flex-[62] flex-col gap-[18px]">{@render infoCard()}{@render pricingCard()}</div>
						<div class="flex flex-[38] flex-col gap-[18px]">{@render imageCard()}{@render visibilityCard()}</div>
					</div>
				{:else}
					<div class="flex flex-col gap-[14px]">{@render imageCard()}{@render infoCard()}{@render pricingCard()}{@render visibilityCard()}</div>
				{/if}
			</div>

			{#if !noVariantEditor}
				<div style:padding={isMobile ? '18px 12px 0' : '18px 24px 0'}>
					{#snippet variantsBody()}
						{#if draft.variants.length === 0}
							<div class="flex items-start gap-3 rounded-[16px] bg-pink-soft p-4" data-testid="no-variants">
								<Icon name="layers_outlined" size={20} />
								<div>
									<p class="text-label-lg">Producto sin variantes</p>
									<p class="mt-[3px] text-body-sm">Si se vende tal cual (como una corona única), se guarda directamente con su foto, precio y código principal. No necesitas crear variantes a menos que tenga varios colores o presentaciones.</p>
								</div>
							</div>
							<div>
								<button type="button" class="flex min-h-12 items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={() => addVariant(true)}><Icon name="add_rounded" size={24} />Agregar variante</button>
							</div>
						{/if}
					{/snippet}
					{@render card(
						`Variantes (${draft.variants.length})`,
						draft.variants.length === 0 ? 'Opcional: déjalo vacío si es un producto único como una corona o artículo individual.' : 'Arrastra la foto de una opción para cambiar su orden.',
						variantsBody,
						'editor-variants'
					)}
				</div>
				{#if draft.variants.length > 0}
					<div class={twoColumns ? 'grid grid-cols-2 gap-[14px]' : 'flex flex-col gap-[14px]'} style:padding={isMobile ? '14px 12px 0' : '14px 24px 0'} style:grid-auto-rows={twoColumns ? '282px' : undefined}>
						{#each draft.variants as variant, index (variant.key)}
							<VariantTile
								bind:draft={draft.variants[index]}
								imageUrl={preview(variant.image.preview)}
								{uploading}
								error={fieldErrors[`variant:${variant.key}:name`]}
								onpick={() => pick(variant)}
								onremove={() => (confirm = { variant })}
								ondragstart={() => (draggingVariant = variant.slug)}
								ondrop={() => dropVariant(variant.slug)}
								ontouchdrop={dropVariant}
							/>
						{/each}
					</div>
					<div style:padding={isMobile ? '14px 12px 0' : '14px 24px 0'}>
						<button type="button" class="flex min-h-12 w-full items-center justify-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={() => addVariant(true)}><Icon name="add_rounded" size={24} />Agregar otra variante</button>
					</div>
				{/if}
			{/if}

			{#if error}
				<div style:padding={isMobile ? '16px 12px 0' : '16px 24px 0'}>
					<div class="rounded-[12px] bg-[#f9dedc] p-3 font-semibold text-[#410e0b]" role="alert" data-testid="editor-error">
						{error}
						{#if conflict}
							<div class="mt-2"><button type="button" class="rounded-pill bg-error px-4 py-2 text-white" data-testid="editor-reload" onclick={() => void recharge()}>Recargar producto</button></div>
						{/if}
					</div>
				</div>
			{/if}

			<div style:padding={isMobile ? '22px 12px 28px' : '22px 24px 28px'}>
				<div class="@container rounded-[16px] border border-border bg-surface p-[14px]">
					<div class="flex flex-col gap-1 @min-[560px]:flex-row @min-[560px]:items-center">
						{#if !draft.isNew}
							<button type="button" class="flex min-h-11 items-center justify-center gap-2 rounded-[12px] px-[14px] font-semibold text-error disabled:opacity-50 @min-[560px]:order-first" disabled={saving} onclick={() => (confirm = 'delete')}><Icon name="delete_outline_rounded" size={24} />Eliminar producto</button>
						{/if}
						<span class="hidden flex-1 @min-[560px]:block"></span>
						<button type="button" class="btn-filled disabled:bg-border disabled:text-muted @min-[560px]:order-last" disabled={busy} data-testid="save-product" onclick={() => void save()}>
							{#if busy}<span class="inline-block h-[18px] w-[18px] animate-spin rounded-full border-2 border-white border-t-transparent"></span>{:else}<Icon name="save_outlined" size={24} />{/if}
							{uploading ? 'Subiendo imagen...' : 'Guardar cambios'}
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>

<input bind:this={input} type="file" class="hidden" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" data-testid="image-input" onchange={onFile} />

{#if confirm === 'cancel'}
	<ConfirmDialog
		title="¿Cancelar los cambios?"
		message={draft.isNew ? 'Se descartará el producto nuevo y todos sus cambios.' : 'Se descartarán los cambios que todavía no guardaste.'}
		cancelLabel="Seguir aquí"
		confirmLabel="Sí, cancelar"
		oncancel={() => (confirm = null)}
		onconfirm={onclose}
	/>
{:else if confirm === 'delete'}
	<ConfirmDialog title="Eliminar producto" message={`¿Quieres eliminar “${draft.name}” del catálogo? Esta acción también quitará sus variantes.`} cancelLabel="Cancelar" confirmLabel="Eliminar" danger oncancel={() => (confirm = null)} onconfirm={() => void remove()} />
{:else if confirm !== null}
	{@const target = confirm.variant}
	<ConfirmDialog title="Quitar variante" message={`¿Quieres quitar “${target.name}” de este producto? El cambio se aplicará cuando guardes.`} cancelLabel="Cancelar" confirmLabel="Quitar variante" oncancel={() => (confirm = null)} onconfirm={() => confirmRemoveVariant(target)} />
{/if}

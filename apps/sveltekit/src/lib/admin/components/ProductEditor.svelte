<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { trackUnsaved } from '../unsaved.svelte.ts';
	import { catalogImageUrl } from '#lib/catalog/images.ts';
	import { discardCopy } from '../copy.ts';
	import { errorKind, humanError } from '../errors.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import EeIcon from './ee/EeIcon.svelte';
	import Photo, { emojiOptions, moduleEmoji, palettes, toneFor } from './ee/Photo.svelte';
	import { sheet } from './ee/sheet.ts';
	import { touchDrag } from '../touch-drag.ts';
	import { AdminSaveError, deleteFamily, saveFamily, withTimeout, type AdminDb } from '../data.ts';
	import {
		addTier,
		autoPackLabel,
		presentationsFromScale,
		scaleFromPresentations,
		buildPayload,
		draftSnapshot,
		hidesVariants,
		imageChanged,
		newPresentation,
		newProductSlug,
		newVariantDraft,
		nextKey,
		normalizedDocumentId,
		replaceImage,
		validateDraft
	} from '../form.ts';
	import { OTHER_UNIT, knownSaleUnit, saleUnitChoice, saleUnitOptions, saleUnitPayload, unitWords } from '../units.ts';
	import { discardUploads, imageAccept, uploadImageSet, type UploadedImage } from '../images.ts';
	import type { CategoryTab } from '../categories.ts';
	import type { PresentationDraft, ProductDraft, TierDraft, VariantDraft } from '../types.ts';

	type Bucket = Parameters<typeof uploadImageSet>[0];

	interface Props {
		initial: ProductDraft;
		db: AdminDb;
		bucket: Bucket;
		supabaseUrl: string;
		/** Categorías reales de la tienda (las ocultas al final). */
		categories: readonly CategoryTab[];
		/** Recarga el producto desde la base (tras un conflicto de revisión). */
		reload: () => Promise<ProductDraft | null>;
		onfinish: (result: 'created' | 'updated' | 'deleted') => void;
		onclose: () => void;
	}
	let { initial, db, bucket, supabaseUrl, categories, reload, onfinish, onclose }: Props = $props();

	/** Tiempo máximo de espera antes de devolver el control a la pantalla. */
	const SAVE_LIMIT_MS = 45_000;
	const UPLOAD_LIMIT_MS = 90_000;
	/** Pasado este tiempo se ofrece «Dejar de esperar». */
	const SLOW_AFTER_MS = 6_000;
	const tabs = ['Datos', 'Precios', 'Variantes', 'Visible'] as const;

	// svelte-ignore state_referenced_locally
	let draft = $state<ProductDraft>(structuredClone($state.snapshot(initial)) as ProductDraft);
	// svelte-ignore state_referenced_locally
	let baseline = $state(draftSnapshot(draft));
	// svelte-ignore state_referenced_locally
	let sub = $state(initial.isNew ? 'Catálogo' : 'Editar producto');
	// svelte-ignore state_referenced_locally
	let heading = $state(initial.isNew ? 'Nuevo producto' : initial.name);
	let tab = $state(0);
	let saving = $state(false);
	let deleting = $state(false);
	let uploading = $state(false);
	let slow = $state(false);
	/** Problema de validación: se muestra en el pie, en rojo. */
	let hint = $state<string | null>(null);
	/** Error del servidor o de la foto: recuadro dentro de la pestaña. */
	let error = $state<string | null>(null);
	let conflict = $state(false);
	let attempted = $state(false);
	let confirm = $state<null | 'cancel' | 'delete' | { variant: VariantDraft } | { pack: PresentationDraft }>(null);
	let input: HTMLInputElement | undefined = $state();
	let pane: HTMLElement | undefined = $state();
	let pickTarget = $state<VariantDraft | null>(null);
	let draggingVariant: string | null = null;
	let waiting = $state<AbortController | null>(null);
	let slowTimer: ReturnType<typeof setTimeout> | undefined;
	/** Fotos subidas en esta sesión (nunca las que ya estaban guardadas en la base). */
	let sessionUploads: UploadedImage[] = [];

	/** Unidad de venta: opción del selector («Otra…» abre el texto libre). */
	// svelte-ignore state_referenced_locally
	let unitChoice = $state(saleUnitChoice(draft.unitLabel).choice);
	// svelte-ignore state_referenced_locally
	let unitCustom = $state(saleUnitChoice(draft.unitLabel).custom);
	function syncUnit() {
		const next = saleUnitChoice(draft.unitLabel);
		unitChoice = next.choice;
		unitCustom = next.custom;
	}
	function chooseUnit(value: string) {
		unitChoice = value;
		// Si coincide con lo guardado (aunque esté en minúsculas) se conserva tal cual: así no se reescribe.
		draft.unitLabel = value === OTHER_UNIT ? unitCustom : saleUnitPayload(value, draft.raw?.family.sale_unit);
	}
	const words = $derived(unitWords(draft.unitLabel));

	/** Unidad propia de una variante: '' = igual que el producto; «Otra…» abre el texto libre. */
	function variantUnitChoice(variant: VariantDraft): string {
		if (variant.unitOther) return OTHER_UNIT;
		return variant.unit === '' ? '' : (knownSaleUnit(variant.unit)?.value ?? OTHER_UNIT);
	}
	function chooseVariantUnit(variant: VariantDraft, value: string) {
		if (value === '') {
			variant.unit = '';
			variant.unitOther = false;
		} else if (value === OTHER_UNIT) {
			variant.unitOther = true;
			variant.unit = knownSaleUnit(variant.unit) ? '' : variant.unit;
		} else {
			variant.unitOther = false;
			variant.unit = value;
		}
	}
	/** Nota si la variante vende por otra unidad: sus precios son los del producto salvo que tenga propios. */
	function variantUnitNote(variant: VariantDraft): string | null {
		const own = variant.unit.trim();
		if (own === '' || own.toUpperCase() === draft.unitLabel.trim().toUpperCase()) return null;
		if (variant.raw?.variant.base_price != null || (variant.raw?.tiers.length ?? 0) > 0) return null;
		return `Usa los precios del producto por ${unitWords(own).one}; revisa que sean correctos.`;
	}
	/** Texto de los precios: «paquete completo» solo para paquetes. */
	const isPackUnit = $derived(words.one === 'paquete');

	/** Unidad de un precio (presentación): '' = paquete; «Otra…» abre el texto libre. */
	function packUnitChoice(pack: PresentationDraft): string {
		if (pack.saleUnitOther) return OTHER_UNIT;
		return pack.saleUnit === '' ? 'PAQUETE' : (knownSaleUnit(pack.saleUnit)?.value ?? OTHER_UNIT);
	}
	function choosePackUnit(pack: PresentationDraft, value: string) {
		if (value === 'PAQUETE') {
			pack.saleUnit = '';
			pack.saleUnitOther = false;
		} else if (value === OTHER_UNIT) {
			pack.saleUnitOther = true;
			pack.saleUnit = knownSaleUnit(pack.saleUnit) ? '' : pack.saleUnit;
		} else {
			pack.saleUnitOther = false;
			pack.saleUnit = value;
		}
	}

	/** Con variantes cada producto elige cómo pone sus precios; sin variantes queda englobado (un solo selector general). */
	const hasPriceChoice = $derived(draft.variants.length > 0);
	let scaleStash = $state<{ tiers: TierDraft[]; unitLabel: string; basePrice: string } | null>(null);
	let packStash = $state<PresentationDraft[] | null>(null);
	/** Aviso al pasar a «varios precios»: las escalas del producto no se guardan. */
	function choosePriceMode(multi: boolean) {
		if (multi === packs) return;
		if (multi) {
			scaleStash = { tiers: draft.tiers, unitLabel: draft.unitLabel, basePrice: draft.basePrice };
			draft.presentations = packStash ?? presentationsFromScale(draft);
			packStash = null;
			draft.tiers = [];
		} else {
			packStash = draft.presentations;
			const restored = scaleStash ?? { tiers: [], ...scaleFromPresentations(draft.presentations ?? []) };
			scaleStash = null;
			draft.unitLabel = restored.unitLabel;
			draft.basePrice = restored.basePrice;
			draft.tiers = restored.tiers;
			draft.presentations = null;
			syncUnit();
		}
	}

	const validation = $derived(validateDraft(draft));
	const fieldErrors = $derived(attempted ? validation.fields : {});
	const packs = $derived(draft.presentations !== null);
	const replacesScales = $derived(packs && draft.hadPresentations === false && (scaleStash?.tiers.length ?? 0) > 0);
	const noVariantEditor = $derived(hidesVariants(draft.slug));
	const busy = $derived(saving || uploading || deleting);
	const activePacks = $derived((draft.presentations ?? []).filter((pack) => pack.isActive).length);
	const dirty = $derived(draftSnapshot(draft) !== baseline);
	/** Opciones del selector: las categorías reales; si la del producto ya no existe, se conserva como opción. */
	const choices = $derived<CategoryTab[]>(
		categories.some((item) => item.slug === draft.category)
			? [...categories]
			: [...categories, { slug: draft.category, name: draft.category.replace(/[_-]/g, ' '), active: false }]
	);
	const emoji = $derived(draft.emoji || (moduleEmoji[draft.category] ?? '🎁'));
	const tone = $derived(draft.tone ?? toneFor(draft.slug || draft.name || 'nuevo'));
	const hasImage = $derived(draft.image.preview !== '' || draft.image.persisted !== '');
	/** Con variantes, el producto está disponible si alguna variante visible lo está. */
	const available = $derived(
		draft.variants.length === 0 || noVariantEditor
			? draft.stockStatus !== 'out_of_stock'
			: draft.variants.some((variant) => variant.active && variant.status !== 'out_of_stock')
	);

	const preview = (path: string): string | null => catalogImageUrl(path, supabaseUrl);

	function showTab(index: number, stay = false) {
		const top = stay ? (pane?.scrollTop ?? 0) : 0;
		tab = index;
		void tick().then(() => {
			if (pane) pane.scrollTop = top;
		});
	}

	/** Cancelación segura: con cambios pregunta antes de descartar; sin cambios cierra. */
	function requestCancel() {
		if (busy || confirm !== null) return;
		if (!dirty) closeEditor();
		else confirm = 'cancel';
	}

	function closeEditor() {
		// Las fotos subidas y nunca guardadas se borran del almacenamiento.
		for (const upload of sessionUploads) void discardUploads(bucket, upload);
		sessionUploads = [];
		onclose();
	}

	/** Borra del almacenamiento las fotos de esta sesión que ya no están en el borrador. */
	function cleanupUnused() {
		const used = new Set<string>();
		if (draft.image.replacement) used.add(draft.image.replacement.detailPath);
		for (const variant of draft.variants) if (variant.image.replacement) used.add(variant.image.replacement.detailPath);
		const stale = sessionUploads.filter((upload) => !used.has(upload.detailPath));
		sessionUploads = sessionUploads.filter((upload) => used.has(upload.detailPath));
		for (const upload of stale) void discardUploads(bucket, upload);
	}

	function startWaiting(): AbortController {
		waiting = new AbortController();
		slow = false;
		clearTimeout(slowTimer);
		slowTimer = setTimeout(() => (slow = true), SLOW_AFTER_MS);
		return waiting;
	}
	function stopWaiting() {
		clearTimeout(slowTimer);
		slow = false;
		waiting = null;
	}

	/** Frase en español claro; los errores de red o tiempo aclaran que lo escrito sigue ahí. */
	function describe(caught: unknown, action: string): string {
		if ((caught as { name?: unknown })?.name === 'AbortError') {
			return `Dejaste de esperar. Puede que el cambio sí se haya guardado: revisa el catálogo antes de volver a ${action}. Tus cambios siguen aquí.`;
		}
		if (caught instanceof AdminSaveError) {
			const kind = errorKind({ message: caught.detail });
			return kind === 'network' || kind === 'timeout' ? `${caught.message} Tus cambios siguen aquí.` : caught.message;
		}
		const kind = errorKind(caught);
		const base = humanError(caught, action);
		return kind === 'network' || kind === 'timeout' || kind === 'server' ? `${base} Tus cambios siguen aquí.` : base;
	}

	/** `problem()` del HTML: abre la pestaña del error, lo explica en el pie y enfoca el campo. */
	async function problem(index: number, message: string, selector: string) {
		showTab(index);
		hint = message;
		await tick();
		pane?.querySelector<HTMLElement>(selector)?.focus();
	}

	/** Primer error de validación, en el orden de las pestañas. */
	function firstProblem(): [number, string, string] | null {
		const fields = validation.fields;
		if (fields.name) return [0, 'Escribe un nombre.', '[data-field=name]'];
		if (fields.unitLabel) return [1, fields.unitLabel, '[data-testid="product-unit-custom"]'];
		if (fields.basePrice) return [1, `Revisa el precio por ${words.one}.`, '[data-money="-1"]'];
		for (const [index, tier] of draft.tiers.entries()) {
			if (fields[`tier:${tier.key}:quantity`]) return [1, 'Usa cantidades distintas mayores que 1.', `[data-q="${index}"]`];
			if (fields[`tier:${tier.key}:unitPrice`]) return [1, 'Revisa este precio.', `[data-money="${index}"]`];
		}
		for (const [index, pack] of (draft.presentations ?? []).entries()) {
			if (fields[`pack:${pack.key}:label`]) return [1, 'Escribe el nombre de la presentación.', `[data-pack="${index}"][data-k=label]`];
			if (fields[`pack:${pack.key}:quantity`]) return [1, 'Usa un número entero de unidades.', `[data-pack="${index}"][data-k=quantity]`];
			if (fields[`pack:${pack.key}:price`]) return [1, 'Revisa este precio.', `[data-pack="${index}"][data-k=price]`];
			if (fields[`pack:${pack.key}:unit`]) return [1, fields[`pack:${pack.key}:unit`]!, `[data-pack="${index}"][data-k=unit-custom]`];
		}
		if (validation.banner) return [1, validation.banner, '[data-money="-1"]'];
		for (const [index, variant] of draft.variants.entries()) {
			if (fields[`variant:${variant.key}:name`]) return [2, 'Indica el color o modelo.', `[data-v="${index}"][data-k=name]`];
			if (fields[`variant:${variant.key}:stock`]) return [2, fields[`variant:${variant.key}:stock`]!, `[data-v="${index}"][data-k=stock]`];
			if (fields[`variant:${variant.key}:unit`]) return [2, fields[`variant:${variant.key}:unit`]!, `[data-v="${index}"][data-k=unit-custom]`];
		}
		if (fields.stock) return [3, fields.stock, '[data-testid="product-stock"]'];
		return null;
	}

	async function save() {
		if (busy) return;
		attempted = true;
		error = null;
		conflict = false;
		const found = firstProblem();
		if (found) return void problem(...found);
		const slug = draft.isNew ? newProductSlug(draft) : draft.slug;
		if (slug === '') return void problem(0, 'Escribe un nombre o un código con letras o números.', '[data-field=name]');
		saving = true;
		hint = null;
		const control = startWaiting();
		try {
			await withTimeout(saveFamily(db, buildPayload(draft, slug)), SAVE_LIMIT_MS, control.signal);
			cleanupUnused();
			onfinish(draft.isNew ? 'created' : 'updated');
		} catch (caught) {
			error = describe(caught, 'guardar el producto');
			conflict = caught instanceof AdminSaveError && caught.kind === 'conflict';
			hint = 'No se guardó. Revisa el aviso.';
			if (pane) pane.scrollTop = 0;
		} finally {
			stopWaiting();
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
				syncUnit();
				heading = fresh.name;
				error = null;
				hint = null;
				conflict = false;
				attempted = false;
				cleanupUnused();
			} else {
				error = 'El producto ya no existe en el catálogo.';
				conflict = false;
			}
		} catch (caught) {
			error = describe(caught, 'recargar el producto');
		} finally {
			saving = false;
		}
	}

	async function remove() {
		confirm = null;
		deleting = true;
		const control = startWaiting();
		try {
			await withTimeout(deleteFamily(db, draft.slug), SAVE_LIMIT_MS, control.signal);
			onfinish('deleted');
		} catch (caught) {
			error = describe(caught, 'eliminar el producto');
			if (pane) pane.scrollTop = 0;
			deleting = false;
		} finally {
			stopWaiting();
		}
	}

	/**
	 * Duplicar: borrador nuevo y oculto, sin reutilizar identificadores ni códigos.
	 * El original no cambia; las fotos se reutilizan por su ruta (no se copian archivos).
	 */
	function duplicate() {
		const copy = structuredClone($state.snapshot(draft)) as ProductDraft;
		const family = copy.raw?.family;
		copy.isNew = true;
		copy.slug = '';
		copy.name = `${copy.name} · Copia`.slice(0, 64);
		copy.sku = '';
		copy.isActive = false;
		// La cantidad es del producto original: la copia empieza sin límite.
		copy.stock = '';
		copy.raw = null;
		copy.image = {
			...copy.image,
			initial: '',
			replacement:
				copy.image.replacement ??
				(family?.cover_detail_path || family?.cover_thumb_path
					? { detailPath: family.cover_detail_path ?? copy.image.persisted, thumbPath: family.cover_thumb_path ?? copy.image.preview }
					: null)
		};
		copy.tiers = copy.tiers.map((tier) => ({ ...tier, key: nextKey('tier') }));
		copy.presentations = copy.presentations?.map((pack) => ({ ...pack, key: nextKey('pack') })) ?? null;
		copy.variants = copy.variants.map((variant) => {
			const row = variant.raw?.variant;
			return {
				...newVariantDraft(),
				name: variant.name,
				status: variant.status,
				active: variant.active,
				unit: variant.unit,
				unitOther: variant.unitOther,
				image: {
					...variant.image,
					initial: '',
					replacement:
						variant.image.replacement ??
						(row?.detail_path || row?.thumb_path ? { detailPath: row.detail_path ?? variant.image.persisted, thumbPath: row.thumb_path ?? variant.image.preview } : null)
				}
			};
		});
		draft = copy;
		syncUnit();
		heading = copy.name;
		sub = 'Nueva copia · Oculta';
		error = null;
		hint = null;
		showTab(0);
	}

	function pick(variant: VariantDraft | null) {
		if (busy) return;
		pickTarget = variant;
		input?.click();
	}

	function photoError(caught: unknown): string {
		if ((caught as { name?: unknown })?.name === 'AbortError') return 'Dejaste de esperar la foto. Puedes volver a elegirla.';
		if (errorKind(caught) !== 'unknown') return humanError(caught, 'subir la imagen');
		const text = caught instanceof Error ? caught.message : String(caught);
		return /imagen|archivo|foto|navegador|JPG|megap/i.test(text) ? text : humanError(caught, 'subir la imagen');
	}

	async function onFile(event: Event) {
		const element = event.currentTarget as HTMLInputElement;
		const file = element.files?.[0];
		element.value = '';
		if (!file) return;
		uploading = true;
		error = null;
		conflict = false;
		const target = pickTarget;
		const control = startWaiting();
		try {
			const folderId = draft.isNew ? normalizedDocumentId(draft.name) : draft.slug;
			const folder = target === null ? `products/${folderId}` : `products/${folderId}/variants`;
			const uploaded = await withTimeout(uploadImageSet(bucket, file, folder, control.signal), UPLOAD_LIMIT_MS, control.signal);
			sessionUploads.push(uploaded);
			const image = replaceImage(uploaded.detailPath, uploaded.thumbPath);
			if (target === null) draft.image = image;
			else target.image = image;
			// La foto subida antes en esta sesión y ya reemplazada se borra del almacenamiento.
			cleanupUnused();
		} catch (caught) {
			error = `No se pudo subir la imagen: ${photoError(caught)}`;
			if (pane) pane.scrollTop = 0;
		} finally {
			stopWaiting();
			uploading = false;
		}
	}

	/** «Quitar foto»: deshace la foto elegida en esta edición y vuelve a la guardada. */
	function undoPhoto() {
		draft.image = structuredClone($state.snapshot(initial.image));
		cleanupUnused();
	}

	async function addVariant() {
		const variant = newVariantDraft();
		if (draft.sku.trim() !== '') variant.sku = `${draft.sku.trim()}-${draft.variants.length + 1}`;
		draft.variants = [...draft.variants, variant];
		await tick();
		if (pane) pane.scrollTop = pane.scrollHeight;
		const fields = pane?.querySelectorAll<HTMLElement>('[data-k=name][data-v]');
		fields?.[fields.length - 1]?.focus();
	}

	async function addTierRow() {
		draft.tiers = addTier(draft.tiers, null);
		draft.tiers[draft.tiers.length - 1].quantity = '';
		await tick();
		if (pane) pane.scrollTop = pane.scrollHeight;
		const fields = pane?.querySelectorAll<HTMLElement>('[data-q]');
		fields?.[fields.length - 1]?.focus();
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

	/** Teclado (Alt+↑/↓ sobre la foto): mueve la variante sin arrastrar y conserva el foco. */
	async function nudgeVariant(event: KeyboardEvent, index: number) {
		if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
		event.preventDefault();
		const to = index + (event.key === 'ArrowUp' ? -1 : 1);
		if (busy || to < 0 || to >= draft.variants.length) return;
		const next = [...draft.variants];
		const [moved] = next.splice(index, 1);
		next.splice(to, 0, moved);
		draft.variants = next;
		await tick();
		document.querySelectorAll<HTMLElement>('.ee .variant .thumb')[to]?.focus();
	}

	/** Disponibilidad del producto; con variantes se aplica a todas las visibles. */
	function setAvailable(value: boolean) {
		if (draft.variants.length === 0 || noVariantEditor) {
			if (value && draft.stockStatus === 'out_of_stock') draft.stockStatus = 'in_stock';
			if (!value) draft.stockStatus = 'out_of_stock';
			return;
		}
		for (const variant of draft.variants) {
			if (!value) variant.status = 'out_of_stock';
			else if (variant.status === 'out_of_stock') variant.status = 'in_stock';
		}
	}

	function setVariantStock(variant: VariantDraft, value: boolean) {
		if (!value) variant.status = 'out_of_stock';
		else if (variant.status === 'out_of_stock') variant.status = 'in_stock';
	}

	function confirmRemoveVariant(variant: VariantDraft) {
		draft.variants = draft.variants.filter((item) => item !== variant);
		confirm = null;
		cleanupUnused();
	}

	function confirmRemovePack(pack: PresentationDraft) {
		draft.presentations = (draft.presentations ?? []).filter((item) => item !== pack);
		confirm = null;
	}

	// La etiqueta automática («Paquete (1.800 unidades)») sigue a la cantidad y la unidad mientras no se escriba a mano.
	const seenPacks = new Map<string, { quantity: string; unit: string }>();
	$effect(() => {
		for (const pack of draft.presentations ?? []) {
			const quantity = pack.contentQuantity;
			const unit = pack.contentUnit;
			const before = seenPacks.get(pack.key);
			seenPacks.set(pack.key, { quantity, unit });
			if (!before || (before.quantity === quantity && before.unit === unit)) continue;
			const next = autoPackLabel(quantity, unit);
			if (next !== null && (pack.label.trim() === '' || pack.label === autoPackLabel(before.quantity, before.unit))) pack.label = next;
		}
	});

	// Al escribir de nuevo se borra el aviso de validación del pie.
	$effect(() => {
		void draftSnapshot(draft);
		untrack(() => {
			if (!saving) hint = null;
		});
	});

	$effect(() => trackUnsaved('product', () => dirty));
</script>

{#snippet toggle(title: string, description: string, value: boolean, change: (next: boolean) => void, testid: string)}
	<div class="split">
		<div style:flex="1">
			<div class="section-title">{title}</div>
			<p class="caption">{description}</p>
		</div>
		<button type="button" class="switch" aria-label={title} aria-pressed={value} data-testid={testid} onclick={() => change(!value)}></button>
	</div>
{/snippet}

{#snippet segment(labels: readonly string[], index: number, choose: (index: number) => void, testid?: string, wrap = false)}
	<div class={['seg', wrap && 'wrap']} data-testid={testid}>
		{#each labels as label, position (label)}
			<button type="button" aria-pressed={position === index} onclick={() => choose(position)}>{label}</button>
		{/each}
	</div>
{/snippet}

<div class="ee" style:display="contents">
	<dialog class="panel" use:sheet={{ onclose: requestCancel }} aria-labelledby="editor-title" data-testid="product-editor">
		<div class="top">
			<div>
				<div class="kicker sub">{sub}</div>
				<h2 id="editor-title">{heading}</h2>
			</div>
			<button type="button" class="close" aria-label="Cerrar" disabled={busy} onclick={requestCancel}><EeIcon name="x" /></button>
		</div>
		<div class="content">
			<div class="seg tabs" role="group" aria-label="Secciones del producto" data-testid="editor-tabs">
				{#each tabs as label, index (label)}
					<button type="button" aria-pressed={index === tab} onclick={() => showTab(index)}>{label}</button>
				{/each}
			</div>
			<div class="pane" class:datos={tab === 0} bind:this={pane} data-testid="editor-scroll">
				{#if error}
					<div class="alert" role="alert" data-testid="editor-error" style:margin-bottom="12px">
						{error}
						{#if conflict}
							<p style:margin-top="4px">Al recargar se pierde lo que escribiste en este producto y se muestra lo último guardado.</p>
							<button type="button" class="quiet" data-testid="editor-reload" onclick={() => void recharge()}>Descartar mis cambios y recargar</button>
						{/if}
					</div>
				{/if}

				{#if tab === 0}
					<div class="media">
					<div class="pic-edit">
						<Photo src={preview(draft.image.preview)} label={draft.name.trim() || 'Imagen del producto'} {emoji} {tone} />
						<button type="button" class="lift" disabled={uploading} data-testid="product-photo" onclick={() => pick(null)}><EeIcon name="camera" />{uploading && pickTarget === null ? 'Subiendo…' : 'Cambiar foto'}</button>
					</div>
					{#if imageChanged(draft.image) && draft.image.replacement}
						<div class="row"><button type="button" class="quiet" onclick={undoPhoto}>Quitar foto</button></div>
					{/if}
					</div>
					<label
						>Nombre<input
							class="field"
							maxlength="64"
							data-field="name"
							placeholder="Nombre del producto"
							data-testid="product-name"
							aria-invalid={fieldErrors.name ? 'true' : undefined}
							bind:value={draft.name}
							oninput={() => (heading = draft.name.trim() || 'Producto')}
						/></label
					>
					<label>Código<input class="field" maxlength="25" data-field="code" placeholder="Ej. XS" data-testid="product-sku" bind:value={draft.sku} /></label>
					<div class="label">Categoría</div>
					{@render segment(
						choices.map((item) => (item.active ? item.name : `${item.name} (oculta)`)),
						choices.findIndex((item) => item.slug === draft.category),
						(index) => (draft.category = choices[index].slug),
						'product-category',
						choices.length > 3
					)}
					<label style:margin-top="14px"
						>Descripción<textarea data-field="description" placeholder="Lo que el cliente debe saber" maxlength="750" data-testid="product-description" bind:value={draft.description}></textarea></label
					>
					<label>Color<input class="field" maxlength="64" data-field="color" placeholder="Colores disponibles" data-testid="product-color" bind:value={draft.color} /></label>
				{:else if tab === 1}
					{#if hasPriceChoice}
						<div class="label section-title">¿Cómo pones los precios?</div>
						{@render segment(['Un precio con descuento por cantidad', 'Varios precios, cada uno con su unidad'], packs ? 1 : 0, (index) => choosePriceMode(index === 1), 'price-mode', true)}
						{#if replacesScales}<p class="caption" style:margin-top="8px" data-testid="scales-replaced">Los precios por cantidad se reemplazarán.</p>{/if}
					{/if}
					{#if packs && draft.presentations}
						<div class="row" style:margin-top={hasPriceChoice ? '14px' : undefined}><b class="section-title">Precios</b><span class="kicker">Cada uno con su unidad</span></div>
						<div data-testid="presentations">
							{#each draft.presentations as pack, index (pack.key)}
								<div class="pack" data-testid="presentation-row">
									<div class="pack-fields">
										<input class="field wide" aria-label="Nombre de la presentación {index + 1}" placeholder="Nombre" maxlength="60" data-pack={index} data-k="label" aria-invalid={fieldErrors[`pack:${pack.key}:label`] ? 'true' : undefined} bind:value={pack.label} />
										<select class="field" aria-label="Se vende por (presentación {index + 1})" data-testid="pack-unit" value={packUnitChoice(pack)} onchange={(event) => choosePackUnit(pack, event.currentTarget.value)}>
											{#each saleUnitOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
											<option value={OTHER_UNIT}>Otra…</option>
										</select>
										<div class="money"><span>S/</span><input class="field" inputmode="decimal" placeholder="0.00" aria-label="Precio de la presentación {index + 1}" data-pack={index} data-k="price" data-testid="pack-price" aria-invalid={fieldErrors[`pack:${pack.key}:price`] ? 'true' : undefined} bind:value={pack.price} /></div>
										{#if packUnitChoice(pack) === OTHER_UNIT}
											<input class="field wide" maxlength="20" placeholder="Ej. Bolsa" aria-label="¿Cuál? (presentación {index + 1})" data-pack={index} data-k="unit-custom" data-testid="pack-unit-custom" aria-invalid={fieldErrors[`pack:${pack.key}:unit`] ? 'true' : undefined} bind:value={pack.saleUnit} />
											{#if fieldErrors[`pack:${pack.key}:unit`]}<span class="error wide" role="alert">{fieldErrors[`pack:${pack.key}:unit`]}</span>{/if}
										{/if}
										{#if packUnitChoice(pack) === 'PAQUETE'}
											<input class="field" aria-label="¿Cuántas trae? (presentación {index + 1})" placeholder="¿Cuántas trae?" inputmode="numeric" maxlength="6" data-pack={index} data-k="quantity" data-testid="pack-quantity" aria-invalid={fieldErrors[`pack:${pack.key}:quantity`] ? 'true' : undefined} bind:value={pack.contentQuantity} />
											<input class="field" aria-label="Unidad de lo que trae (presentación {index + 1})" placeholder="Ej. varillas" maxlength="30" data-testid="pack-content-unit" bind:value={pack.contentUnit} />
										{/if}
									</div>
									<div class="vbtn">
										<button type="button" class="tiny" aria-label="{pack.isActive ? 'Ocultar' : 'Mostrar'} presentación {index + 1}" title="{pack.isActive ? 'Ocultar' : 'Mostrar'} presentación" disabled={pack.isActive && activePacks <= 1} onclick={() => (pack.isActive = !pack.isActive)}><EeIcon name={pack.isActive ? 'open' : 'eye'} /></button>
										<button type="button" class="tiny" aria-label="Quitar presentación {index + 1}" title="Quitar presentación" disabled={activePacks <= 1 && pack.isActive} onclick={() => (confirm = { pack })}><EeIcon name="trash" /></button>
									</div>
								</div>
							{/each}
						</div>
						<button type="button" class="quiet" onclick={() => (draft.presentations = [...(draft.presentations ?? []), newPresentation(draft.presentations ?? [])])}><EeIcon name="plus" />Agregar precio</button>
						<div class="note">Cada precio puede venderse por paquete, kilo, unidad u otra medida.</div>
					{:else}
						<label
							>Se vende por<select class="field" data-testid="product-unit" aria-label="Se vende por" value={unitChoice} onchange={(event) => chooseUnit(event.currentTarget.value)}>
								{#each saleUnitOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
								<option value={OTHER_UNIT}>Otra…</option>
							</select></label
						>
						{#if draft.variants.length > 0}<p class="caption" style:margin-top="6px">Las variantes usan esta unidad salvo que elijas otra en cada una.</p>{/if}
						{#if unitChoice === OTHER_UNIT}
							<label
								>¿Cuál?<input
									class="field"
									maxlength="20"
									placeholder="Ej. Bolsa"
									data-testid="product-unit-custom"
									aria-invalid={fieldErrors.unitLabel ? 'true' : undefined}
									bind:value={unitCustom}
									oninput={() => (draft.unitLabel = unitCustom)}
								/></label
							>
							{#if fieldErrors.unitLabel}<span class="error" role="alert">{fieldErrors.unitLabel}</span>{/if}
						{/if}
						<div class="row" style:margin-top="14px"><b class="section-title">Precio por cantidad</b><span class="kicker" data-testid="unit-kicker">Por {words.one}</span></div>
						<div class="tier">
							<div class="units" data-testid="unit-first-row">1 {words.one}</div>
							<div class="money"><span>S/</span><input class="field" inputmode="decimal" aria-label="Precio unitario" placeholder="0.00" data-money="-1" data-testid="product-base-price" aria-invalid={fieldErrors.basePrice ? 'true' : undefined} bind:value={draft.basePrice} /></div>
							<span class="tiny"></span>
						</div>
						<div data-testid="tiers">
							{#each draft.tiers as tier, index (tier.key)}
								<div class="tier" data-testid="tier-row">
									<div class="units">
										<input class="field" aria-label="Cantidad {index + 2}" inputmode="numeric" maxlength="5" data-q={index} data-testid="tier-quantity" aria-invalid={fieldErrors[`tier:${tier.key}:quantity`] ? 'true' : undefined} bind:value={tier.quantity} /><span data-testid="unit-many">{words.many}</span>
									</div>
									<div class="money"><span>S/</span><input class="field" inputmode="decimal" aria-label="Precio por {words.one} {index + 2}" placeholder="0.00" data-money={index} data-testid="tier-price" aria-invalid={fieldErrors[`tier:${tier.key}:unitPrice`] ? 'true' : undefined} bind:value={tier.unitPrice} /></div>
									<button type="button" class="tiny" aria-label="Quitar cantidad" title="Quitar cantidad" onclick={() => (draft.tiers = draft.tiers.filter((item) => item !== tier))}><EeIcon name="trash" /></button>
								</div>
							{/each}
						</div>
						<button type="button" class="quiet" onclick={() => void addTierRow()}><EeIcon name="plus" />Agregar cantidad</button>
						<div class="note">Indica el precio de cada {words.one} al comprar esa cantidad.{isPackUnit ? ' El importe corresponde al paquete completo.' : ''}</div>
					{/if}
					{@render toggle('Precio por revisar', 'La tienda muestra «A consultar» en lugar del precio.', draft.priceIsEstimate, (value) => (draft.priceIsEstimate = value), 'product-estimate')}
				{:else if tab === 2}
					{#if noVariantEditor}
						<div class="row"><b class="section-title">Sin variantes sueltas</b><span class="kicker">Por paquete</span></div>
						<p class="caption" style:margin-top="8px">Este producto se vende por presentaciones: edítalas en la pestaña Precios.</p>
					{:else}
						<div class="row"><b class="section-title">{draft.variants.length} {draft.variants.length === 1 ? 'variante' : 'variantes'}</b><span class="kicker">Color o modelo</span></div>
						{#each draft.variants as variant, index (variant.key)}
							<div
								class="variant"
								data-testid="variant-tile"
								data-slug={variant.slug}
								data-drop-id={variant.slug}
								role="group"
								aria-label="Variante {index + 1}"
								use:touchDrag={{ enabled: !busy && draft.variants.length > 1, delay: 320, onstart: () => (draggingVariant = variant.slug), ondrop: dropVariant }}
								ondragover={(event) => {
									if (draggingVariant) event.preventDefault();
								}}
								ondrop={(event) => {
									event.preventDefault();
									dropVariant(variant.slug);
								}}
							>
								<button
									type="button"
									class="thumb"
									draggable={!busy && draft.variants.length > 1}
									ondragstart={(event) => {
										event.dataTransfer?.setData('text/plain', variant.slug);
										draggingVariant = variant.slug;
									}}
									aria-label="Cambiar foto de variante {index + 1}"
									aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
									title="Toca para cambiar la foto · Arrastra o usa Alt+↑/↓ para ordenar"
									onkeydown={(event) => nudgeVariant(event, index)}
									disabled={uploading}
									onclick={() => pick(variant)}
								>
									<Photo src={preview(variant.image.preview)} label={variant.name} emoji={typeof variant.raw?.variant.attributes?.emoji === 'string' ? variant.raw.variant.attributes.emoji : emoji} tone={index % palettes.length} decorative />
									<EeIcon name="camera" />
								</button>
								<div class="vfields">
									<input class="field" aria-label="Nombre de variante {index + 1}" placeholder="Color o modelo" data-v={index} data-k="name" maxlength="40" data-testid="variant-name" aria-invalid={fieldErrors[`variant:${variant.key}:name`] ? 'true' : undefined} bind:value={variant.name} />
									<input class="field" placeholder="Código" aria-label="Código de variante {index + 1}" data-v={index} data-k="code" maxlength="20" data-testid="variant-sku" bind:value={variant.sku} />
									{@render segment(['Disponible', 'Agotado'], variant.status === 'out_of_stock' ? 1 : 0, (choice) => setVariantStock(variant, choice === 0), 'variant-status')}
									{#if !packs}
									<input class="field" inputmode="numeric" maxlength="6" placeholder="Cantidad (opcional)" aria-label="Cantidad disponible de variante {index + 1} (opcional)" data-v={index} data-k="stock" data-testid="variant-stock" aria-invalid={fieldErrors[`variant:${variant.key}:stock`] ? 'true' : undefined} bind:value={variant.stock} />
									{#if fieldErrors[`variant:${variant.key}:stock`]}<span class="error" role="alert">{fieldErrors[`variant:${variant.key}:stock`]}</span>{/if}
									<select class="field" aria-label="Se vende por (variante {index + 1})" data-testid="variant-unit" value={variantUnitChoice(variant)} onchange={(event) => chooseVariantUnit(variant, event.currentTarget.value)}>
										<option value="">Igual que el producto ({unitWords(draft.unitLabel).one.replace(/^./, (c) => c.toUpperCase())})</option>
										{#each saleUnitOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
										<option value={OTHER_UNIT}>Otra…</option>
									</select>
									{#if variantUnitChoice(variant) === OTHER_UNIT}
										<input class="field" maxlength="20" placeholder="Ej. Bolsa" aria-label="¿Cuál? (variante {index + 1})" data-v={index} data-k="unit-custom" data-testid="variant-unit-custom" aria-invalid={fieldErrors[`variant:${variant.key}:unit`] ? 'true' : undefined} bind:value={variant.unit} />
										{#if fieldErrors[`variant:${variant.key}:unit`]}<span class="error" role="alert">{fieldErrors[`variant:${variant.key}:unit`]}</span>{/if}
									{/if}
									{#if variantUnitNote(variant)}<p class="caption" data-testid="variant-unit-note">{variantUnitNote(variant)}</p>{/if}
									{/if}
								</div>
								<div class="vbtn">
									<button type="button" class="tiny" aria-label="{variant.active ? 'Ocultar' : 'Mostrar'} variante {index + 1}" title="{variant.active ? 'Ocultar' : 'Mostrar'} variante {index + 1}" data-testid="variant-visible" onclick={() => (variant.active = !variant.active)}><EeIcon name={variant.active ? 'open' : 'eye'} /></button>
									<button type="button" class="tiny" aria-label="Quitar variante {index + 1}" title="Quitar variante {index + 1}" data-testid="variant-remove" onclick={() => (confirm = { variant })}><EeIcon name="trash" /></button>
								</div>
							</div>
						{/each}
						<button type="button" class="quiet" data-testid="add-variant" onclick={() => void addVariant()}><EeIcon name="plus" />Agregar variante</button>
					{/if}
				{:else}
					{@render toggle('Visible en la tienda', 'Si lo apagas, solo lo verás en el panel.', draft.isActive, (value) => (draft.isActive = value), 'product-visible')}
					<div class="label section-title">Disponibilidad</div>
					<p class="caption" style:margin="5px 0 12px">Un producto agotado se muestra, pero no se puede pedir.</p>
					{@render segment(['Disponible', 'Agotado'], available ? 0 : 1, (choice) => setAvailable(choice === 0), 'product-status')}
					{#if !packs}
						<label for="product-stock" style:margin-top="16px">Cantidad disponible (opcional)</label>
						<input id="product-stock" class="field" inputmode="numeric" maxlength="6" placeholder="Sin límite" data-testid="product-stock" aria-invalid={fieldErrors.stock ? 'true' : undefined} bind:value={draft.stock} />
						{#if fieldErrors.stock}<span class="error" role="alert">{fieldErrors.stock}</span>{/if}
						<p class="caption" style:margin-top="6px">Tus clientes verán esta cantidad y no podrán pedir más. No baja sola: actualízala cuando vendas.{draft.variants.length > 0 && !noVariantEditor ? ' La comparten las variantes que no tengan su propia cantidad.' : ''}</p>
					{/if}
					{@render toggle('Destacar producto', 'Resáltalo entre los productos disponibles.', draft.isFeatured, (value) => (draft.isFeatured = value), 'product-featured')}
					{#if !draft.isNew}
						<button type="button" class="lift full" data-testid="product-duplicate" disabled={busy} onclick={duplicate}><EeIcon name="copy" />Duplicar producto</button>
						<button type="button" class="quiet danger" data-testid="product-delete" disabled={busy} onclick={() => (confirm = 'delete')}><EeIcon name="trash" />Eliminar producto</button>
					{/if}
				{/if}
			</div>
			<div class="editor-foot row">
				{#if slow}
					<span class="muted save-hint" role="status">Está tardando más de lo normal.</span>
					<button type="button" class="quiet" data-testid="stop-waiting" onclick={() => waiting?.abort()}>Dejar de esperar</button>
				{:else}
					<span class={['save-hint', hint ? 'error' : 'muted']} role="status" data-testid="save-hint"
						>{hint ?? (uploading ? 'Subiendo imagen…' : deleting ? 'Eliminando…' : saving ? 'Guardando…' : dirty ? 'Cambios sin guardar' : 'Sin cambios')}</span
					>
				{/if}
				<button type="button" class="solid" disabled={!dirty || busy} data-testid="save-product" onclick={() => void save()}><EeIcon name="save" />Guardar</button>
			</div>
		</div>
		<input bind:this={input} type="file" hidden accept={imageAccept} data-testid="image-input" onchange={onFile} />
	</dialog>
</div>

{#if confirm === 'cancel'}
	<ConfirmDialog
		title="¿Descartar los cambios?"
		message={draft.isNew ? 'Se descartará el producto nuevo y todo lo que escribiste.' : discardCopy.message || 'Se perderán los cambios que aún no has guardado.'}
		cancelLabel={discardCopy.keep}
		confirmLabel="Descartar"
		danger
		oncancel={() => (confirm = null)}
		onconfirm={closeEditor}
	/>
{:else if confirm === 'delete'}
	<ConfirmDialog
		title="¿Eliminar el producto?"
		message={`${draft.name} se quitará del catálogo junto con sus variantes.`}
		cancelLabel="Cancelar"
		confirmLabel="Eliminar"
		danger
		oncancel={() => (confirm = null)}
		onconfirm={() => void remove()}
	/>
{:else if confirm !== null && 'pack' in confirm}
	{@const pack = confirm.pack}
	<ConfirmDialog
		title="¿Quitar la presentación?"
		message={`«${pack.label.trim() || 'Esta presentación'}» se quitará cuando guardes.`}
		cancelLabel="Cancelar"
		confirmLabel="Quitar"
		danger
		oncancel={() => (confirm = null)}
		onconfirm={() => confirmRemovePack(pack)}
	/>
{:else if confirm !== null}
	{@const target = confirm.variant}
	<ConfirmDialog
		title="¿Quitar la variante?"
		message={`«${target.name.trim() || 'Esta variante'}» se quitará cuando guardes.`}
		cancelLabel="Cancelar"
		confirmLabel="Quitar"
		oncancel={() => (confirm = null)}
		onconfirm={() => confirmRemoveVariant(target)}
	/>
{/if}

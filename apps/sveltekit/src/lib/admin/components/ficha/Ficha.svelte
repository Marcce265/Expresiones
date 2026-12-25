<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { catalogImageUrl } from '#lib/catalog/images.ts';
	import { AdminSaveError, deleteFamily, saveFamily, withTimeout, type AdminDb } from '../../data.ts';
	import { errorKind, humanError } from '../../errors.ts';
	import { applyRows, bareMeasure, chipsFor, countWords, eachText, hasContent, hasOwnVariantPrices, isAvailable, isOne, isQuantityName, measures, missing, needsContent, newRow, packMeasures, priceMode, saleMeasures, setAvailable, setMeasure, totalText, uniqueSlug, type PriceRow } from '../../ficha.ts';
	import { cardsOf } from '../../fichas-cards.ts';
	import { carriesFiles, frameStyle, isPhotoFile, newFicha, photoUrl, readPhoto, worthKeeping, type Ficha, type LocalPhoto } from '../../fichas-store.ts';
	import { buildPayload, duplicateDraft, hidesVariants, newVariantDraft, normalizedDocumentId, replaceImage, validateDraft } from '../../form.ts';
	import { discardUploads, imageAccept, uploadImageSet, type PhotoFrame, type UploadedImage } from '../../images.ts';
	import type { CategoryTab } from '../../categories.ts';
	import { touchDrag } from '../../touch-drag.ts';
	import type { ProductDraft, VariantDraft } from '../../types.ts';
	import { trackUnsaved } from '../../unsaved.svelte.ts';
	import ConfirmDialog from '../ConfirmDialog.svelte';
	import { sheet } from '../ee/sheet.ts';
	import FichaIcon from './FichaIcon.svelte';
	import PhotoMover from './PhotoMover.svelte';

	type Bucket = Parameters<typeof uploadImageSet>[0];
	interface Props {
		initial: Ficha;
		db: AdminDb;
		bucket: Bucket;
		supabaseUrl: string;
		categories: readonly CategoryTab[];
		products: readonly CatalogProduct[];
		fichas: readonly Ficha[];
		/** Identificadores ya usados en la base, también los ocultos. */
		slugs: readonly string[];
		/** `false`: este navegador no deja guardar borradores; se pierden al cerrar. */
		persistent: boolean;
		/** Aviso con el que se abre («3 fotos listas…»). */
		greeting?: string | null;
		/** Guarda el borrador; termina cuando ya está en el equipo. */
		onchange: (ficha: Ficha) => Promise<void>;
		onclose: () => void;
		onopen: (id: string) => void;
		onadd: () => void;
		/** Abre una ficha recién creada (duplicado). */
		oncreate: (ficha: Ficha, greeting: string) => void;
		/** Crea un borrador por foto; devuelve cuántas se pudieron leer. */
		onphotos: (files: File[], open: boolean) => Promise<number>;
		onpublished: (ficha: Ficha) => void;
		/** Borra el borrador (o los cambios sin publicar). */
		ondiscard: (ficha: Ficha) => void;
		ondeleted: (ficha: Ficha) => void;
		/** Editor de pestañas, con lo escrito hasta aquí. Solo para el desarrollador. */
		onfull?: (ficha: Ficha, draft: ProductDraft, uploads: UploadedImage[]) => void;
		/** Descarta lo escrito y vuelve a leer el producto. */
		onreload: (ficha: Ficha) => Promise<void>;
	}
	let { initial, db, bucket, supabaseUrl, categories, products, fichas, slugs, persistent, greeting = null, onchange, onclose, onopen, onadd, oncreate, onphotos, onpublished, ondiscard, ondeleted, onfull, onreload }: Props = $props();

	const SAVE_LIMIT_MS = 45_000;
	const UPLOAD_LIMIT_MS = 90_000;
	const OTHER = '+';
	/** Destino del selector de fotos: cada una será una variante nueva. */
	const NEW_VARIANTS = '+variantes';
	/** Más variantes que estas se ven al tocar «Ver todas». */
	const FEW_VARIANTS = 12;

	// svelte-ignore state_referenced_locally
	const start = initial;
	let draft = $state<ProductDraft>(structuredClone(start.draft));
	let rows = $state<PriceRow[]>(structuredClone(start.rows));
	// Las fotos son objetos inmutables: se reemplazan enteras.
	let cover = $state.raw<LocalPhoto | null>(start.cover);
	let colors = $state.raw<Record<string, LocalPhoto>>(start.colors);
	let tried = start.tried;

	interface Step {
		draft: ProductDraft;
		rows: PriceRow[];
		cover: LocalPhoto | null;
		colors: Record<string, LocalPhoto>;
	}
	let history = $state.raw<Step[]>([]);
	/** Cómo estaba todo al entrar en un campo: la primera letra crea un paso para deshacer. */
	let before: Step | null = null;

	let busy = $state<null | 'photo' | 'publish' | 'delete' | 'full'>(null);
	/** Foto que se está subiendo: se cuenta en la barra y, si falla, se dice cuál fue. */
	let sending = $state<{ label: string; index: number; total: number } | null>(null);
	/** Lo que falta para publicar; al corregirlo desaparecen la marca y su aviso. */
	let gap = $state<string | null>(null);
	let gapText = $state('');
	function clearGap() {
		if (gap !== null) toast = null;
		gap = null;
	}
	let toast = $state<string | null>(null);
	let failure = $state<{ message: string; conflict: boolean } | null>(null);
	let confirm = $state<null | 'delete'>(null);
	/** Variante abierta (su `slug`). */
	let openVariant = $state<string | null>(null);
	let allVariants = $state(false);
	/**
	 * Foto que se está moviendo: la del producto (`slug` nulo) o la de una variante. Guarda la foto porque una ya
	 * publicada se baja para moverla y no cuenta como cambio hasta que se mueve de verdad.
	 */
	let moving = $state.raw<{ slug: string | null; photo: LocalPhoto; stored: boolean } | null>(null);
	let draggingVariant: string | null = null;
	let wide = $state(false);
	let moreOpen = $state(false);
	let dropping = $state(false);
	let sheetNode: HTMLElement | undefined = $state();
	let picker: HTMLInputElement | undefined = $state();
	/** Color que espera foto; `null` = la foto del producto. */
	let target: string | null = null;
	/** Fotos ya subidas en esta visita: un reintento no las vuelve a subir. */
	const uploads = new Map<LocalPhoto, UploadedImage>();
	let keepUploads = false;
	/** Un intento quedó sin respuesta: la base pudo guardarlo, y sus fotos ya no se borran nunca. */
	let maybeSaved = false;
	let done = false;

	const stored = $derived(catalogImageUrl(draft.image.persisted || draft.image.preview, supabaseUrl));
	const hasPhoto = $derived(cover !== null || stored !== null);
	const mode = $derived(priceMode(draft));
	const chips = $derived(chipsFor(rows));
	const ownPrices = $derived(hasOwnVariantPrices(draft));
	const words = $derived(countWords(rows));
	const withColors = $derived(!hidesVariants(draft.slug));
	const shownVariants = $derived(allVariants || draft.variants.length <= FEW_VARIANTS + 1 ? draft.variants : draft.variants.slice(0, FEW_VARIANTS));
	const variantIndex = $derived(draft.variants.findIndex((variant) => variant.slug === openVariant));
	const available = $derived(isAvailable(draft));
	const cards = $derived(cardsOf(draft.category, products, fichas, supabaseUrl));
	const categoryName = $derived(categories.find((item) => item.slug === draft.category)?.name ?? 'tu catálogo');

	const current = (): Ficha => ({ ...start, draft: $state.snapshot(draft) as ProductDraft, rows: $state.snapshot(rows) as PriceRow[], cover, colors, tried });
	const changed = $derived.by(() => {
		void cover;
		void colors;
		return worthKeeping(current());
	});
	/** Guardados en curso: hasta que terminan no se dice «guardado». */
	let saving = $state(false);
	const status = $derived(
		busy === 'publish' ? (sending && sending.total > 1 ? `Subiendo foto ${sending.index} de ${sending.total}…` : 'Publicando…') : busy === 'delete' ? 'Eliminando…' : busy === 'photo' ? 'Leyendo la foto…' : busy === 'full' ? 'Abriendo…'
		: persistent && changed && saving ? 'Guardando…'
		: !persistent && changed ? 'Sin publicar. Si cierras el panel, se pierde'
		: draft.isNew ? (changed ? 'Borrador guardado en este equipo' : 'Producto nuevo')
		: changed ? 'Cambios sin publicar' : draft.isActive ? 'Publicado en tu tienda' : 'Oculto: solo lo ves tú'
	);

	// ── Guardado automático del borrador ────────────────────────────────────────
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending = false;
	let turn = 0;
	let first = true;
	function flush() {
		clearTimeout(timer);
		if (!pending || done) return;
		pending = false;
		const mine = ++turn;
		void onchange(current()).finally(() => mine === turn && !pending && (saving = false));
	}
	$effect(() => {
		void JSON.stringify(draft);
		void JSON.stringify(rows);
		void cover;
		void colors;
		untrack(() => {
			if (first) {
				first = false;
				return;
			}
			pending = true;
			saving = true;
			clearTimeout(timer);
			timer = setTimeout(flush, 250);
		});
	});
	onDestroy(() => {
		flush();
		clearTimeout(toastTimer);
		if (!keepUploads) for (const upload of uploads.values()) void discardUploads(bucket, upload);
	});
	$effect(() => trackUnsaved('ficha', () => busy === 'publish' || (!persistent && changed)));

	// ── Avisos dentro de la ficha ───────────────────────────────────────────────
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	function say(message: string) {
		toast = message;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = null), 7000);
	}
	// svelte-ignore state_referenced_locally
	if (greeting !== null) say(greeting);

	const fieldOf = (name: string) => sheetNode?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`) ?? null;
	async function focusOn(name: string) {
		await tick();
		const node = fieldOf(name);
		node?.focus({ preventScroll: true });
		node?.scrollIntoView({ block: 'center' });
	}

	// ── Deshacer ────────────────────────────────────────────────────────────────
	const capture = (): Step => ({ draft: $state.snapshot(draft) as ProductDraft, rows: $state.snapshot(rows) as PriceRow[], cover, colors });
	function step(from: Step = capture()) {
		history = [...history.slice(-59), from];
		before = null;
	}
	function undo() {
		const last = history.at(-1);
		if (!last || busy) return;
		history = history.slice(0, -1);
		before = null;
		({ cover, colors } = last);
		draft = last.draft;
		rows = last.rows;
		if (!movingPhoto) moving = null;
		clearGap();
	}
	const onFocus = (event: FocusEvent) => {
		if ((event.target as HTMLElement).matches('input, textarea, select')) before = capture();
	};
	function onInput(event: Event) {
		if ((event.target as HTMLElement).matches('input[type=file]')) return;
		if (before !== null) step(before);
		clearGap();
		failure = null;
	}

	/** Al terminar un cambio, el siguiente en el mismo campo es otro paso para deshacer. */
	const onChange = () => (before = capture());

	// ── Fotos ───────────────────────────────────────────────────────────────────
	const photoProblem = (caught: unknown) => (caught instanceof Error && errorKind(caught) === 'unknown' ? caught.message : humanError(caught, 'leer la foto'));
	async function receive(list: Iterable<File>, color: string | null = null) {
		const files = [...list].filter(isPhotoFile);
		if (files.length === 0 || busy) return;
		if (color === NEW_VARIANTS) {
			await addVariantPhotos(files);
			return;
		}
		if (color !== null) {
			await readInto(files[0]!, (photo) => (colors = { ...colors, [color]: photo }));
			return;
		}
		// Una foto cambia la de esta ficha; varias, la primera es de esta (si no tenía) y las demás son productos nuevos.
		const own = files.length === 1 || !hasPhoto ? files.shift()! : null;
		if (own) {
			const ok = await readInto(own, (photo) => (cover = photo));
			if (ok && files.length === 0 && draft.name.trim() === '') void focusOn('name');
		}
		if (files.length > 0) {
			busy = 'photo';
			const count = await onphotos(files, false);
			busy = null;
			if (count > 0) say(count === 1 ? 'La otra foto quedó como borrador' : `Las otras ${count} fotos quedaron como borradores`);
		}
	}
	async function readInto(file: File, put: (photo: LocalPhoto) => void): Promise<boolean> {
		busy = 'photo';
		failure = null;
		try {
			const photo = await readPhoto(file);
			moving = null;
			step();
			put(photo);
			clearGap();
			return true;
		} catch (caught) {
			failure = { message: `No se pudo usar esa foto. ${photoProblem(caught)}`, conflict: false };
			return false;
		} finally {
			busy = null;
		}
	}
	function pick(color: string | null = null) {
		if (busy || !picker) return;
		target = color;
		picker.multiple = color === NEW_VARIANTS || (color === null && !hasPhoto);
		picker.value = '';
		picker.click();
	}
	/** Abre el modo de mover. La foto ya publicada se baja; al publicar se sube la versión encuadrada. */
	async function startMoving(slug: string | null) {
		if (busy) return;
		const own = slug === null ? cover : colors[slug];
		if (own) {
			moving = { slug, photo: own, stored: false };
			return;
		}
		const image = slug === null ? draft.image : draft.variants.find((variant) => variant.slug === slug)?.image;
		const url = image ? catalogImageUrl(image.persisted || image.preview, supabaseUrl) : null;
		if (url === null) return;
		busy = 'photo';
		failure = null;
		try {
			const response = await fetch(url);
			if (!response.ok) throw new Error('No se pudo abrir la foto guardada.');
			const blob = await response.blob();
			const photo = await readPhoto(new File([blob], `${normalizedDocumentId(draft.name) || 'foto'}.webp`, { type: blob.type || 'image/webp' }));
			if (slug === openVariant) moving = { slug, photo, stored: true };
		} catch (caught) {
			failure = { message: humanError(caught, 'abrir la foto guardada'), conflict: false };
		} finally {
			busy = null;
		}
	}
	/** La foto que se mueve: la de la ficha si ya cambió (o se deshizo) y, si no, la que se bajó. */
	const movingPhoto = $derived(moving && ((moving.slug === null ? cover : colors[moving.slug]) ?? (moving.stored ? moving.photo : null)));
	function setFrame(frame: PhotoFrame, fresh: boolean) {
		if (!moving || !movingPhoto) return;
		if (fresh) step();
		const next = { ...movingPhoto, zoom: frame.zoom, x: frame.x, y: frame.y };
		if (moving.slug === null) cover = next;
		else colors = { ...colors, [moving.slug]: next };
		failure = null;
	}

	// ── Precios ─────────────────────────────────────────────────────────────────
	/** Lo primero que falta en la fila: la medida, cuántas trae o el precio. */
	const nextField = (row: PriceRow) => `${row.measure === '' ? 'measure' : mode === 'units' && row.contains === '' && row.key !== rows[0]?.key ? 'contains' : 'price'}:${row.key}`;
	function addPrice(measure: string | null) {
		step();
		const row = measure === null ? setMeasure(newRow(), null) : newRow(measure);
		rows = [...rows, row];
		void focusOn(nextField(row));
	}
	/** La primera fila ofrece cómo se vende una sola; las demás, nombres de cantidades. La que ya tiene la fila siempre se ve. */
	function optionsFor(row: PriceRow, isTier: boolean): string[] {
		const base = rows[0]?.measure;
		const list: readonly string[] = mode === 'packs' ? measures : isTier ? packMeasures.filter((measure) => measure !== base || measure === row.measure) : saleMeasures;
		return list.includes(row.measure) ? [...list] : [row.measure, ...list];
	}
	function removePrice(row: PriceRow) {
		step();
		rows = rows.filter((item) => item.key !== row.key);
	}
	function chooseMeasure(row: PriceRow, value: string) {
		rows = rows.map((item) => (item.key === row.key ? setMeasure($state.snapshot(item) as PriceRow, value === OTHER ? null : value) : item));
		const changedRow = rows.find((item) => item.key === row.key);
		if (changedRow) void focusOn(nextField(changedRow));
	}
	function toggleRow(row: PriceRow) {
		step();
		rows = rows.map((item) => (item.key === row.key ? { ...item, active: !item.active } : item));
	}

	// ── Variantes (colores o modelos) ───────────────────────────────────────────
	const variantPhoto = (variant: VariantDraft) => {
		const photo = colors[variant.slug];
		return photo ? photoUrl(photo) : catalogImageUrl(variant.image.preview || variant.image.persisted, supabaseUrl);
	};
	/** Lo que conviene ver sin abrirla. */
	const variantState = (variant: VariantDraft) => (!variant.active ? 'Oculta' : variant.status === 'out_of_stock' ? 'Agotada' : mode === 'units' && variant.stock.trim() !== '' ? `Quedan ${variant.stock.trim()}` : null);
	function showVariant(slug: string) {
		clearGap();
		moving = null;
		openVariant = slug;
		if (draft.variants.find((variant) => variant.slug === slug)?.name.trim() === '') void focusOn(`color:${slug}`);
	}
	function closeVariant() {
		moving = null;
		openVariant = null;
	}
	function addVariant() {
		if (busy) return;
		step();
		const variant = newVariantDraft();
		draft.variants = [...draft.variants, variant];
		allVariants = true;
		showVariant(variant.slug);
	}
	/** Varias fotos a la vez: una variante por foto, y se abre la primera para ponerle nombre. */
	async function addVariantPhotos(files: File[]) {
		busy = 'photo';
		failure = null;
		const from = capture();
		const added: VariantDraft[] = [];
		const photos: Record<string, LocalPhoto> = {};
		let problem: unknown = null;
		const stamp = Date.now();
		for (const [index, file] of files.entries()) {
			try {
				const photo = await readPhoto(file);
				const variant = newVariantDraft(`variante-${stamp}-${index}`);
				photos[variant.slug] = photo;
				added.push(variant);
			} catch (caught) {
				problem = caught;
			}
		}
		busy = null;
		if (problem !== null) failure = { message: `${files.length - added.length === 1 ? 'Una foto no se pudo usar' : `${files.length - added.length} fotos no se pudieron usar`}. ${photoProblem(problem)}`, conflict: false };
		if (added.length === 0) return;
		step(from);
		draft.variants = [...draft.variants, ...added];
		colors = { ...colors, ...photos };
		allVariants = true;
		showVariant(added[0]!.slug);
	}
	function removeVariant(variant: VariantDraft) {
		step();
		closeVariant();
		draft.variants = draft.variants.filter((item) => item.slug !== variant.slug);
		const { [variant.slug]: _removed, ...rest } = colors;
		colors = rest;
		say(`Quitaste ${variant.name.trim() || 'la variante'}. Con la flecha de arriba la recuperas`);
	}
	function moveVariant(from: number, to: number) {
		if (busy || from < 0 || to < 0 || from === to || to >= draft.variants.length) return;
		step();
		const next = [...draft.variants];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved!);
		draft.variants = next;
	}
	const indexOfVariant = (slug: string | null) => draft.variants.findIndex((variant) => variant.slug === slug);
	function dropVariant(slug: string) {
		moveVariant(indexOfVariant(draggingVariant), indexOfVariant(slug));
		draggingVariant = null;
	}
	function setVariantAvailable(variant: VariantDraft, value: boolean) {
		step();
		if (!value) variant.status = 'out_of_stock';
		else if (variant.status === 'out_of_stock') variant.status = 'in_stock';
	}
	const nextNameless = $derived(draft.variants.find((variant) => variant.name.trim() === '' && variant.slug !== openVariant)?.slug ?? null);

	// ── Publicar, duplicar, eliminar ────────────────────────────────────────────
	const explain = (caught: unknown, action: string) =>
		caught instanceof AdminSaveError ? caught.message : /imagen|archivo|navegador|megap/i.test(caught instanceof Error ? caught.message : '') ? (caught as Error).message : humanError(caught, action);

	/** Sube las fotos nuevas y devuelve el borrador con sus rutas. */
	async function withUploads(source: ProductDraft, folderId: string): Promise<ProductDraft> {
		const waiting = [cover, ...source.variants.map((variant) => colors[variant.slug])].filter((photo) => photo && !uploads.has(photo)).length;
		let index = 0;
		const send = async (photo: LocalPhoto, folder: string, label: string) => {
			let result = uploads.get(photo);
			if (!result) {
				sending = { label, index: ++index, total: waiting };
				const control = new AbortController();
				result = await withTimeout(uploadImageSet(bucket, photo.file, folder, control.signal, photo), UPLOAD_LIMIT_MS).catch((caught) => {
					control.abort();
					throw caught;
				});
				uploads.set(photo, result);
			}
			return replaceImage(result.detailPath, result.thumbPath);
		};
		const image = cover ? await send(cover, `products/${folderId}`, 'la foto del producto') : source.image;
		const variants = [];
		for (const variant of source.variants) {
			const photo = colors[variant.slug];
			variants.push(photo ? { ...variant, image: await send(photo, `products/${folderId}/variants`, `la foto de «${variant.name.trim()}»`) } : variant);
		}
		sending = null;
		return { ...source, image, variants };
	}

	function chooseSlug(source: ProductDraft): string {
		if (!source.isNew) return source.slug;
		const name = `${source.name}|${source.sku}`;
		if (tried?.name !== name) tried = { name, slug: uniqueSlug(source, slugs) };
		return tried.slug;
	}

	async function publish() {
		if (busy) return;
		failure = null;
		const input = { draft: $state.snapshot(draft) as ProductDraft, rows: $state.snapshot(rows) as PriceRow[], hasPhoto };
		const problem = missing(input);
		if (problem) {
			gap = problem.field;
			gapText = problem.message;
			const [kind, slug] = [problem.field.slice(0, problem.field.indexOf(':')), problem.field.slice(problem.field.indexOf(':') + 1)];
			if (['color', 'vstock'].includes(kind)) {
				allVariants = true;
				openVariant = slug;
			}
			if (problem.field === 'stock') moreOpen = true;
			say(problem.message);
			await focusOn(problem.field);
			return;
		}
		const ready = applyRows(input.draft, input.rows);
		const check = validateDraft(ready);
		const wrong = check.banner ?? Object.values(check.fields)[0];
		if (wrong) {
			failure = { message: wrong, conflict: false };
			return;
		}
		const slug = chooseSlug(ready);
		if (slug === '') {
			gap = 'name';
			say('Escribe un nombre que tenga letras o números');
			await focusOn('name');
			return;
		}
		busy = 'publish';
		flush();
		try {
			const final = await withUploads(ready, slug);
			// Desde aquí la base puede quedarse con las fotos aunque la respuesta no llegue: ya no se borran.
			keepUploads = true;
			await withTimeout(saveFamily(db, buildPayload(final, slug)), SAVE_LIMIT_MS);
			done = true;
			clearTimeout(timer);
			onpublished(current());
		} catch (caught) {
			// Si la base lo rechazó, las fotos subidas no se usan y se pueden borrar al salir.
			const rejected = caught instanceof AdminSaveError && !['network', 'timeout', 'server'].includes(errorKind({ message: caught.detail }));
			if (keepUploads && !rejected) maybeSaved = true;
			keepUploads = maybeSaved;
			failure = { message: `No se publicó. ${explain(caught, sending ? `subir ${sending.label}` : 'publicar el producto')} Lo que escribiste sigue aquí.`, conflict: caught instanceof AdminSaveError && caught.kind === 'conflict' };
			pending = true;
			busy = null;
			sending = null;
			flush();
		}
	}

	async function openFull() {
		if (busy || !onfull) return;
		busy = 'full';
		failure = null;
		flush();
		try {
			const ready = applyRows($state.snapshot(draft) as ProductDraft, $state.snapshot(rows) as PriceRow[]);
			const final = await withUploads(ready, ready.slug || normalizedDocumentId(ready.name) || 'nuevo');
			keepUploads = true;
			onfull(current(), final, [...uploads.values()]);
		} catch (caught) {
			failure = { message: explain(caught, sending ? `subir ${sending.label}` : 'subir la foto'), conflict: false };
			sending = null;
			busy = null;
		}
	}

	function duplicate() {
		if (busy) return;
		flush();
		const source = applyRows($state.snapshot(draft) as ProductDraft, $state.snapshot(rows) as PriceRow[]);
		const copy = duplicateDraft(source, { suffix: draft.name.trim() === '' ? '' : ' (copia)', active: true });
		const ficha = newFicha(start.user, copy, cover);
		copy.variants.forEach((variant, index) => {
			const photo = colors[source.variants[index]!.slug];
			if (photo) ficha.colors[variant.slug] = photo;
		});
		oncreate(ficha, 'Copia lista. Cambia solo lo distinto');
	}

	async function remove() {
		confirm = null;
		busy = 'delete';
		try {
			await withTimeout(deleteFamily(db, draft.slug), SAVE_LIMIT_MS);
			done = true;
			ondeleted(current());
		} catch (caught) {
			failure = { message: explain(caught, 'eliminar el producto'), conflict: false };
			busy = null;
		}
	}
	function discard() {
		if (busy) return;
		done = true;
		ondiscard(current());
	}
	async function reload() {
		done = true;
		busy = 'photo';
		try {
			await onreload(current());
		} catch (caught) {
			done = false;
			busy = null;
			failure = { message: humanError(caught, 'leer el producto'), conflict: true };
		}
	}
	function close() {
		if (busy === 'publish' || busy === 'delete' || confirm !== null) return;
		flush();
		onclose();
	}
	function go(id: string) {
		if (busy || id === start.id) return;
		flush();
		onopen(id);
	}

	/** Una miniatura que no carga deja ver el fondo, no el icono de imagen rota. */
	const hide = (event: Event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden');

	/** El aviso sale arriba: se lleva la vista hasta él aunque se esté más abajo. */
	const reveal = (node: HTMLElement) => node.scrollIntoView({ block: 'center' });

	/** El nombre crece con el texto, también donde `field-sizing` no existe. */
	function grow(node: HTMLTextAreaElement) {
		$effect(() => {
			void draft.name;
			node.style.height = 'auto';
			node.style.height = `${node.scrollHeight}px`;
		});
	}
</script>

<svelte:window
	ondragover={(event) => {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dropping = confirm === null && openVariant === null;
	}}
	ondragleave={(event) => {
		if (event.relatedTarget === null) dropping = false;
	}}
	ondrop={(event) => {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dropping = false;
		if (confirm === null) void receive(event.dataTransfer!.files, openVariant);
	}}
	onpaste={(event) => {
		if (!event.clipboardData?.files.length || confirm !== null) return;
		event.preventDefault();
		void receive(event.clipboardData.files, openVariant);
	}}
	onkeydown={(event) => {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !(event.target as HTMLElement).matches('input, textarea')) {
			event.preventDefault();
			undo();
		}
	}}
	onpagehide={flush}
/>
<svelte:document onvisibilitychange={flush} />

{#snippet howTo()}
	<p class="nota como"><span class="solo-dedo">Arrastra para mover. Dos dedos o las esquinas para acercar.</span><span class="solo-raton">Arrastra para mover. La rueda o las esquinas para acercar.</span></p>
{/snippet}

<dialog class="fv" use:sheet={{ onclose: () => (moving ? (moving = null) : close()) }} aria-label={draft.isNew ? 'Producto nuevo' : `Editar ${draft.name}`} data-testid="ficha" bind:offsetWidth={null, (width) => (wide = (width ?? 0) >= 760)}>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="ed" bind:this={sheetNode} tabindex="-1" data-autofocus onfocusin={onFocus} oninput={onInput} onchange={onChange}>
		<header class="top">
			<button type="button" class="ico" aria-label="Volver al catálogo" data-testid="ficha-close" onclick={close}><FichaIcon name="atras" /></button>
			<span class="estado" role="status" data-testid="ficha-status">{status}</span>
			<button type="button" class="ico" aria-label="Deshacer" title="Deshacer" data-keep-moving data-testid="ficha-undo" disabled={history.length === 0 || busy !== null} onclick={undo}><FichaIcon name="deshacer" /></button>
			<button type="button" class="btn" data-testid="ficha-publish" disabled={busy !== null || (!draft.isNew && !changed)} onclick={() => void publish()}>Publicar</button>
		</header>

		<div class="cuerpo" data-drag-scroll>
			<div class="lienzo" data-drag-scroll>
				{#if failure}
					<div class="error" role="alert" data-testid="ficha-error" use:reveal>
						{failure.message}
						{#if failure.conflict}
							<button type="button" class="link" data-testid="ficha-reload" onclick={() => void reload()}>Descartar mis cambios y ver lo último</button>
						{/if}
					</div>
				{/if}
				<div class="hoja">
					<div class="im" data-testid="ficha-photo">
						{#if cover ?? (moving?.slug === null && movingPhoto)}
							<PhotoMover photo={(cover ?? movingPhoto)!} active={moving?.slug === null} disabled={busy !== null} label="la foto del producto" onopen={() => void startMoving(null)} onframe={setFrame} ondone={() => (moving = null)} />
						{:else if stored}
							<img src={stored} alt="Foto del producto" draggable="false" />
							<button type="button" class="tocar" aria-label="Mover la foto del producto" data-testid="photo-move" disabled={busy !== null} onclick={() => void startMoving(null)}></button>
						{:else}
							<button type="button" class={['vacia', gap === 'photo' && 'falta']} data-field="photo" disabled={busy !== null} onclick={() => pick()}>
								<FichaIcon name="camara" size={44} />Pon la foto<small class="solo-ancho">Arrástrala, pégala con Ctrl+V o haz clic</small><small class="solo-cel">Tómala o elígela de tu galería</small>
							</button>
						{/if}
						{#if hasPhoto && moving?.slug !== null}<span class="pista" aria-hidden="true"><FichaIcon name="mover" size={16} />Toca para mover</span>{/if}
					</div>
					{#if hasPhoto}
						<div class="herramientas">
							{#if moving?.slug === null}
								{@render howTo()}
								<button type="button" class="chip fuerte" data-testid="photo-done" onclick={() => (moving = null)}>Listo</button>
							{:else}
								<button type="button" class="link" data-testid="ficha-change-photo" disabled={busy !== null} onclick={() => pick()}><FichaIcon name="camara" />Cambiar</button>
							{/if}
						</div>
					{/if}

					<textarea class={['t', 'nombre', gap === 'name' && 'falta']} rows="1" maxlength="64" placeholder="Escribe el nombre" aria-label="Nombre" data-field="name" data-testid="ficha-name" use:grow value={draft.name} oninput={(event) => (draft.name = event.currentTarget.value.replace(/\n/g, ''))} onkeydown={(event) => event.key === 'Enter' && event.preventDefault()}></textarea>

					<p class="titulo">{mode === 'packs' ? 'Precio total de cada medida' : rows.length > 1 ? `Precio de cada ${words.one}, según la cantidad` : 'Precio'}</p>
					{#each rows as row, index (row.key)}
						{@const name = row.measure.trim().toLowerCase() || 'esta medida'}
						{@const isTier = mode === 'units' && index > 0}
						{@const bare = row.measure === bareMeasure}
						<div class="fila" role="group" aria-label="Precio {index + 1}" data-testid="ficha-price-row">
							<div class="linea">
								{#if row.other}
									<input class={['otra', gap === `measure:${row.key}` && 'falta']} maxlength="20" placeholder="Escribe la medida" aria-label="Medida" data-field="measure:{row.key}" bind:value={row.measure} />
								{:else}
									<select class={[gap === `measure:${row.key}` && 'falta']} aria-label="Medida" data-field="measure:{row.key}" value={row.measure} onchange={(event) => chooseMeasure(row, event.currentTarget.value)}>
										{#each optionsFor(row, isTier) as measure (measure)}<option value={measure}>{measure === bareMeasure ? 'Cantidad' : measure}</option>{/each}
										<option value={OTHER}>Otra medida…</option>
									</select>
								{/if}
								<span aria-hidden="true">S/</span>
								<input class={['t', 'precio', gap === `price:${row.key}` && 'falta']} inputmode="decimal" maxlength="9" placeholder="0.00" aria-label={isTier ? `Precio de cada ${words.one} en ${name}` : `Precio de ${name}`} data-field="price:{row.key}" bind:value={row.price} />
								{#if isTier || (mode === 'packs' && rows.length > 1)}<button type="button" class="ico" aria-label="Quitar el precio de {name}" onclick={() => removePrice(row)}><FichaIcon name="x" /></button>{:else if rows.length > 1}<span class="hueco" aria-hidden="true"></span>{/if}
							</div>
							{#if mode === 'units' && index === 0 && isQuantityName(row.measure)}<p class="nota" data-testid="ficha-base-note">Aquí va lo que cuesta una sola. Elige «Unidad» y agrega {name} abajo, con cuántas trae.</p>{/if}
							{#if isTier}
								<label class="trae">{bare ? 'Desde' : 'Son'}<input class={['t', gap === `contains:${row.key}` && 'falta']} inputmode="numeric" maxlength="6" placeholder="¿?" aria-label={bare ? 'Desde cuántas' : `Cuántas trae ${name}`} data-field="contains:{row.key}" bind:value={row.contains} />{words.many}<b>{totalText(row, rows[0]) ?? ''}</b></label>
							{:else if mode === 'units' ? isOne(row) : !hasContent(row.measure)}
								<p class="trae">Trae <strong>1</strong> unidad</p>
							{:else if mode === 'packs' || !isQuantityName(row.measure)}
								<label class="trae">Trae<input class={['t', gap === `contains:${row.key}` && 'falta']} inputmode="numeric" maxlength="6" placeholder="¿?" aria-label="Cuántas trae {name}" data-field="contains:{row.key}" bind:value={row.contains} />{row.contains.trim() === '1' ? 'unidad' : 'unidades'}<b>{eachText(row) ?? (row.contains.trim() === '' && !needsContent(row.measure) ? '(opcional)' : '')}</b></label>
							{/if}
							{#if mode === 'packs' && rows.length > 1}
								<p class="nota ver">{row.active ? '' : 'Oculto en la tienda.'}<button type="button" class="link" disabled={row.active && rows.filter((item) => item.active).length < 2} onclick={() => toggleRow(row)}>{row.active ? 'Ocultar' : 'Mostrar'}<span class="oculto"> el precio de {name}</span></button></p>
							{/if}
						</div>
					{/each}
					{#if draft.priceIsEstimate}<p class="nota">La tienda muestra «A consultar» en lugar del precio.</p>{/if}
					{#if ownPrices}<p class="nota">Algunas variantes ya tienen su propio precio; estos valen para las demás.</p>{/if}
					<div class="mas">
						{#each chips as measure (measure)}<button type="button" class="chip" onclick={() => addPrice(measure)}><FichaIcon name="mas" size={17} />{measure}</button>{/each}
						<button type="button" class="chip" onclick={() => addPrice(null)}><FichaIcon name="mas" size={17} />Otro precio</button>
					</div>

					{#if withColors}
						<section class="variantes" aria-label="Variantes" data-testid="ficha-variants">
							<p class="titulo">Variantes{draft.variants.length > 0 ? ` · ${draft.variants.length}` : ''} <small>colores o modelos</small></p>
							<div class="mas">
								<button type="button" class="chip fuerte" data-testid="ficha-add-color" disabled={busy !== null} onclick={addVariant}><FichaIcon name="mas" size={17} />Agregar variante</button>
								<button type="button" class="chip" data-testid="ficha-add-photos" disabled={busy !== null} onclick={() => pick(NEW_VARIANTS)}><FichaIcon name="fotos" size={18} />Varias fotos</button>
							</div>
							{#if draft.variants.length > 0}
								<div class="colores" data-testid="ficha-colors">
									{#each shownVariants as variant, index (variant.key)}
										{@const image = variantPhoto(variant)}
										{@const state = variantState(variant)}
										<button
											type="button"
											class={['color', !variant.active && 'apagado', [`color:${variant.slug}`, `vstock:${variant.slug}`].includes(gap ?? '') && 'falta']}
											data-testid="ficha-color"
											data-drop-id={variant.slug}
											aria-label={`Variante ${variant.name.trim() || `${index + 1}, sin nombre`}${state ? ` (${state.toLowerCase()})` : ''}`}
											draggable={busy === null && draft.variants.length > 1}
											use:touchDrag={{ enabled: busy === null && draft.variants.length > 1, delay: 320, onstart: () => (draggingVariant = variant.slug), ondrop: dropVariant }}
											ondragstart={(event) => {
												event.dataTransfer?.setData('text/plain', variant.slug);
												draggingVariant = variant.slug;
											}}
											ondragend={() => (draggingVariant = null)}
											ondragover={(event) => draggingVariant && event.preventDefault()}
											ondrop={(event) => {
												if (!draggingVariant) return;
												event.preventDefault();
												dropVariant(variant.slug);
											}}
											onclick={() => showVariant(variant.slug)}
										>
											<span class="im">{#if image}<img src={image} alt="" loading="lazy" style={colors[variant.slug] && frameStyle(colors[variant.slug]!)} onerror={hide} />{:else}<FichaIcon name="camara" />{/if}</span>
											<span class={['nom', variant.name.trim() === '' && 'sin']}>{variant.name.trim() || 'Sin nombre'}</span>
											{#if state}<small>{state}</small>{/if}
										</button>
									{/each}
								</div>
								{#if shownVariants.length < draft.variants.length}
									<button type="button" class="link todas" data-testid="ficha-all-variants" onclick={() => (allVariants = true)}>Ver las {draft.variants.length} variantes<FichaIcon name="abajo" /></button>
								{:else if draft.variants.length > 1}
									<p class="nota">Toca una para cambiarla. Mantén presionada y arrastra para ordenar.</p>
								{/if}
							{/if}
						</section>
					{/if}
				</div>
			</div>

			<details class="opciones" data-testid="ficha-more" open={wide || moreOpen} ontoggle={(event) => { if (!wide) moreOpen = event.currentTarget.open; }}>
				<summary tabindex={wide ? -1 : undefined}>Más opciones <FichaIcon name="abajo" /></summary>
				<div class="caja">
					<p class="nota">Todo esto es opcional.</p>
					<label>Catálogo
						<select class="f" data-testid="ficha-category" bind:value={draft.category}>
							{#if !categories.some((item) => item.slug === draft.category)}<option value={draft.category}>{draft.category}</option>{/if}
							{#each categories as item (item.slug)}<option value={item.slug}>{item.name}{item.active ? '' : ' (oculto)'}</option>{/each}
						</select>
					</label>
					<label>Descripción<textarea class="f" rows="3" maxlength="750" placeholder="Lo que el cliente debe saber" data-testid="ficha-description" bind:value={draft.description}></textarea></label>
					<div class="dos" role="group" aria-label="Disponibilidad">
						<button type="button" class="chip" aria-pressed={available} data-testid="ficha-available" onclick={() => { step(); draft = setAvailable($state.snapshot(draft) as ProductDraft, true); }}>Disponible</button>
						<button type="button" class="chip" aria-pressed={!available} data-testid="ficha-soldout" onclick={() => { step(); draft = setAvailable($state.snapshot(draft) as ProductDraft, false); }}>Agotado</button>
					</div>
					{#if mode === 'packs'}
						<p class="nota">Con varias medidas no se lleva una cuenta de cuántos quedan: usa Disponible o Agotado.</p>
					{:else}
						<label>¿Cuántos te quedan?<input class={['f', gap === 'stock' && 'falta']} inputmode="numeric" maxlength="6" placeholder="Sin límite" data-field="stock" data-testid="ficha-stock" bind:value={draft.stock} /></label>
						<p class="nota">Tus clientes ven esta cantidad y no pueden pedir más. No baja sola: cámbiala cuando vendas.{withColors && draft.variants.length > 0 ? ' La comparten las variantes que no tengan la suya.' : ''}</p>
					{/if}
					<label>Código<input class="f" maxlength="25" placeholder="Ej. BR-01" data-testid="ficha-sku" bind:value={draft.sku} /></label>
					<label class="visible"><input type="checkbox" data-testid="ficha-visible" bind:checked={draft.isActive} />Mostrar en la tienda</label>
					<label class="visible"><input type="checkbox" data-testid="ficha-featured" bind:checked={draft.isFeatured} />Destacar entre los productos</label>
					<label class="visible"><input type="checkbox" data-testid="ficha-estimate" bind:checked={draft.priceIsEstimate} /><span>Precio a consultar<small>La tienda no muestra el precio</small></span></label>
					<div class="acciones">
						<button type="button" class="link" data-testid="ficha-duplicate" disabled={busy !== null} onclick={duplicate}><FichaIcon name="copia" />Duplicar producto</button>
						{#if onfull}<button type="button" class="link" data-testid="ficha-full" disabled={busy !== null} onclick={() => void openFull()}><FichaIcon name="lista" />Edición completa</button>{/if}
						{#if !draft.isNew && changed}<button type="button" class="link" data-testid="ficha-discard" disabled={busy !== null} onclick={discard}><FichaIcon name="deshacer" />Descartar mis cambios</button>{/if}
						<button type="button" class="link" data-testid="ficha-delete" disabled={busy !== null} onclick={() => (draft.isNew ? discard() : (confirm = 'delete'))}><FichaIcon name="basura" />Eliminar</button>
					</div>
				</div>
			</details>
		</div>

		<nav class="tira" aria-label="Productos de {categoryName}" data-testid="ficha-strip">
			<button type="button" class="pagina nueva" aria-label="Agregar otro producto" disabled={busy !== null} onclick={() => { flush(); onadd(); }}><span class="im"><FichaIcon name="mas" /></span><small>Agregar</small></button>
			{#each cards as card (card.id)}
				<button type="button" class={['pagina', card.badge && 'pendiente']} aria-current={card.id === start.id ? 'true' : undefined} aria-label={card.badge ? `${card.name} (${card.badge.toLowerCase()})` : card.name} onclick={() => go(card.id)}>
					<span class="im">{#if card.image}<img src={card.image} alt="" loading="lazy" style={card.style} onerror={hide} />{:else}<FichaIcon name="camara" />{/if}</span><small>{card.name}</small>
				</button>
			{/each}
		</nav>
		{#if variantIndex >= 0}
			{@const variant = draft.variants[variantIndex]!}
			{@const image = variantPhoto(variant)}
			{@const name = variant.name.trim() || 'esta variante'}
			{@const wrong = gap !== null && gap.endsWith(`:${variant.slug}`) ? gapText : null}
			<!-- Dentro de la ficha para que deshacer y el guardado automático también valgan aquí. -->
			<dialog class="va" use:sheet={{ onclose: () => (moving ? (moving = null) : closeVariant()) }} aria-label="Variante {variantIndex + 1} de {draft.variants.length}" data-testid="ficha-variant">
				<header>
					<b>Variante {variantIndex + 1} de {draft.variants.length}</b>
					<button type="button" class="ico" aria-label="Cerrar la variante" onclick={closeVariant}><FichaIcon name="x" /></button>
				</header>
				<div class="dentro">
					{#if wrong || failure}<p class="error" role="alert" data-testid="variant-problem">{wrong ?? failure?.message}</p>{/if}
					{#if moving?.slug === variant.slug && movingPhoto}
						<div class="im grande"><PhotoMover photo={movingPhoto} active label="la foto de {name}" onopen={() => {}} onframe={setFrame} ondone={() => (moving = null)} /></div>
						{@render howTo()}
					{:else}
					<div class="cara">
						<div class="retrato">
							<button type="button" class="im" aria-label="{image ? 'Mover' : 'Poner'} la foto de {name}" data-testid="variant-photo" disabled={busy !== null} onclick={() => (image ? void startMoving(variant.slug) : pick(variant.slug))}>{#if image}<img src={image} alt="" style={colors[variant.slug] && frameStyle(colors[variant.slug]!)} onerror={hide} />{:else}<FichaIcon name="camara" size={30} />{/if}<span>{busy === 'photo' ? 'Leyendo…' : image ? 'Mover' : 'Poner foto'}</span></button>
							{#if image}<button type="button" class="link" data-testid="variant-change-photo" disabled={busy !== null} onclick={() => pick(variant.slug)}><FichaIcon name="camara" size={17} />Cambiar</button>{/if}
						</div>
						<label>Nombre<input class={['f', gap === `color:${variant.slug}` && 'falta']} maxlength="40" placeholder="Ej. Rojo coral" data-field="color:{variant.slug}" data-testid="ficha-variant-name" bind:value={variant.name} /></label>
					</div>
					<div class="dos" role="group" aria-label="Disponibilidad de {name}">
						<button type="button" class="chip" aria-pressed={variant.status !== 'out_of_stock'} onclick={() => setVariantAvailable(variant, true)}>Disponible</button>
						<button type="button" class="chip" aria-pressed={variant.status === 'out_of_stock'} onclick={() => setVariantAvailable(variant, false)}>Agotada</button>
					</div>
					<div class="par">
						{#if mode === 'units'}<label>¿Cuántas quedan?<input class={['f', gap === `vstock:${variant.slug}` && 'falta']} inputmode="numeric" maxlength="6" placeholder="Opcional" data-field="vstock:{variant.slug}" data-testid="ficha-variant-stock" bind:value={variant.stock} /></label>{/if}
						<label>Código<input class="f" maxlength="20" placeholder="Opcional" data-testid="ficha-variant-sku" bind:value={variant.sku} /></label>
					</div>
					<label class="visible"><input type="checkbox" data-testid="ficha-variant-visible" bind:checked={variant.active} />Mostrar en la tienda</label>
					<div class="acciones">
						{#if draft.variants.length > 1}
							<button type="button" class="link" disabled={variantIndex === 0} onclick={() => moveVariant(variantIndex, variantIndex - 1)}><FichaIcon name="izq" />Mover antes</button>
							<button type="button" class="link" disabled={variantIndex === draft.variants.length - 1} onclick={() => moveVariant(variantIndex, variantIndex + 1)}>Mover después<FichaIcon name="der" /></button>
						{/if}
						<button type="button" class="link" data-testid="ficha-variant-remove" onclick={() => removeVariant(variant)}><FichaIcon name="basura" />Quitar variante</button>
					</div>
					{/if}
				</div>
				<footer>
					{#if moving}
						<button type="button" class="btn" data-testid="photo-done" onclick={() => (moving = null)}>Listo</button>
					{:else}
						<button type="button" class="chip" data-testid="ficha-variant-more" disabled={busy !== null} onclick={addVariant}><FichaIcon name="mas" size={17} />Otra variante</button>
						{#if nextNameless && variant.name.trim() !== ''}
							<button type="button" class="btn" data-testid="ficha-variant-next" onclick={() => showVariant(nextNameless!)}>Siguiente</button>
						{:else}
							<button type="button" class="btn" data-testid="ficha-variant-done" onclick={closeVariant}>Listo</button>
						{/if}
					{/if}
				</footer>
			</dialog>
		{/if}
		{#if toast}<div class="aviso" role="status" data-testid="ficha-toast">{toast}</div>{/if}
		{#if dropping}<div class="suelta" aria-hidden="true">Suelta tus fotos aquí.<br />Cada una será un producto</div>{/if}
	</div>
	<input bind:this={picker} type="file" hidden accept={imageAccept} data-testid="ficha-input" onchange={(event) => void receive(event.currentTarget.files ?? [], target)} />
</dialog>

{#if confirm === 'delete'}
	<ConfirmDialog title="¿Eliminar el producto?" message={`${draft.name} se quitará de tu tienda. No se puede deshacer.`} cancelLabel="Cancelar" confirmLabel="Eliminar" danger oncancel={() => (confirm = null)} onconfirm={() => void remove()} />
{/if}

<style>
	.fv {
		--crema: #fefaf4;
		--petalo: #f7e4e5;
		--pastel: #f5c6cf;
		--rosa: #b23a5b;
		--vino: #8a2945;
		--texto: #3b2529;
		--suave: #785e5e;
		--sep: #e9ddd6;
		--salvia: #5f6b4a;
		--error: #b42318;
		--som: 0 1px 2px #80523718, 0 4px 14px #80523714;
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: #f4ebe3;
		color: var(--texto);
		font: 500 16px/1.45 'Nunito Variable', 'EE Nunito Base', system-ui, sans-serif;
		overflow: hidden;
	}
	:global(body:has(dialog.fv[open])) {
		overflow: hidden;
	}
	.fv *,
	.fv *::before,
	.fv *::after {
		box-sizing: border-box;
		min-width: 0;
	}
	button,
	input,
	select,
	textarea {
		font: inherit;
		color: inherit;
		margin: 0;
	}
	button {
		border: 0;
		background: none;
		padding: 0;
		cursor: pointer;
		touch-action: manipulation;
	}
	button:disabled {
		cursor: default;
		opacity: 0.45;
	}
	p {
		margin: 0;
	}
	:focus-visible {
		outline: 3px solid #b23a5b88;
		outline-offset: 2px;
	}
	.ed {
		position: relative;
		height: 100%;
		display: grid;
		grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr);
		outline: 0;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: max(8px, env(safe-area-inset-top)) 10px 8px;
		background: var(--crema);
		box-shadow: 0 1px 0 var(--sep);
		z-index: 1;
	}
	.estado {
		flex: 1;
		font-size: 14px;
		color: var(--suave);
		line-height: 1.2;
		padding-left: 4px;
	}
	.ico {
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		border-radius: 99px;
		flex: none;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding: 0 18px;
		border-radius: 99px;
		font-weight: 800;
		background: var(--rosa);
		color: #fff;
		white-space: nowrap;
	}
	.cuerpo {
		overflow-y: auto;
		padding-bottom: 20px;
		overscroll-behavior: contain;
	}
	.lienzo {
		padding: 18px 16px 0;
	}
	.error {
		max-width: 430px;
		margin: 0 auto 14px;
		padding: 12px 16px;
		border-radius: 16px;
		background: #fff3f1;
		border: 1.5px solid var(--error);
		color: #7a1b12;
		font-weight: 600;
		font-size: 15px;
	}
	.hoja {
		background: #fff;
		border-radius: 26px;
		padding: 14px;
		max-width: 430px;
		margin: 0 auto;
		box-shadow: 0 2px 4px #80523715, 0 14px 36px #80523722;
	}
	.im {
		position: relative;
		aspect-ratio: 1;
		border-radius: 18px;
		overflow: hidden;
		background: var(--petalo);
		display: grid;
		place-items: center;
		color: var(--rosa);
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}
	.tocar {
		position: absolute;
		inset: 0;
		width: 100%;
		border-radius: inherit;
		cursor: grab;
	}
	.pista {
		position: absolute;
		left: 50%;
		bottom: 12px;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		border-radius: 99px;
		background: #fffffff0;
		color: var(--vino);
		font-size: 13px;
		font-weight: 800;
		white-space: nowrap;
		pointer-events: none;
	}
	.solo-raton {
		display: none;
	}
	.como {
		flex: 1;
		margin: 0;
	}
	.retrato {
		display: grid;
		justify-items: center;
	}
	.retrato .im {
		width: 108px;
	}
	.grande {
		width: 100%;
		max-width: 384px;
		margin: 0 auto;
	}
	.vacia {
		position: absolute;
		inset: 0;
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 16px;
		text-align: center;
		font-weight: 800;
		font-size: 19px;
		border: 2.5px dashed var(--rosa);
		border-radius: 18px;
		color: var(--vino);
	}
	.vacia small {
		font-weight: 600;
		font-size: 14px;
		color: var(--suave);
	}
	.herramientas {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-height: 44px;
		gap: 12px;
		margin-top: 10px;
	}
	.link {
		color: var(--vino);
		font-weight: 800;
		min-height: 44px;
		padding: 0 6px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.t {
		width: 100%;
		border: 2px solid transparent;
		border-radius: 12px;
		background: none;
		padding: 6px 8px;
		outline: 0;
	}
	.t:focus {
		border-color: var(--rosa);
		background: #fff9f8;
	}
	.t::placeholder {
		color: #8d7070;
		opacity: 1;
	}
	.nombre {
		font: 700 25px/1.18 'EE Fraunces', 'Fraunces Variable', Georgia, serif;
		margin-top: 8px;
		resize: none;
		display: block;
		overflow: hidden;
	}
	.titulo {
		font-weight: 800;
		font-size: 15px;
		color: var(--suave);
		padding: 8px 10px 2px;
	}
	.fila {
		padding: 8px 4px 8px 8px;
		border-top: 1px solid var(--sep);
	}
	.linea {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--rosa);
		font-weight: 800;
		font-size: 23px;
	}
	.linea select,
	.otra {
		flex: 1;
		font-size: 16px;
		font-weight: 800;
		border: 2px solid var(--petalo);
		background-color: var(--petalo);
		color: var(--vino);
		border-radius: 99px;
		padding: 0 4px 0 12px;
		height: 44px;
		text-overflow: ellipsis;
	}
	.otra {
		border-color: var(--pastel);
		background: #fff;
		outline: 0;
	}
	.otra:focus {
		border-color: var(--rosa);
	}
	.linea .precio {
		width: 92px;
		font-weight: 800;
		border-color: var(--sep);
		flex: none;
	}
	.linea .precio:focus {
		border-color: var(--rosa);
	}
	.hueco {
		width: 44px;
		flex: none;
	}
	@media (max-width: 400px) {
		.linea {
			gap: 4px;
			font-size: 20px;
		}
		.linea select {
			font-size: 15px;
		}
		.linea .precio {
			width: 86px;
		}
		.linea .ico,
		.hueco {
			width: 34px;
		}
	}
	.trae {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		font-size: 14px;
		font-weight: 600;
		color: var(--suave);
		padding: 5px 0 0 10px;
	}
	.trae .t {
		width: 68px;
		border-color: var(--sep);
		font-weight: 800;
		font-size: 16px;
		color: var(--texto);
		padding: 4px 8px;
		min-height: 40px;
	}
	.trae strong {
		color: var(--texto);
		font-weight: 800;
	}
	.trae b {
		color: var(--salvia);
		white-space: nowrap;
	}
	.t.falta,
	.otra.falta,
	.linea select.falta,
	.vacia.falta,
	.f.falta {
		border-color: var(--error);
		background-color: #fff3f1;
	}
	.nota {
		font-size: 14px;
		font-weight: 600;
		color: var(--suave);
		padding-left: 10px;
	}
	.mas {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 10px 8px 4px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 15px;
		border-radius: 99px;
		background: var(--petalo);
		color: var(--vino);
		font-weight: 800;
		font-size: 15px;
	}
	.chip[aria-pressed='true'] {
		background: var(--rosa);
		color: #fff;
	}
	.chip.fuerte {
		background: var(--rosa);
		color: #fff;
	}
	.variantes {
		margin-top: 10px;
		border-top: 1px solid var(--sep);
		padding-top: 6px;
	}
	.titulo small {
		font-size: 14px;
		font-weight: 600;
	}
	.colores {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
		gap: 8px 4px;
		padding: 10px 2px 6px;
	}
	.color {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 6px 2px;
		border: 2px solid transparent;
		border-radius: 16px;
		-webkit-touch-callout: none;
		user-select: none;
	}
	.color.falta {
		border-color: var(--error);
		background: #fff3f1;
	}
	.color.apagado {
		opacity: 0.55;
	}
	.color .im {
		border-radius: 99px;
		width: 66px;
	}
	.nom {
		width: 100%;
		font-size: 13px;
		font-weight: 700;
		line-height: 1.2;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.nom.sin {
		color: var(--error);
	}
	.color small {
		font-size: 12px;
		font-weight: 800;
		line-height: 1.2;
		color: var(--vino);
	}
	.todas {
		width: 100%;
		justify-content: center;
	}
	.ver {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.oculto {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.va {
		position: fixed;
		inset: auto 0 0;
		width: 100%;
		max-width: 460px;
		max-height: 92dvh;
		margin: 0 auto;
		padding: 0;
		border: 0;
		border-radius: 26px 26px 0 0;
		background: var(--crema);
		color: var(--texto);
		overflow: hidden;
	}
	.va[open] {
		display: flex;
		flex-direction: column;
	}
	.va::backdrop {
		background: #3b252966;
	}
	.va header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 8px 4px 20px;
		font-size: 17px;
	}
	.dentro {
		display: grid;
		gap: 14px;
		padding: 6px 20px 16px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.dentro .error {
		margin: 0;
	}
	.cara {
		display: grid;
		grid-template-columns: 108px 1fr;
		align-items: center;
		gap: 14px;
	}
	.cara .im span {
		position: absolute;
		inset: auto 0 0;
		padding: 4px 0;
		background: #fffffff0;
		color: var(--vino);
		font-size: 13px;
		font-weight: 800;
	}
	.par {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		gap: 12px;
	}
	.va footer {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		padding: 10px 20px max(12px, env(safe-area-inset-bottom));
		box-shadow: 0 -1px 0 var(--sep);
	}
	.va footer .btn {
		flex: 1;
		margin-left: auto;
		max-width: 190px;
	}
	.opciones {
		max-width: 430px;
		margin: 16px auto 0;
		padding: 0 16px;
	}
	summary {
		cursor: pointer;
		list-style: none;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 48px;
		font-weight: 800;
		color: var(--vino);
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.opciones[open] summary :global(svg) {
		transform: rotate(180deg);
	}
	.caja {
		background: var(--crema);
		border-radius: 22px;
		padding: 16px;
		display: grid;
		gap: 14px;
		box-shadow: var(--som);
	}
	.caja .nota {
		padding-left: 0;
	}
	.va label,
	.caja label {
		font-weight: 800;
		font-size: 15px;
		display: block;
	}
	.f {
		display: block;
		width: 100%;
		margin-top: 5px;
		border: 1.5px solid var(--sep);
		border-radius: 13px;
		background-color: #fff;
		padding: 10px 12px;
		min-height: 46px;
		outline: 0;
		font-size: 16px;
		font-weight: 500;
		resize: vertical;
	}
	.f:focus {
		border-color: var(--rosa);
	}
	.dos,
	.acciones {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
	}
	.va .visible,
	.caja .visible {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
	}
	.visible small {
		display: block;
		font-size: 13px;
		font-weight: 600;
		color: var(--suave);
	}
	.visible input {
		flex: none;
		width: 22px;
		height: 22px;
		accent-color: var(--rosa);
	}
	.tira {
		display: flex;
		gap: 9px;
		overflow-x: auto;
		padding: 10px 12px max(10px, env(safe-area-inset-bottom));
		background: var(--crema);
		box-shadow: 0 -1px 0 var(--sep);
	}
	.pagina {
		flex: none;
		width: 58px;
		position: relative;
		border-radius: 14px;
	}
	.pagina .im {
		border-radius: 12px;
	}
	.pagina[aria-current='true'] .im {
		outline: 3px solid var(--rosa);
		outline-offset: 2px;
	}
	.pagina.pendiente::after {
		content: '';
		position: absolute;
		right: -3px;
		top: -3px;
		width: 14px;
		height: 14px;
		border-radius: 9px;
		background: var(--texto);
		border: 2px solid #fff;
	}
	.pagina small {
		display: none;
	}
	.pagina.nueva .im {
		border: 2px dashed var(--rosa);
		background: none;
	}
	.aviso {
		position: absolute;
		z-index: 8;
		left: 50%;
		bottom: 104px;
		transform: translateX(-50%);
		width: max-content;
		max-width: calc(100% - 28px);
		padding: 14px 20px;
		border-radius: 18px;
		background: var(--texto);
		color: #fff;
		font-weight: 700;
		box-shadow: 0 8px 26px #0004;
		pointer-events: none;
	}
	.suelta {
		position: absolute;
		inset: 12px;
		z-index: 9;
		display: grid;
		place-items: center;
		padding: 20px;
		text-align: center;
		border: 4px dashed var(--rosa);
		border-radius: 26px;
		background: #fff3f3f2;
		color: var(--vino);
		font: 700 28px/1.2 'EE Fraunces', 'Fraunces Variable', Georgia, serif;
		pointer-events: none;
	}
	.solo-ancho {
		display: none;
	}
	@media (hover: hover) and (pointer: fine) {
		.solo-dedo {
			display: none;
		}
		.solo-raton {
			display: inline;
		}
	}
	@media (hover: hover) {
		.ico:hover:not(:disabled) {
			background: var(--petalo);
		}
		.btn:hover:not(:disabled) {
			background: var(--vino);
		}
		.link:hover:not(:disabled) {
			text-decoration: underline;
		}
		.t:hover:not(:focus, .falta) {
			border-color: var(--pastel);
		}
		.chip:hover:not([aria-pressed='true']) {
			background: var(--pastel);
		}
	}
	@media (max-width: 400px) {
		.btn {
			padding: 0 14px;
		}
		.linea .precio {
			width: 88px;
			font-size: 20px;
		}
	}
	@media (min-width: 760px) {
		.solo-ancho {
			display: block;
		}
		.solo-cel {
			display: none;
		}
		.ed {
			grid-template: auto minmax(0, 1fr) / 132px minmax(0, 1fr);
		}
		.top {
			grid-column: 1 / -1;
			padding: 8px 18px;
		}
		.tira {
			grid-area: 2 / 1;
			flex-direction: column;
			overflow: hidden auto;
			box-shadow: 1px 0 0 var(--sep);
			padding: 16px 20px;
			gap: 14px;
		}
		.pagina {
			width: 92px;
		}
		.pagina small {
			display: block;
			margin-top: 5px;
			font-size: 13px;
			font-weight: 700;
			line-height: 1.2;
			text-align: center;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.cuerpo {
			grid-area: 2 / 2;
			display: grid;
			grid-template-columns: minmax(0, 1fr) 330px;
			overflow: hidden;
			padding: 0;
		}
		.lienzo {
			overflow-y: auto;
			padding: 24px 30px;
		}
		.va {
			inset: 0;
			height: fit-content;
			margin: auto;
			border-radius: 26px;
		}
		.hoja {
			max-width: 384px;
		}
		.opciones {
			margin: 0;
			padding: 0;
			max-width: none;
			overflow-y: auto;
			background: var(--crema);
			box-shadow: -1px 0 0 var(--sep);
		}
		summary {
			justify-content: flex-start;
			padding: 14px 20px 0;
			pointer-events: none;
		}
		summary :global(svg) {
			display: none !important;
		}
		.caja {
			box-shadow: none;
			background: none;
			padding: 12px 20px 24px;
		}
		.aviso {
			bottom: 28px;
		}
	}
</style>

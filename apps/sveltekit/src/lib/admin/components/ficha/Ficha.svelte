<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { catalogImageUrl } from '#lib/catalog/images.ts';
	import { AdminSaveError, deleteFamily, saveFamily, withTimeout, type AdminDb } from '../../data.ts';
	import { errorKind, humanError } from '../../errors.ts';
	import { applyRows, bareMeasure, chipsFor, eachText, hasContent, hasOwnVariantPrices, isAvailable, measures, missing, newRow, packMeasures, priceMode, setAvailable, setMeasure, totalText, uniqueSlug, type PriceRow } from '../../ficha.ts';
	import { cardsOf } from '../../fichas-cards.ts';
	import { carriesFiles, frameStyle, isPhotoFile, newFicha, photoUrl, readPhoto, worthKeeping, type Ficha, type LocalPhoto } from '../../fichas-store.ts';
	import { buildPayload, duplicateDraft, hidesVariants, newVariantDraft, normalizedDocumentId, replaceImage, validateDraft } from '../../form.ts';
	import { discardUploads, imageAccept, uploadImageSet, type UploadedImage } from '../../images.ts';
	import type { CategoryTab } from '../../categories.ts';
	import type { ProductDraft } from '../../types.ts';
	import { unitWords } from '../../units.ts';
	import { trackUnsaved } from '../../unsaved.svelte.ts';
	import ConfirmDialog from '../ConfirmDialog.svelte';
	import { sheet } from '../ee/sheet.ts';
	import FichaIcon from './FichaIcon.svelte';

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
		/** Editor de pestañas, con lo escrito hasta aquí. */
		onfull: (ficha: Ficha, draft: ProductDraft, uploads: UploadedImage[]) => void;
		/** Descarta lo escrito y vuelve a leer el producto. */
		onreload: (ficha: Ficha) => Promise<void>;
	}
	let { initial, db, bucket, supabaseUrl, categories, products, fichas, slugs, persistent, greeting = null, onchange, onclose, onopen, onadd, oncreate, onphotos, onpublished, ondiscard, ondeleted, onfull, onreload }: Props = $props();

	const SAVE_LIMIT_MS = 45_000;
	const UPLOAD_LIMIT_MS = 90_000;
	const OTHER = '+';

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
	/** Lo que falta para publicar; al corregirlo desaparecen la marca y su aviso. */
	let gap = $state<string | null>(null);
	function clearGap() {
		if (gap !== null) toast = null;
		gap = null;
	}
	let toast = $state<string | null>(null);
	let failure = $state<{ message: string; conflict: boolean } | null>(null);
	let confirm = $state<null | 'delete'>(null);
	let wide = $state(false);
	let moreOpen = $state(false);
	let dropping = $state(false);
	let sheetNode: HTMLElement | undefined = $state();
	let photoBox: HTMLElement | undefined = $state();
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
	const lockedPrices = $derived(hasOwnVariantPrices(draft));
	const words = $derived(unitWords(rows[0]?.measure || 'unidad'));
	const withColors = $derived(!hidesVariants(draft.slug));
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
		busy === 'publish' ? 'Publicando…' : busy === 'delete' ? 'Eliminando…' : busy === 'photo' ? 'Leyendo la foto…' : busy === 'full' ? 'Abriendo…'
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
		picker.multiple = color === null && !hasPhoto;
		picker.value = '';
		picker.click();
	}
	/** La foto ya publicada se baja para poder acercarla; al publicar se sube la versión encuadrada. */
	async function adjustStored() {
		if (stored === null || busy) return;
		busy = 'photo';
		try {
			const response = await fetch(stored);
			if (!response.ok) throw new Error('No se pudo abrir la foto guardada.');
			const blob = await response.blob();
			busy = null;
			await readInto(new File([blob], `${normalizedDocumentId(draft.name) || 'foto'}.webp`, { type: blob.type || 'image/webp' }), (photo) => (cover = photo));
			void focusOn('zoom');
		} catch (caught) {
			failure = { message: humanError(caught, 'abrir la foto guardada'), conflict: false };
		} finally {
			busy = null;
		}
	}

	let drag: { x: number; y: number; from: LocalPhoto; spanX: number; spanY: number } | null = null;
	function dragStart(event: PointerEvent) {
		if (!cover || busy || !photoBox) return;
		const box = photoBox.clientWidth;
		const scale = (box / Math.min(cover.width, cover.height)) * cover.zoom;
		drag = { x: event.clientX, y: event.clientY, from: cover, spanX: cover.width * scale - box, spanY: cover.height * scale - box };
		if (drag.spanX < 1 && drag.spanY < 1) drag = null;
		else {
			photoBox.setPointerCapture(event.pointerId);
			step();
		}
	}
	function dragMove(event: PointerEvent) {
		if (!drag) return;
		const at = (value: number, moved: number, span: number) => (span < 1 ? value : Math.max(0, Math.min(100, value - (moved / span) * 100)));
		cover = { ...drag.from, x: at(drag.from.x, event.clientX - drag.x, drag.spanX), y: at(drag.from.y, event.clientY - drag.y, drag.spanY) };
	}
	function dragEnd() {
		if (drag && cover && cover.x === drag.from.x && cover.y === drag.from.y) history = history.slice(0, -1);
		drag = null;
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
	function removePrice(row: PriceRow) {
		step();
		rows = rows.filter((item) => item.key !== row.key);
	}
	function chooseMeasure(row: PriceRow, value: string) {
		rows = rows.map((item) => (item.key === row.key ? setMeasure($state.snapshot(item) as PriceRow, value === OTHER ? null : value) : item));
		const changedRow = rows.find((item) => item.key === row.key);
		if (changedRow) void focusOn(nextField(changedRow));
	}
	// ── Colores ─────────────────────────────────────────────────────────────────
	function addColor() {
		step();
		const variant = newVariantDraft();
		draft.variants = [...draft.variants, variant];
		void focusOn(`color:${variant.slug}`);
	}
	function removeColor(slug: string) {
		step();
		draft.variants = draft.variants.filter((variant) => variant.slug !== slug);
		const { [slug]: _removed, ...rest } = colors;
		colors = rest;
	}

	// ── Publicar, duplicar, eliminar ────────────────────────────────────────────
	const explain = (caught: unknown, action: string) =>
		caught instanceof AdminSaveError ? caught.message : /imagen|archivo|navegador|megap/i.test(caught instanceof Error ? caught.message : '') ? (caught as Error).message : humanError(caught, action);

	/** Sube las fotos nuevas y devuelve el borrador con sus rutas. */
	async function withUploads(source: ProductDraft, folderId: string): Promise<ProductDraft> {
		const send = async (photo: LocalPhoto, folder: string) => {
			let result = uploads.get(photo);
			if (!result) {
				const control = new AbortController();
				result = await withTimeout(uploadImageSet(bucket, photo.file, folder, control.signal, photo), UPLOAD_LIMIT_MS).catch((caught) => {
					control.abort();
					throw caught;
				});
				uploads.set(photo, result);
			}
			return replaceImage(result.detailPath, result.thumbPath);
		};
		const image = cover ? await send(cover, `products/${folderId}`) : source.image;
		const variants = [];
		for (const variant of source.variants) {
			const photo = colors[variant.slug];
			variants.push(photo ? { ...variant, image: await send(photo, `products/${folderId}/variants`) } : variant);
		}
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
			if (problem.field === 'stock') moreOpen = true;
			say(problem.message);
			await focusOn(problem.field);
			return;
		}
		const ready = applyRows(input.draft, input.rows);
		const check = validateDraft(ready);
		const wrong = check.banner ?? Object.values(check.fields)[0];
		if (wrong) {
			failure = { message: `${wrong} Si no lo ves aquí, ábrelo en «Edición completa».`, conflict: false };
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
			failure = { message: `No se publicó. ${explain(caught, 'publicar el producto')} Lo que escribiste sigue aquí.`, conflict: caught instanceof AdminSaveError && caught.kind === 'conflict' };
			pending = true;
			busy = null;
			flush();
		}
	}

	async function openFull() {
		if (busy) return;
		busy = 'full';
		failure = null;
		flush();
		try {
			const ready = applyRows($state.snapshot(draft) as ProductDraft, $state.snapshot(rows) as PriceRow[]);
			const final = await withUploads(ready, ready.slug || normalizedDocumentId(ready.name) || 'nuevo');
			keepUploads = true;
			onfull(current(), final, [...uploads.values()]);
		} catch (caught) {
			failure = { message: explain(caught, 'subir la foto'), conflict: false };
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
		dropping = confirm === null;
	}}
	ondragleave={(event) => {
		if (event.relatedTarget === null) dropping = false;
	}}
	ondrop={(event) => {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dropping = false;
		if (confirm === null) void receive(event.dataTransfer!.files);
	}}
	onpaste={(event) => {
		if (!event.clipboardData?.files.length || confirm !== null) return;
		event.preventDefault();
		void receive(event.clipboardData.files);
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

<dialog class="fv" use:sheet={{ onclose: close }} aria-label={draft.isNew ? 'Producto nuevo' : `Editar ${draft.name}`} data-testid="ficha" bind:offsetWidth={null, (width) => (wide = (width ?? 0) >= 760)}>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="ed" bind:this={sheetNode} tabindex="-1" data-autofocus onfocusin={onFocus} oninput={onInput} onchange={onChange}>
		<header class="top">
			<button type="button" class="ico" aria-label="Volver al catálogo" data-testid="ficha-close" onclick={close}><FichaIcon name="atras" /></button>
			<span class="estado" role="status" data-testid="ficha-status">{status}</span>
			<button type="button" class="ico" aria-label="Deshacer" title="Deshacer" data-testid="ficha-undo" disabled={history.length === 0 || busy !== null} onclick={undo}><FichaIcon name="deshacer" /></button>
			<button type="button" class="btn" data-testid="ficha-publish" disabled={busy !== null || (!draft.isNew && !changed)} onclick={() => void publish()}>Publicar</button>
		</header>

		<div class="cuerpo">
			<div class="lienzo">
				{#if failure}
					<div class="error" role="alert" data-testid="ficha-error">
						{failure.message}
						{#if failure.conflict}
							<button type="button" class="link" data-testid="ficha-reload" onclick={() => void reload()}>Descartar mis cambios y ver lo último</button>
						{/if}
					</div>
				{/if}
				<div class="hoja">
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div class={['im', 'foto', cover && 'movible', cover && cover.zoom > 1 && 'cerca']} bind:this={photoBox} data-testid="ficha-photo" onpointerdown={dragStart} onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={dragEnd}>
						{#if cover}
							<img src={photoUrl(cover)} alt="Foto del producto" draggable="false" style={frameStyle(cover)} />
						{:else if stored}
							<img src={stored} alt="Foto del producto" draggable="false" />
						{:else}
							<button type="button" class={['vacia', gap === 'photo' && 'falta']} data-field="photo" disabled={busy !== null} onclick={() => pick()}>
								<FichaIcon name="camara" size={44} />Pon la foto<small class="solo-ancho">Arrástrala, pégala con Ctrl+V o haz clic</small><small class="solo-cel">Tómala o elígela de tu galería</small>
							</button>
						{/if}
					</div>
					{#if hasPhoto}
						<div class="herramientas">
							{#if cover}
								<label>Acercar<input type="range" min="1" max="3" step="0.05" value={cover.zoom} data-field="zoom" data-testid="ficha-zoom" oninput={(event) => cover && (cover = { ...cover, zoom: Number(event.currentTarget.value) })} /></label>
							{:else}
								<button type="button" class="link" data-testid="ficha-adjust" disabled={busy !== null} onclick={() => void adjustStored()}>Acercar o mover</button>
							{/if}
							<button type="button" class="link" data-testid="ficha-change-photo" disabled={busy !== null} onclick={() => pick()}><FichaIcon name="camara" />Cambiar</button>
						</div>
					{/if}

					{#if cover && cover.zoom === 1 && cover.height > cover.width * 1.02}<p class="nota solo-cel">Para moverla con el dedo, acércala un poco.</p>{/if}

					<textarea class={['t', 'nombre', gap === 'name' && 'falta']} rows="1" maxlength="64" placeholder="Escribe el nombre" aria-label="Nombre" data-field="name" data-testid="ficha-name" use:grow value={draft.name} oninput={(event) => (draft.name = event.currentTarget.value.replace(/\n/g, ''))} onkeydown={(event) => event.key === 'Enter' && event.preventDefault()}></textarea>

					<p class="titulo">{mode === 'packs' ? 'Precio total de cada medida' : rows.length > 1 ? `Precio de cada ${words.one}, según cuántas lleven` : 'Precio'}</p>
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
										{#each isTier ? packMeasures : measures as measure (measure)}<option value={measure}>{measure}</option>{/each}
										<option value={OTHER}>Otra medida…</option>
									</select>
								{/if}
								<span aria-hidden="true">S/</span>
								<input class={['t', 'precio', gap === `price:${row.key}` && 'falta']} inputmode="decimal" maxlength="9" placeholder="0.00" aria-label={isTier ? `Precio de cada ${words.one} en ${name}` : `Precio de ${name}`} data-field="price:{row.key}" bind:value={row.price} />
								{#if isTier || (mode === 'packs' && rows.length > 1)}<button type="button" class="ico" aria-label="Quitar el precio de {name}" onclick={() => removePrice(row)}><FichaIcon name="x" /></button>{:else if rows.length > 1}<span class="hueco" aria-hidden="true"></span>{/if}
							</div>
							{#if !row.active}<p class="nota">Este precio está oculto en la tienda.</p>{/if}
							{#if isTier}
								<label class="trae">{bare ? 'Desde' : 'Trae'}<input class={['t', gap === `contains:${row.key}` && 'falta']} inputmode="numeric" maxlength="6" placeholder="¿?" aria-label={bare ? 'Desde cuántas' : `Cuántas trae ${name}`} data-field="contains:{row.key}" bind:value={row.contains} />{words.many}<b>{totalText(row, rows[0]) ?? ''}</b></label>
							{:else if mode === 'packs' && hasContent(row.measure)}
								<label class="trae">Trae<input class={['t', gap === `contains:${row.key}` && 'falta']} inputmode="numeric" maxlength="6" placeholder="?" aria-label="Cuántas trae {name}" data-field="contains:{row.key}" bind:value={row.contains} />{row.contentUnit || 'unidades'}<b>{eachText(row) ?? (row.contains.trim() === '' ? '(opcional)' : '')}</b></label>
							{/if}
						</div>
					{/each}
					{#if draft.priceIsEstimate}<p class="nota">La tienda muestra «A consultar» en lugar del precio. Se cambia en «Edición completa».</p>{/if}

					{#if withColors && draft.variants.length > 0}
						<div class="colores" data-testid="ficha-colors">
							{#each draft.variants as variant, index (variant.key)}
								{@const photo = colors[variant.slug]}
								{@const image = photo ? photoUrl(photo) : catalogImageUrl(variant.image.preview || variant.image.persisted, supabaseUrl)}
								<div class={['color', !variant.active && 'apagado']}>
									<button type="button" class="im" aria-label="Foto del color {index + 1}" disabled={busy !== null} onclick={() => pick(variant.slug)}>{#if image}<img src={image} alt="" loading="lazy" onerror={hide} />{:else}<FichaIcon name="camara" />{/if}</button>
									<input class={['t', gap === `color:${variant.slug}` && 'falta']} maxlength="40" placeholder="Color" aria-label="Nombre del color {index + 1}" data-field="color:{variant.slug}" bind:value={variant.name} />
									<button type="button" class="quitar" aria-label="Quitar {variant.name.trim() || `el color ${index + 1}`}" onclick={() => removeColor(variant.slug)}><FichaIcon name="x" size={15} /></button>
								</div>
							{/each}
						</div>
					{/if}

					<div class="mas">
						{#if lockedPrices}
							<p class="nota">Algunos colores tienen su propio precio. Se cambian en «Edición completa».</p>
						{:else}
							{#each chips as measure (measure)}<button type="button" class="chip" onclick={() => addPrice(measure)}><FichaIcon name="mas" size={17} />{measure}</button>{/each}
							<button type="button" class="chip" onclick={() => addPrice(null)}><FichaIcon name="mas" size={17} />Otro precio</button>
						{/if}
						{#if withColors}<button type="button" class="chip" data-testid="ficha-add-color" onclick={addColor}><FichaIcon name="mas" size={17} />Color</button>{/if}
					</div>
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
					{/if}
					<label>Código<input class="f" maxlength="25" placeholder="Ej. BR-01" data-testid="ficha-sku" bind:value={draft.sku} /></label>
					<label class="visible"><input type="checkbox" data-testid="ficha-visible" bind:checked={draft.isActive} />Mostrar en la tienda</label>
					<div class="acciones">
						<button type="button" class="link" data-testid="ficha-duplicate" disabled={busy !== null} onclick={duplicate}><FichaIcon name="copia" />Duplicar producto</button>
						<button type="button" class="link" data-testid="ficha-full" disabled={busy !== null} onclick={() => void openFull()}><FichaIcon name="lista" />Edición completa</button>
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
	.foto {
		touch-action: pan-y;
	}
	.foto.cerca {
		touch-action: none;
	}
	.foto.movible {
		cursor: grab;
	}
	.foto.movible:active {
		cursor: grabbing;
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
		justify-content: space-between;
		gap: 12px;
		margin-top: 10px;
	}
	.herramientas label {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		font-weight: 700;
		color: var(--suave);
	}
	input[type='range'] {
		flex: 1;
		accent-color: var(--rosa);
		height: 44px;
		width: 60px;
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
		padding: 0 12px;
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
		width: 98px;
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
	.colores {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(94px, 1fr));
		gap: 14px 4px;
		padding: 14px 2px 4px;
		max-height: 330px;
		overflow-y: auto;
	}
	.color {
		text-align: center;
		position: relative;
	}
	.color.apagado {
		opacity: 0.5;
	}
	.color .im {
		border-radius: 99px;
		width: 62px;
		margin: auto;
	}
	.color .t {
		text-align: center;
		font-size: 13px;
		padding: 4px 0;
		min-height: 36px;
		text-overflow: ellipsis;
	}
	.quitar {
		position: absolute;
		right: 0;
		top: -6px;
		width: 32px;
		height: 32px;
		border-radius: 99px;
		background: #fff;
		box-shadow: var(--som);
		display: grid;
		place-items: center;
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
	.caja .visible {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
	}
	.visible input {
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

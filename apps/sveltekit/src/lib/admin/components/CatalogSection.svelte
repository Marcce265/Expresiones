<script lang="ts">
	import { tick } from 'svelte';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import AdminProductCard from './AdminProductCard.svelte';
	import CatalogTabs from './ficha/CatalogTabs.svelte';
	import FichaCard from './ficha/FichaCard.svelte';
	import FichaIcon from './ficha/FichaIcon.svelte';
	import { catalogHaystack, countLabel, stateLabels, statusFor } from '../catalog-view.ts';
	import { cardsOf } from '../fichas-cards.ts';
	import { carriesFiles, isPhotoFile, type Ficha } from '../fichas-store.ts';
	import { normalizeSearch } from '../search.ts';
	import EeIcon from './ee/EeIcon.svelte';
	import ModuleHeader from './ee/ModuleHeader.svelte';
	import { sheet } from './ee/sheet.ts';
	import { globalOrderAfterMove, moveItem } from '../data.ts';
	import { displayProductName } from '../display-name.ts';
	import type { CategoryTab } from '../categories.ts';
	import type { ModuleKey } from '../types.ts';

	interface Props {
		products: readonly CatalogProduct[] | null;
		/** Pestañas en su orden; las ocultas, al final. */
		categories: readonly CategoryTab[];
		error: string | null;
		module: ModuleKey;
		query: string;
		/** Cambia cuando se pulsa «Catálogo» estando en Catálogo: vuelve a ver todo. */
		resetKey?: number;
		onmodule: (module: ModuleKey) => void;
		onquery: (query: string) => void;
		onretry: () => void;
		/** Productos nuevos y cambios sin publicar, guardados en este equipo. */
		fichas: readonly Ficha[];
		supabaseUrl: string;
		/** `true`: hay una ficha o un diálogo encima; el catálogo no recibe fotos. */
		covered: boolean;
		/** Abre la ficha de un producto o de un borrador. */
		onopen: (id: string) => void;
		onadd: () => void;
		onphotos: (files: File[]) => void;
		oncreatecatalog: (name: string) => Promise<string | null>;
		onreorder: (globalSlugs: string[]) => Promise<void>;
	}
	let { products, categories, error, module, query, resetKey = 0, onmodule, onquery, onretry, fichas, supabaseUrl, covered, onopen, onadd, onphotos, oncreatecatalog, onreorder }: Props = $props();

	/** Filtros en el orden del HTML: Todos, Agotados, Ocultos y Disponibles. */
	const filterDefs: { label: string; value: number }[] = [
		{ label: 'Todos', value: -1 },
		{ label: 'Agotados', value: 2 },
		{ label: 'Ocultos', value: 3 },
		{ label: 'Disponibles', value: 1 }
	];

	let filter = $state(-1);
	let width = $state(1024);
	let panel = $state<null | 'filters'>(null);
	let reordering = $state(false);
	let saved = $state(false);
	let pending = $state(0);
	let touch = $state(false);
	const saving = $derived(pending > 0);
	let announcement = $state('');
	let input: HTMLInputElement | undefined = $state();
	let grid: HTMLElement | undefined = $state();

	$effect(() => {
		void resetKey;
		filter = -1;
	});

	const visible = $derived((products ?? []).filter((product) => product.attributes.mergedInto === undefined));
	const byOrder = (a: CatalogProduct, b: CatalogProduct) => a.sortOrder - b.sortOrder || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
	const items = $derived(visible.filter((product) => product.category === module).sort(byOrder));
	const globalIds = $derived(visible.slice().sort(byOrder).map((product) => product.id));
	const needle = $derived(normalizeSearch(query));
	const matches = $derived(needle === '' ? items : items.filter((product) => catalogHaystack(product).includes(needle)));
	const shown = $derived(matches.filter((product) => filter === -1 || statusFor(product) === filter));
	const searchedDrafts = $derived(needle === '' ? fichas : fichas.filter((ficha) => !ficha.draft.isNew || normalizeSearch(ficha.draft.name).includes(needle)));
	const cards = $derived(cardsOf(module, shown, filter === -1 ? searchedDrafts : fichas.filter((ficha) => !ficha.draft.isNew), supabaseUrl));
	const stateOf = $derived(new Map(shown.map((product) => [product.id, statusFor(product)])));
	const currentName = $derived(categories.find((tab) => tab.slug === module)?.name ?? 'el catálogo');
	const tabsWithPhoto = $derived(
		categories.map((tab) => {
			const own = cardsOf(tab.slug, visible.filter((product) => product.category === tab.slug).sort(byOrder), fichas, supabaseUrl);
			const cover = own.find((card) => card.image !== null);
			return { ...tab, count: own.length, image: cover?.image ?? null, style: cover?.style ?? '' };
		})
	);
	let filtersOpen = $state(false);
	let dropping = $state(false);
	function receive(files: FileList | undefined | null) {
		const photos = [...(files ?? [])].filter(isPhotoFile);
		if (photos.length > 0) onphotos(photos);
	}
	/** En pantallas angostas caben Todos, Agotados y uno más: el elegido o, si no, Ocultos. */
	const secondary = $derived(filter === 1 ? 1 : 3);
	const countOf = (value: number) => matches.filter((product) => value === -1 || statusFor(product) === value).length;

	function selectCategory(key: ModuleKey) {
		filter = -1;
		onquery('');
		if (key !== module) onmodule(key);
	}

	$effect(() => {
		touch = matchMedia('(pointer: coarse)').matches;
	});
	// Al cambiar de sección se sale del modo reordenar.
	$effect(() => {
		void module;
		reordering = false;
	});

	function toggleReorder() {
		if (reordering) {
			reordering = false;
			announcement = 'Reordenar terminado';
			return;
		}
		// La búsqueda se limpia y se desactiva; los filtros también para ver todo el módulo.
		onquery('');
		filter = -1;
		reordering = true;
		saved = false;
		announcement = 'Modo reordenar activado';
	}
	/** Guarda de inmediato el orden del módulo; los demás productos conservan el suyo. */
	async function persist(moduleSlugs: string[], moved: string) {
		pending += 1;
		try {
			await onreorder(globalOrderAfterMove(globalIds, moduleSlugs));
			saved = true;
			if (pending === 1) announcement = `${moved}. Orden guardado`;
		} finally {
			pending -= 1;
		}
	}
	function move(index: number, delta: -1 | 1) {
		const target = index + delta;
		const list = items;
		if (target < 0 || target >= list.length) return;
		const product = list[index];
		const name = displayProductName(product.name, module, false);
		announcement = `${name}: movido a la posición ${target + 1} de ${list.length}`;
		void persist(moveItem(list.map((item) => item.id), index, target), announcement);
		void tick().then(() => {
			const card = [...(grid?.querySelectorAll<HTMLElement>('article') ?? [])].find((node) => node.dataset.product === product.id);
			const same = card?.querySelector<HTMLButtonElement>(`[data-d="${delta}"]`);
			(same && !same.disabled ? same : card?.querySelector<HTMLButtonElement>(`[data-d="${-delta}"]`))?.focus();
		});
	}

	// ── Arrastre: con el dedo tras pulsación larga (220 ms), con ratón directo; vista flotante y desplazamiento en el borde ──
	interface Grab {
		from: HTMLElement;
		x: number;
		y: number;
		timer?: ReturnType<typeof setTimeout>;
		touch: boolean;
		ghost?: HTMLElement;
		over?: HTMLElement | null;
	}
	let grab: Grab | null = null;
	function release(accept: boolean) {
		if (!grab) return;
		const { from, over, ghost, timer } = grab;
		grab = null;
		if (timer) clearTimeout(timer);
		ghost?.remove();
		from.classList.remove('dragging');
		over?.classList.remove('over');
		if (!accept || !ghost || !over || over === from) return;
		const slugs = items.map((product) => product.id);
		const a = slugs.indexOf(from.dataset.product ?? '');
		const b = slugs.indexOf(over.dataset.product ?? '');
		if (a < 0 || b < 0) return;
		void persist(moveItem(slugs, a, b), `${displayProductName(items[a].name, module, false)}: movido a la posición ${b + 1} de ${slugs.length}`);
	}
	function point(event: MouseEvent | TouchEvent) {
		const touch = 'touches' in event ? event.touches[0] : null;
		return touch ? { x: touch.clientX, y: touch.clientY } : { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY };
	}
	function startGhost(from: HTMLElement, x: number, y: number) {
		if (!grab) return;
		const ghost = from.querySelector('.photo')?.cloneNode(true) as HTMLElement | undefined;
		if (!ghost) return;
		ghost.classList.add('ghost');
		ghost.style.left = `${x}px`;
		ghost.style.top = `${y}px`;
		ghost.setAttribute('aria-hidden', 'true');
		grid?.closest('.ee')?.append(ghost);
		from.classList.add('dragging');
		grab.ghost = ghost;
	}
	function grabStart(event: MouseEvent | TouchEvent) {
		const target = event.target as HTMLElement;
		if (!reordering || target.closest('button') || ('button' in event && event.button > 0) || grab || items.length < 2) return;
		const from = target.closest<HTMLElement>('article');
		if (!from) return;
		const { x, y } = point(event);
		const isTouch = 'touches' in event;
		grab = { from, x, y, touch: isTouch };
		if (isTouch) grab.timer = setTimeout(() => startGhost(from, x, y), 220);
	}
	function dragMove(event: MouseEvent | TouchEvent) {
		if (!grab) return;
		const { x, y } = point(event);
		if (!grab.ghost) {
			const far = Math.hypot(x - grab.x, y - grab.y);
			// Con el dedo, moverse antes de tiempo es scroll; con ratón, mover empieza el arrastre.
			if (grab.touch) {
				if (far > 9) release(false);
			} else if (far > 4) startGhost(grab.from, x, y);
			return;
		}
		if (event.cancelable) event.preventDefault();
		grab.ghost.style.left = `${x}px`;
		grab.ghost.style.top = `${y}px`;
		grab.over?.classList.remove('over');
		grab.over = document.elementFromPoint(x, y)?.closest<HTMLElement>('.grid article') ?? null;
		if (grab.over !== grab.from) grab.over?.classList.add('over');
		if (y < 60) window.scrollBy(0, -14);
		if (y > window.innerHeight - 84) window.scrollBy(0, 14);
	}

	$effect(() => {
		const node = grid;
		if (!node) return;
		const start = (event: Event) => grabStart(event as MouseEvent | TouchEvent);
		const move = (event: Event) => dragMove(event as MouseEvent | TouchEvent);
		const accept = () => release(true);
		const cancel = () => release(false);
		const menu = (event: Event) => {
			if (grab) event.preventDefault();
		};
		node.addEventListener('touchstart', start, { passive: true });
		node.addEventListener('mousedown', start);
		node.addEventListener('contextmenu', menu);
		window.addEventListener('touchmove', move, { passive: false });
		window.addEventListener('mousemove', move);
		window.addEventListener('mouseup', accept);
		window.addEventListener('touchend', accept);
		window.addEventListener('blur', cancel);
		window.addEventListener('touchcancel', cancel);
		return () => {
			release(false);
			node.removeEventListener('touchstart', start);
			node.removeEventListener('mousedown', start);
			node.removeEventListener('contextmenu', menu);
			window.removeEventListener('touchmove', move);
			window.removeEventListener('mousemove', move);
			window.removeEventListener('mouseup', accept);
			window.removeEventListener('touchend', accept);
			window.removeEventListener('blur', cancel);
			window.removeEventListener('touchcancel', cancel);
		};
	});
</script>

<svelte:window
	bind:innerWidth={width}
	ondragover={(event) => {
		if (covered || reordering || !carriesFiles(event)) return;
		event.preventDefault();
		dropping = true;
	}}
	ondragleave={(event) => {
		if (event.relatedTarget === null) dropping = false;
	}}
	ondrop={(event) => {
		dropping = false;
		if (covered || reordering || !carriesFiles(event)) return;
		event.preventDefault();
		receive(event.dataTransfer?.files);
	}}
	onpaste={(event) => {
		if (covered || reordering || !event.clipboardData?.files.length) return;
		event.preventDefault();
		receive(event.clipboardData.files);
	}}
/>

<div data-testid="admin-catalog">
	{#snippet orderButton()}
		<button type="button" class={['lift', reordering && 'on']} data-testid="admin-reorder-toggle" disabled={items.length < 2 || saving || products === null} onclick={toggleReorder}
			><EeIcon name={reordering ? 'done' : 'sort'} />{reordering ? 'Listo' : 'Reordenar'}</button
		>
	{/snippet}
	<ModuleHeader kicker={products === null ? '' : countLabel(items.length, module)} title="Mis catálogos" action={orderButton} />
	<section class="catalog-body">
		<CatalogTabs tabs={tabsWithPhoto} current={module} onselect={selectCategory} oncreate={oncreatecatalog} />
		<div class="search">
			<EeIcon name="search" />
			<input
				bind:this={input}
				type="text"
				inputmode="search"
				autocomplete="off"
				placeholder={reordering ? 'Búsqueda desactivada mientras reordenas' : `Buscar en ${currentName}`}
				disabled={reordering}
				aria-label="Buscar por nombre, color o código"
				value={query}
				oninput={(event) => onquery(event.currentTarget.value)}
			/>
			<button
				type="button"
				class="clear"
				aria-label="Borrar búsqueda"
				hidden={query === ''}
				onclick={() => {
					onquery('');
					input?.focus();
				}}><EeIcon name="x" /></button
			>
			<button type="button" class={['por-estado', (filtersOpen || filter !== -1) && 'on']} aria-label="Filtrar por estado" aria-expanded={filtersOpen || filter !== -1} disabled={reordering} data-testid="admin-filters-toggle" onclick={() => { filtersOpen = !(filtersOpen || filter !== -1); filter = -1; }}><EeIcon name="filters" /></button>
		</div>
		{#if (filtersOpen || filter !== -1) && !reordering}
		<div class="filters" role="group" aria-label="Estado del producto" data-testid="admin-filters">
			{#each filterDefs as item (item.value)}
				<button type="button" class={['chip', item.value === secondary && 'secondary']} data-filter={item.value} aria-pressed={filter === item.value} disabled={reordering} onclick={() => (filter = item.value)}
					>{item.label}<b>{countOf(item.value)}</b></button
				>
			{/each}
			<button type="button" class="lift more" aria-label="Todos los filtros" aria-pressed={filter === secondary && width <= 338 ? 'true' : undefined} disabled={reordering} onclick={() => (panel = 'filters')}
				><EeIcon name="filters" /></button
			>
		</div>
		{/if}
		{#if reordering}
			<p class="reorder-note" data-testid="admin-reorder-note">
				<span>Arrastra una tarjeta o usa las flechas. El orden se guarda solo y los productos nuevos van al final.</span>
				<b class="saving" data-testid="admin-reorder-saving" role="status">{saving ? 'Guardando…' : saved ? 'Orden guardado' : ''}</b>
			</p>
		{/if}
		<section class={reordering ? 'grid reordering' : 'fichas'} aria-label="Productos" bind:this={grid}>
			{#if error}
				<div class="empty" data-testid="admin-catalog-error">
					<p>No se pudo leer el catálogo. {error}</p>
					<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
				</div>
			{:else if products === null}
				<div class="empty"><p class="caption" role="status">Cargando el catálogo…</p></div>
			{:else}
				{#if reordering}
					{#each items as product, index (product.id)}
						<AdminProductCard {product} displayName={displayProductName(product.name, module, false)} onedit={() => {}} reorder={{ index, count: items.length, touch, onmove: (delta) => move(index, delta) }} />
					{/each}
				{:else}
					{#if needle === '' && filter === -1}
						<button type="button" class="agregar" data-testid="catalog-add" onclick={onadd}>
							<i><FichaIcon name="mas" size={28} /></i>Agregar a {currentName}<small>{width >= 760 ? 'o arrastra aquí tus fotos' : 'una o varias fotos'}</small>
						</button>
					{/if}
					{#each cards as card (card.id)}
						{@const state = card.slug === null ? undefined : stateOf.get(card.slug)}
						<FichaCard {card} displayName={displayProductName(card.name, module, needle !== '')} label={state === undefined || state === 1 ? null : stateLabels[state]} onopen={() => onopen(card.id)} />
					{:else}
						<div class="empty">
							<p>{items.length ? 'No hay productos con esos filtros.' : 'Este catálogo está vacío. Agrega tu primer producto.'}</p>
							{#if items.length}<button type="button" class="lift full" onclick={() => selectCategory(module)}>Limpiar filtros</button>{/if}
						</div>
					{/each}
				{/if}
			{/if}
		</section>
	</section>
	{#if dropping}<div class="suelta" aria-hidden="true">Suelta tus fotos aquí.<br />Cada una será un producto</div>{/if}
	<p class="sr" role="status" aria-live="polite" data-testid="admin-reorder-status">{announcement}</p>

	{#if panel === 'filters'}
		<dialog use:sheet={{ onclose: () => (panel = null) }} aria-labelledby="ee-filter-title">
			<div class="top">
				<div><div class="kicker sub"></div><h2 id="ee-filter-title">Filtrar por estado</h2></div>
				<button type="button" class="close" aria-label="Cerrar" onclick={() => (panel = null)}><EeIcon name="x" /></button>
			</div>
			<div class="filter-panel">
				{#each filterDefs as item (item.value)}
					<button
						type="button"
						class="chip"
						aria-pressed={filter === item.value}
						onclick={() => {
							filter = item.value;
							panel = null;
						}}>{item.label}<b>{countOf(item.value)}</b></button
					>
				{/each}
			</div>
		</dialog>
	{/if}
</div>

<style>
	.fichas {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 18px;
		margin-top: 18px;
	}
	/* Al reordenar, las tarjetas conservan su ancho y su columna. */
	.grid.reordering:global(.grid) {
		column-gap: 18px;
	}
	.agregar {
		aspect-ratio: 1;
		align-self: start;
		flex-direction: column;
		padding: 14px;
		border: 2.5px dashed var(--rosa);
		border-radius: 20px;
		background: #fff7f6;
		color: var(--vino);
		text-align: center;
		font-size: 1.0625rem;
		font-weight: 800;
		line-height: 1.25;
	}
	.agregar i {
		width: 52px;
		height: 52px;
		display: grid;
		place-items: center;
		border-radius: 99px;
		background: var(--rosa);
		color: #fff;
	}
	.agregar small {
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--suave);
	}
	.por-estado {
		flex: none;
		width: 40px;
		height: 40px;
		margin-right: -10px;
		border-radius: 99px;
		color: var(--suave);
	}
	.por-estado.on {
		background: var(--petalo);
		color: var(--vino);
	}
	.suelta {
		position: fixed;
		inset: 12px;
		z-index: 20;
		display: grid;
		place-items: center;
		padding: 20px;
		text-align: center;
		border: 4px dashed var(--rosa);
		border-radius: 26px;
		background: #fff3f3f2;
		color: var(--vino);
		font: 700 28px/1.2 var(--ee-serif);
		pointer-events: none;
	}
	@media (min-width: 760px) {
		.fichas {
			grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
			gap: 24px 20px;
		}
		.grid.reordering:global(.grid) {
			grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
			column-gap: 20px;
			padding-inline: 0;
		}
	}
	@media (hover: hover) {
		.agregar:hover {
			background: var(--petalo);
		}
	}
</style>

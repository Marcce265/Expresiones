<script lang="ts">
	import { tick } from 'svelte';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import AdminProductCard from './AdminProductCard.svelte';
	import { catalogHaystack, countLabel, statusFor } from '../catalog-view.ts';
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
		onedit: (slug: string | null) => void;
		onreorder: (globalSlugs: string[]) => Promise<void>;
	}
	let { products, categories, error, module, query, resetKey = 0, onmodule, onquery, onretry, onedit, onreorder }: Props = $props();

	/** Filtros en el orden del HTML: Todos, Destacados, Agotados, Ocultos y Disponibles. */
	const filterDefs: { label: string; value: number }[] = [
		{ label: 'Todos', value: -1 },
		{ label: 'Destacados', value: 0 },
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
	const secondary = $derived([1, 3].includes(filter) ? filter : 2);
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

<svelte:window bind:innerWidth={width} />

<div data-testid="admin-catalog">
	{#snippet orderButton()}
		<button type="button" class={['lift', reordering && 'on']} data-testid="admin-reorder-toggle" disabled={items.length < 2 || saving || products === null} onclick={toggleReorder}
			><EeIcon name={reordering ? 'done' : 'sort'} />{reordering ? 'Listo' : 'Reordenar'}</button
		>
	{/snippet}
	<ModuleHeader kicker={products === null ? '' : countLabel(items.length, module)} title="Catálogo" action={orderButton} />
	<section class="catalog-body">
		<div class={['category', categories.length > 3 && 'many']} role="group" aria-label="Categorías" data-testid="admin-category-tabs">
			{#each categories as tab (tab.slug)}
				<button type="button" aria-pressed={module === tab.slug} data-category={tab.slug} onclick={() => selectCategory(tab.slug)}
					>{tab.name}{#if !tab.active}<i class="tag">Oculta</i>{/if}</button
				>
			{/each}
		</div>
		<div class="search">
			<EeIcon name="search" />
			<input
				bind:this={input}
				type="text"
				inputmode="search"
				autocomplete="off"
				placeholder={reordering ? 'Búsqueda desactivada mientras reordenas' : 'Nombre, color o código'}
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
		</div>
		<div class="filters" role="group" aria-label="Estado del producto" data-testid="admin-filters">
			{#each filterDefs as item (item.value)}
				<button type="button" class={['chip', item.value === secondary && 'secondary']} data-filter={item.value} aria-pressed={filter === item.value} disabled={reordering} onclick={() => (filter = item.value)}
					>{item.label}<b>{countOf(item.value)}</b></button
				>
			{/each}
			<button type="button" class="lift more" aria-label="Todos los filtros" aria-pressed={filter > 0 && width <= 338 ? 'true' : undefined} disabled={reordering} onclick={() => (panel = 'filters')}
				><EeIcon name="filters" /></button
			>
		</div>
		{#if reordering}
			<p class="reorder-note" data-testid="admin-reorder-note">
				<span>Arrastra una tarjeta o usa las flechas. El orden se guarda solo y los productos nuevos van al final.</span>
				<b class="saving" data-testid="admin-reorder-saving" role="status">{saving ? 'Guardando…' : saved ? 'Orden guardado' : ''}</b>
			</p>
		{/if}
		<section class={['grid', reordering && 'reordering']} aria-label="Productos" bind:this={grid}>
			{#if error}
				<div class="empty" data-testid="admin-catalog-error">
					<p>No se pudo leer el catálogo. {error}</p>
					<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
				</div>
			{:else if products === null}
				<div class="empty"><p class="caption" role="status">Cargando el catálogo…</p></div>
			{:else}
				{#each reordering ? items : shown as product, index (product.id)}
					<AdminProductCard
						{product}
						displayName={displayProductName(product.name, module, needle !== '')}
						onedit={() => onedit(product.id)}
						reorder={reordering ? { index, count: items.length, touch, onmove: (delta) => move(index, delta) } : undefined}
					/>
				{:else}
					<div class="empty">
						<p>{items.length ? 'No hay productos con esos filtros.' : 'Todavía no hay productos en esta categoría.'}</p>
						<button type="button" class="lift full" onclick={() => selectCategory(items.length ? module : (categories[0]?.slug ?? 'materials'))}>{items.length ? 'Limpiar filtros' : categories[0] && categories[0].slug !== module ? `Ver ${categories[0].name}` : 'Quitar filtros'}</button>
					</div>
				{/each}
			{/if}
		</section>
	</section>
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

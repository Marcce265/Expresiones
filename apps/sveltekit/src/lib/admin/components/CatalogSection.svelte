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
	import { editableModules, type ModuleKey } from '../types.ts';

	interface Props {
		products: readonly CatalogProduct[] | null;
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
	let { products, error, module, query, resetKey = 0, onmodule, onquery, onretry, onedit, onreorder }: Props = $props();

	const catLabels: Record<string, string> = { materials: 'Materiales', korean_paper: 'Papel coreano', crowns: 'Coronas' };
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
	let panel = $state<null | 'filters' | 'order'>(null);
	let orderDraft = $state<CatalogProduct[]>([]);
	/** Anuncio para lectores de pantalla al mover con Subir/Bajar (no se ve). */
	let orderStatus = $state('');
	let saving = $state(false);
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

	function openOrder() {
		orderDraft = items.slice();
		orderStatus = '';
		panel = 'order';
	}
	function step(index: number, delta: number) {
		const target = index + delta;
		if (target < 0 || target >= orderDraft.length) return;
		orderDraft = moveItem(orderDraft, index, target);
		orderStatus = `${orderDraft[target].name}: movido a la posición ${target + 1} de ${orderDraft.length}`;
		void tick().then(() => {
			const button = document.querySelector<HTMLButtonElement>(`[data-order-row="${target}"] [data-d="${delta}"]`);
			(button && !button.disabled ? button : document.querySelector<HTMLButtonElement>(`[data-order-row="${target}"] [data-d="${-delta}"]`))?.focus();
		});
	}
	async function persist(moduleSlugs: string[]) {
		if (saving) return;
		saving = true;
		try {
			await onreorder(globalOrderAfterMove(globalIds, moduleSlugs));
			announcement = 'Orden guardado';
		} finally {
			saving = false;
		}
	}
	async function saveOrder() {
		const slugs = orderDraft.map((product) => product.id);
		panel = null;
		await persist(slugs);
	}

	// ── Arrastre con pulsación larga (unos 320 ms), vista flotante y desplazamiento en el borde ──
	interface Grab {
		from: HTMLElement;
		x: number;
		y: number;
		timer: ReturnType<typeof setTimeout>;
		ghost?: HTMLElement;
		over?: HTMLElement | null;
	}
	let grab: Grab | null = null;
	function release(accept: boolean) {
		if (!grab) return;
		const { from, over, ghost, timer } = grab;
		grab = null;
		clearTimeout(timer);
		ghost?.remove();
		from.classList.remove('dragging');
		over?.classList.remove('over');
		if (!accept || !ghost || !over || over === from) return;
		const slugs = items.map((product) => product.id);
		const a = slugs.indexOf(from.dataset.product ?? '');
		const b = slugs.indexOf(over.dataset.product ?? '');
		if (a < 0 || b < 0) return;
		void persist(moveItem(slugs, a, b));
	}
	function point(event: MouseEvent | TouchEvent) {
		const touch = 'touches' in event ? event.touches[0] : null;
		return touch ? { x: touch.clientX, y: touch.clientY } : { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY };
	}
	function grabStart(event: MouseEvent | TouchEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('button') || ('button' in event && event.button > 0) || grab || saving || items.length < 2) return;
		const from = target.closest<HTMLElement>('article');
		if (!from) return;
		const { x, y } = point(event);
		grab = {
			from,
			x,
			y,
			timer: setTimeout(() => {
				if (!grab) return;
				const ghost = from.querySelector('.photo')?.cloneNode(true) as HTMLElement | undefined;
				if (!ghost) return;
				ghost.classList.add('ghost');
				ghost.style.left = `${x}px`;
				ghost.style.top = `${y}px`;
				grid?.closest('.ee')?.append(ghost);
				from.classList.add('dragging');
				grab.ghost = ghost;
			}, 320)
		};
	}
	function dragMove(event: MouseEvent | TouchEvent) {
		if (!grab) return;
		const { x, y } = point(event);
		if (!grab.ghost) {
			// Un desplazamiento antes de tiempo es scroll: no se arrastra.
			if (Math.hypot(x - grab.x, y - grab.y) > 9) release(false);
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
		<button type="button" class="lift" disabled={items.length < 2 || saving || products === null} onclick={openOrder}><EeIcon name="sort" />Reordenar</button>
	{/snippet}
	<ModuleHeader kicker={products === null ? '' : countLabel(items.length, module)} title="Catálogo" action={orderButton} />
	<section class="catalog-body">
		<div class="category" role="group" aria-label="Categorías">
			{#each editableModules as key (key)}
				<button type="button" aria-pressed={module === key} onclick={() => selectCategory(key)}>{catLabels[key]}</button>
			{/each}
		</div>
		<div class="search">
			<EeIcon name="search" />
			<input
				bind:this={input}
				type="text"
				inputmode="search"
				autocomplete="off"
				placeholder="Nombre, color o código"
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
				<button type="button" class={['chip', item.value === secondary && 'secondary']} data-filter={item.value} aria-pressed={filter === item.value} onclick={() => (filter = item.value)}
					>{item.label}<b>{countOf(item.value)}</b></button
				>
			{/each}
			<button type="button" class="lift more" aria-label="Todos los filtros" aria-pressed={filter > 0 && width <= 338 ? 'true' : undefined} onclick={() => (panel = 'filters')}
				><EeIcon name="filters" /></button
			>
		</div>
		<section class="grid" aria-label="Productos" bind:this={grid}>
			{#if error}
				<div class="empty" data-testid="admin-catalog-error">
					<p>No se pudo leer el catálogo. {error}</p>
					<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
				</div>
			{:else if products === null}
				<div class="empty"><p class="caption" role="status">Cargando el catálogo…</p></div>
			{:else}
				{#each shown as product (product.id)}
					<AdminProductCard {product} displayName={displayProductName(product.name, module, needle !== '')} onedit={() => onedit(product.id)} />
				{:else}
					<div class="empty">
						<p>{items.length ? 'No hay productos con esos filtros.' : 'Todavía no hay productos en esta categoría.'}</p>
						<button type="button" class="lift full" onclick={() => selectCategory(items.length ? module : 'materials')}>{items.length ? 'Limpiar filtros' : 'Volver a materiales'}</button>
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
	{:else if panel === 'order'}
		<dialog use:sheet={{ onclose: () => (panel = null) }} aria-labelledby="ee-order-title" data-testid="admin-reorder-dialog">
			<div class="top">
				<div><div class="kicker sub"></div><h2 id="ee-order-title">Reordenar</h2></div>
				<p class="sr" role="status" aria-live="polite" data-testid="admin-reorder-dialog-status">{orderStatus}</p>
				<button type="button" class="close" aria-label="Cerrar" onclick={() => (panel = null)}><EeIcon name="x" /></button>
			</div>
			<div>
				{#each orderDraft as product, index (product.id)}
					<div class="line" data-order-row={index}>
						<span>{product.name}</span>
						<button type="button" class="move" aria-label="Subir {product.name}" data-d="-1" disabled={index === 0} onclick={() => step(index, -1)}><EeIcon name="up" /></button>
						<button type="button" class="move" aria-label="Bajar {product.name}" data-d="1" disabled={index === orderDraft.length - 1} onclick={() => step(index, 1)}><EeIcon name="down" /></button>
					</div>
				{/each}
			</div>
			<button type="button" class="solid full" onclick={() => void saveOrder()}>Guardar orden</button>
		</dialog>
	{/if}
</div>

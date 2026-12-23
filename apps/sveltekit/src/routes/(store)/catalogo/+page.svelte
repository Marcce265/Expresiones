<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import ConstructionState from '#lib/components/catalog/ConstructionState.svelte';
	import FamilyOverview from '#lib/components/catalog/FamilyOverview.svelte';
	import GridSkeleton from '#lib/components/catalog/GridSkeleton.svelte';
	import ModuleChips from '#lib/components/catalog/ModuleChips.svelte';
	import ProductGrid from '#lib/components/catalog/ProductGrid.svelte';
	import SearchField from '#lib/components/catalog/SearchField.svelte';
	import { resolveRequestedCategory, visibleCategories } from '#lib/catalog/categories.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import type { CatalogTile } from '#lib/catalog/types.ts';
	import { categoryLabels, categoryNameOf } from '#lib/catalog/visual.ts';
	import {
		catalogTiles,
		familyOptionLabel,
		productsInCategory,
		usesSharedFamilyPricing
	} from '#lib/catalog/view.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogSearchDefaults, familyDisplayName, type SearchCategory } from '#lib/domain/search.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	/** Retardo antes de informar una búsqueda sin resultados (`zeroResultTelemetryDebounce`). */
	const zeroResultDelayMs = 3000;
	/** Pausa al escribir antes de contar una búsqueda como «final» (también se cuenta al enviar). */
	const searchSettleMs = 1200;

	// `url.searchParams` no existe al prerenderizar: los parámetros se leen ya en el navegador.
	let params = $state(new URLSearchParams());
	let paramsReady = $state(false);
	$effect(() => {
		void page.url.href;
		params = new URLSearchParams(window.location.search);
		paramsReady = true;
	});

	const catalog = $derived(catalogStore.catalog);
	const loading = $derived(catalog === null && catalogStore.status !== 'error');
	const failed = $derived(catalog === null && catalogStore.status === 'error');
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	const requestedFamily = $derived.by(() => {
		const id = params.get('familia');
		return id && catalog ? (catalog.products.find((p) => p.id === id && p.isActive) ?? null) : null;
	});
	const categories = $derived(visibleCategories(catalog));
	const category = $derived.by((): SearchCategory => {
		if (requestedFamily) return requestedFamily.category;
		return resolveRequestedCategory(params.get('categoria'), categories, catalog !== null);
	});
	const categoryName = $derived(
		categories.find((item) => item.slug === category)?.name ?? categoryLabels[category] ?? category
	);
	const family = $derived(requestedFamily);
	const available = $derived(catalog ? productsInCategory(catalog.products, category) : []);

	let input = $state('');
	let applied = $state('');
	let filterTimer: ReturnType<typeof setTimeout> | undefined;
	let reportTimer: ReturnType<typeof setTimeout> | undefined;
	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	// Categoría vista (una vez por sesión): solo al listar la categoría, ya con la dirección leída y
	// el catálogo cargado, para no contar la categoría por defecto antes de saber cuál se pidió.
	$effect(() => {
		if (paramsReady && catalog !== null && family === null && params.get('familia') === null) metrics.recordCategoryView(category);
	});

	// Cambiar de sección o de familia limpia la búsqueda; que llegue un catálogo más nuevo, no.
	const familyId = $derived(family?.id ?? null);
	$effect(() => {
		void category;
		void familyId;
		clearTimeout(filterTimer);
		clearTimeout(reportTimer);
		clearTimeout(searchTimer);
		input = '';
		applied = '';
	});
	onDestroy(() => {
		clearTimeout(filterTimer);
		clearTimeout(reportTimer);
		clearTimeout(searchTimer);
	});

	const tiles = $derived<CatalogTile[]>(catalogTiles(available, family, applied));
	const sharedPricing = $derived(family !== null && usesSharedFamilyPricing(family));

	function reportIfEmpty(raw: string): void {
		const query = raw.trim().toLowerCase();
		if (query.length < 2) return;
		if (catalogTiles(available, family, query).length > 0) return;
		metrics.recordZeroResultSearch(query);
	}
	function onInput(value: string): void {
		clearTimeout(filterTimer);
		clearTimeout(reportTimer);
		clearTimeout(searchTimer);
		if (value.trim() === '') {
			applied = '';
			return;
		}
		filterTimer = setTimeout(() => (applied = value), catalogSearchDefaults.inputFilterDebounceMs);
		reportTimer = setTimeout(() => reportIfEmpty(value), zeroResultDelayMs);
		searchTimer = setTimeout(() => metrics.recordSearch(value), searchSettleMs);
	}
	function onSubmit(value: string): void {
		clearTimeout(filterTimer);
		clearTimeout(reportTimer);
		clearTimeout(searchTimer);
		applied = value;
		reportIfEmpty(value);
		metrics.recordSearch(value);
	}
	function onClear(): void {
		clearTimeout(filterTimer);
		clearTimeout(reportTimer);
		clearTimeout(searchTimer);
		input = '';
		applied = '';
	}

	const categoryHref = $derived(`/catalogo?categoria=${encodeURIComponent(category)}`);
	function selectCategory(next: string): void {
		void goto(`/catalogo?categoria=${encodeURIComponent(next)}`, { replaceState: true });
	}
	function back(): void {
		if (family) void goto(categoryHref);
		else void goto('/');
	}

	function addFromCard(tile: CatalogTile, target: { variantId: string | null }): void {
		const added = cartStore.add(tile.product, { variantId: target.variantId });
		notices.show(
			added ? `${tile.product.name} agregado al carrito.` : 'Revisa la disponibilidad o el límite del carrito.',
			added ? { actionLabel: 'Ver carrito', onAction: () => openCart() } : {}
		);
	}

	const crumbs = $derived(
		family
			? [{ label: categoryNameOf(family), href: categoryHref }, { label: familyDisplayName(family) }]
			: [{ label: categoryName }]
	);
	const pageTitle = $derived(family ? familyDisplayName(family) : categoryName);
	const searchHint = $derived(text(StorefrontText.catalogSearchHint) || 'Buscar por color o modelo');
</script>

<svelte:head>
	<title>{pageTitle} · Catálogo · Expresiones</title>
	<meta name="description" content="Catálogo de materiales y papel coreano de Expresiones. Cotiza sin registro." />
</svelte:head>

<div class="mx-auto max-w-storefront px-5 pt-3 pb-4">
	<Breadcrumb items={crumbs} onBack={back} />

	{#if family}
		<div class="mt-[14px]">
			<FamilyOverview product={family} {sharedPricing} />
		</div>
		<p class="mt-[18px] text-label-md tracking-[1.1px] uppercase">{familyOptionLabel(family)}</p>
		<div class="mt-2">
			<SearchField bind:value={input} placeholder={searchHint} {onInput} {onSubmit} {onClear} />
		</div>
	{:else}
		<div class="mt-[10px]">
			<ModuleChips selected={category} onSelect={selectCategory} {categories} />
		</div>
		<div class="mt-3">
			<SearchField bind:value={input} placeholder={searchHint} {onInput} {onSubmit} {onClear} />
		</div>
	{/if}
</div>

{#if loading}
	<GridSkeleton />
{:else if failed}
	<EmptyState
		icon="search_off_rounded"
		title="No pudimos cargar el catálogo"
		message="Revisa tu conexión e inténtalo de nuevo en unos segundos."
	/>
{:else if tiles.length === 0}
	{#if applied.trim() === '' && (category === 'korean_paper' || category === 'crowns')}
		<ConstructionState label={categoryName} koreanPaper={category === 'korean_paper'} />
	{:else}
		<EmptyState
			icon="search_off_rounded"
			title={text(StorefrontText.catalogEmptyTitle) || 'No encontramos productos'}
			message={text(StorefrontText.catalogEmptyBody) || 'Prueba otro término o elige un filtro diferente.'}
		/>
	{/if}
{:else}
	<ProductGrid
		{tiles}
		{category}
		insideFamily={family !== null}
		{sharedPricing}
		showCategory={family === null}
		onAdd={addFromCard}
	/>
{/if}

<StoreFooter />

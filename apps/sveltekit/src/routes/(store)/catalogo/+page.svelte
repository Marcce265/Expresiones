<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import FilterBar from '#lib/components/catalog/FilterBar.svelte';
	import GridSkeleton from '#lib/components/catalog/GridSkeleton.svelte';
	import ProductGrid from '#lib/components/catalog/ProductGrid.svelte';
	import { visibleCategories } from '#lib/catalog/categories.ts';
	import { catalogFilters, matchesFilter, requestedFilter } from '#lib/catalog/filtros.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import { metrics } from '#lib/metrics/client.ts';

	// `url.searchParams` no existe al prerenderizar: los parámetros se leen ya en el navegador.
	let params = $state<URLSearchParams | null>(null);
	$effect(() => {
		void page.url.href;
		params = new URLSearchParams(window.location.search);
	});

	const catalog = $derived(catalogStore.catalog);
	const failed = $derived(catalog === null && catalogStore.status === 'error');
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	const filters = $derived(catalogFilters(visibleCategories(catalog), catalog?.products ?? []));
	const wanted = $derived(params?.get('categoria') ?? null);
	const filter = $derived(requestedFilter(filters, wanted, params?.get('grupo') ?? null));
	const products = $derived(catalog ? catalog.products.filter((product) => matchesFilter(product, filter)) : []);

	// Los enlaces antiguos a una familia (`?familia=`) llevan ahora a su ficha.
	$effect(() => {
		const family = params?.get('familia');
		if (family) void goto(`/producto/${encodeURIComponent(family)}`, { replace: true });
	});

	// Categoría vista: solo la que el cliente pidió, ya con el catálogo cargado.
	$effect(() => {
		if (catalog === null || params === null || params.get('familia')) return;
		const seen = filter.category ?? (wanted !== null && catalog.categories.some((item) => item.slug === wanted) ? wanted : null);
		if (seen !== null) metrics.recordCategoryView(seen);
	});
</script>

<svelte:head>
	<title>{filter.category ? `${nombre(filter.label)} · ` : ''}Catálogo · Expresiones</title>
	<meta name="description" content="Catálogo de materiales y papel coreano de Expresiones. Cotiza sin registro." />
</svelte:head>

<div class="cata">
	<div class="tit">
		<h1 class="titulo">Nuestro <em>catálogo</em></h1>
		<FilterBar {filters} selected={filter.key} onSelect={(next) => void goto(next.href, { replace: true, reset: false })} />
	</div>
	<p class="solo" role="status">{catalog ? `${products.length} ${products.length === 1 ? 'producto' : 'productos'}` : ''}</p>
	{#if failed}
		<EmptyState title="No pudimos cargar el catálogo" message="Revisa tu conexión e inténtalo de nuevo en unos segundos.">
			{#snippet action()}<button type="button" class="boton" onclick={() => void catalogStore.reload()}>Reintentar</button>{/snippet}
		</EmptyState>
	{:else if catalog === null}
		<GridSkeleton />
	{:else if products.length === 0}
		<EmptyState title={text(StorefrontText.catalogEmptyTitle)} message={text(StorefrontText.catalogEmptyBody)} />
	{:else}
		<ProductGrid {products} eager={4} />
	{/if}
</div>

<style>
	.cata {
		padding: 44px var(--lado) 84px;
	}
	.tit {
		align-items: center;
	}
	@media (max-width: 760px) {
		.cata {
			padding: 26px 12px 56px;
		}
	}
</style>

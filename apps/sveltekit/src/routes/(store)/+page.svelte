<script lang="ts">
	import { onDestroy } from 'svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import HomeIntro from '#lib/components/home/HomeIntro.svelte';
	import TrustRow from '#lib/components/home/TrustRow.svelte';
	import FeaturedSection from '#lib/components/home/FeaturedSection.svelte';
	import SearchResults from '#lib/components/home/SearchResults.svelte';
	import { resolveHeroImage } from '#lib/catalog/images.ts';
	import { homeFeatured, homeProducts } from '#lib/catalog/home.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { catalogSearchDefaults, searchProducts } from '#lib/domain/search.ts';
	import type { CatalogTile } from '#lib/catalog/types.ts';
	import Icon from '#lib/components/Icon.svelte';

	const catalog = $derived(catalogStore.catalog);
	const loading = $derived(catalogStore.status === 'idle' || (catalogStore.status === 'loading' && catalog === null));
	const failed = $derived(catalogStore.status === 'error');

	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	let query = $state('');
	let visibleLimit = $state<number>(catalogSearchDefaults.pageSize);
	let debounce: ReturnType<typeof setTimeout> | undefined;
	let reportTimer: ReturnType<typeof setTimeout> | undefined;
	/** Retardo antes de informar una búsqueda sin resultados (`zeroResultTelemetryDebounce`). */
	const zeroResultDelayMs = 3000;

	function setQuery(value: string): void {
		query = value;
		visibleLimit = catalogSearchDefaults.pageSize;
	}
	/** `_reportEmptySearch`: una búsqueda sin coincidencias se informa una vez por visita. */
	function reportIfEmpty(raw: string): void {
		const term = raw.trim().toLowerCase();
		if (term.length < 2 || catalog === null) return;
		if (searchProducts(products, term).length > 0) return;
		metrics.recordZeroResultSearch(term);
	}
	function onInput(value: string): void {
		clearTimeout(debounce);
		clearTimeout(reportTimer);
		if (value.trim() === '') {
			setQuery('');
			return;
		}
		debounce = setTimeout(() => setQuery(value), catalogSearchDefaults.inputFilterDebounceMs);
		reportTimer = setTimeout(() => reportIfEmpty(value), zeroResultDelayMs);
	}
	function onSubmit(value: string): void {
		clearTimeout(debounce);
		clearTimeout(reportTimer);
		setQuery(value);
		reportIfEmpty(value);
	}
	onDestroy(() => {
		clearTimeout(debounce);
		clearTimeout(reportTimer);
	});

	const products = $derived(catalog ? homeProducts(catalog.products) : []);
	const trimmed = $derived(query.trim());
	const results = $derived<CatalogTile[]>(
		trimmed === '' ? [] : (searchProducts(products, trimmed, { expandFamilyMatches: true }) as CatalogTile[])
	);
	const visible = $derived(results.length <= visibleLimit ? results : results.slice(0, visibleLimit));
	const featured = $derived(catalog ? homeFeatured(catalog.products, catalogStore.popularSlugs) : []);
	const heroImage = $derived(
		catalog ? resolveHeroImage(text(StorefrontText.homeHeroImage)) : '/images/catalog_hero.webp'
	);
</script>

<svelte:head>
	<title>Expresiones · Materiales para crear y expresar más</title>
	<meta
		name="description"
		content="Limpiapipas premium, cintas, papel coreano y accesorios para manualidades y flores eternas. Cotiza sin registro y recoge en Huancayo o recibe por Shalom."
	/>
</svelte:head>

<div class="mx-auto max-w-storefront px-5 pt-3 pb-9">
	<!-- Cabecera de 768 a 1023 px: logo y accesos rápidos (`_AppHomeTopBar`). -->
	<div class="mb-[18px] hidden h-11 items-center gap-2 md:flex lg:hidden">
		<a href="/" class="flex flex-1 items-center" aria-label="Expresiones, ir al inicio">
			<img src="/images/brand/expresiones_mobile_v2.png" alt="Expresiones" height="38" width="116" class="h-[38px] w-auto object-contain object-left" />
		</a>
		<a href="/catalogo?categoria=materials" class="chip-soft gap-[6px] px-3 py-2 text-[12.5px] leading-[1.1] font-bold">
			<Icon name="auto_awesome_rounded" size={15} />
			Materiales
		</a>
		<a href="/catalogo?categoria=korean_paper" class="chip-soft gap-[6px] px-3 py-2 text-[12.5px] leading-[1.1] font-bold">
			<Icon name="layers_rounded" size={15} />
			Papel
		</a>
	</div>

	<HomeIntro
		title={text(StorefrontText.homeTitle)}
		subtitle={text(StorefrontText.homeSubtitle)}
		searchHint={text(StorefrontText.homeSearchHint)}
		{heroImage}
		{query}
		showHero={trimmed === ''}
		{loading}
		{onInput}
		{onSubmit}
		onClear={() => {
			clearTimeout(debounce);
			clearTimeout(reportTimer);
			setQuery('');
		}}
	/>

	{#if trimmed !== ''}
		<div class="mt-[30px] flex items-baseline" data-testid="search-header">
			<h2 class="flex-1 text-title-lg">Resultados</h2>
			<p class="text-body-sm text-muted">{results.length} {results.length === 1 ? 'resultado' : 'resultados'}</p>
		</div>
		<div class="mt-3">
			<SearchResults
				results={visible}
				total={results.length}
				onLoadMore={results.length > visible.length ? () => (visibleLimit += catalogSearchDefaults.pageSize) : null}
			/>
		</div>
	{:else}
		<div class="mt-7 hidden min-[700px]:mt-6 min-[700px]:block">
			<TrustRow />
		</div>
		<div class="mt-8 max-[699px]:mt-7">
			<FeaturedSection title={text(StorefrontText.homeFeaturedTitle)} tiles={featured} {loading} {failed} />
		</div>
	{/if}
</div>

<div class="h-3"></div>
<StoreFooter />

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { homeProducts, popularProducts } from '#lib/catalog/home.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import type { CatalogTile } from '#lib/catalog/types.ts';
	import { cardPrice, tileHref } from '#lib/catalog/view.ts';
	import { pastelPhoto } from '#lib/catalog/pastel.ts';
	import { formatSoles, tileImage } from '#lib/catalog/visual.ts';
	import { unitPriceFor } from '#lib/domain/pricing.ts';
	import { catalogSearchDefaults, searchProducts, variantDisplayName } from '#lib/domain/search.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { lockScroll, trapTab } from '#lib/ui/capa.ts';
	import { closeSearch, searchSheet } from '#lib/ui/search.svelte.ts';
	import Trazo from './Trazo.svelte';

	/** Pausa al escribir antes de contar una búsqueda como «final» (también se cuenta con Enter). */
	const searchSettleMs = 1200;
	/** Retardo antes de informar una búsqueda sin resultados. */
	const zeroResultDelayMs = 3000;

	let input = $state<HTMLInputElement | null>(null);
	let panel = $state<HTMLElement | null>(null);
	let query = $state('');
	let limit = $state<number>(catalogSearchDefaults.pageSize);
	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let zeroTimer: ReturnType<typeof setTimeout> | undefined;

	const catalog = $derived(catalogStore.catalog);
	const products = $derived(catalog ? homeProducts(catalog.products) : []);
	const trimmed = $derived(query.trim());
	const results = $derived<CatalogTile[]>(trimmed === '' ? [] : (searchProducts(products, trimmed) as CatalogTile[]));
	const suggested = $derived<CatalogTile[]>(
		popularProducts(products, catalogStore.popularSlugs, 6).map((product) => ({ product, variant: null }))
	);
	const list = $derived(trimmed === '' ? suggested : results.slice(0, limit));
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	function clearTimers(): void {
		clearTimeout(settleTimer);
		clearTimeout(zeroTimer);
	}
	function reportIfEmpty(raw: string): void {
		const term = raw.trim().toLowerCase();
		if (term.length < 2 || catalog === null || searchProducts(products, term).length > 0) return;
		metrics.recordZeroResultSearch(term);
	}
	function onInput(): void {
		limit = catalogSearchDefaults.pageSize;
		clearTimers();
		const value = query;
		if (value.trim() === '') return;
		settleTimer = setTimeout(() => metrics.recordSearch(value), searchSettleMs);
		zeroTimer = setTimeout(() => reportIfEmpty(value), zeroResultDelayMs);
	}
	function onSubmit(): void {
		clearTimers();
		if (trimmed === '') return;
		metrics.recordSearch(query);
		reportIfEmpty(query);
		// En el celular el teclado se guarda y deja ver los resultados.
		input?.blur();
	}

	$effect(() => {
		if (!searchSheet.open) return;
		query = searchSheet.start;
		const unlock = lockScroll();
		void tick().then(() => input?.focus({ preventScroll: true }));
		return () => {
			clearTimers();
			unlock();
			const { opener } = searchSheet;
			searchSheet.opener = null;
			if (opener?.isConnected) opener.focus({ preventScroll: true });
		};
	});
	// Al cambiar de pantalla se cierra.
	$effect(() => {
		void page.url.href;
		untrack(closeSearch);
	});

	function onkeydown(event: KeyboardEvent): void {
		if (!searchSheet.open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			closeSearch();
		} else if (event.key === 'Tab' && panel) trapTab(event, panel);
	}
	function priceOf(tile: CatalogTile): string {
		if (tile.variant) return formatSoles(unitPriceFor(tile.product, 1, tile.variant.id));
		const price = cardPrice(tile.product);
		return `${price.from ? 'Desde ' : ''}${formatSoles(price.cents)}`;
	}
</script>

<svelte:window {onkeydown} />

<button type="button" class={['velo', searchSheet.open && 'si']} tabindex="-1" aria-label="Cerrar el buscador" inert={!searchSheet.open} onclick={closeSearch}></button>
<div
	bind:this={panel}
	class={['buscador', searchSheet.open && 'si']}
	role="dialog"
	aria-modal="true"
	aria-label="Buscar productos"
	inert={!searchSheet.open}
	data-testid="search-sheet"
>
	<form
		class="linea"
		role="search"
		onsubmit={(event) => {
			event.preventDefault();
			onSubmit();
		}}
	>
		<Trazo name="lupa" />
		<input
			bind:this={input}
			bind:value={query}
			type="search"
			placeholder={text(StorefrontText.homeSearchHint) || 'Buscar por material o color'}
			aria-label="Buscar productos"
			autocomplete="off"
			enterkeyhint="search"
			maxlength={catalogSearchDefaults.maxQueryLength}
			oninput={onInput}
		/>
		<button type="button" onclick={closeSearch}>Cerrar</button>
	</form>
	{#if searchSheet.open}
		<div class="res" data-testid="search-results">
			<p class="solo" role="status">{trimmed === '' ? '' : `${results.length} ${results.length === 1 ? 'resultado' : 'resultados'}`}</p>
			{#if catalog === null}
				<p class="nada">{catalogStore.status === 'error' ? 'No pudimos cargar los productos. Revisa tu conexión e inténtalo de nuevo.' : 'Cargando productos…'}</p>
			{:else if trimmed !== '' && results.length === 0}
				<div class="nada" data-testid="search-empty">
					<p class="letrero">{text(StorefrontText.catalogEmptyTitle) || 'No encontramos productos'}</p>
					<p>Prueba con otra palabra, por ejemplo «cinta», «corona» o «papel».</p>
				</div>
			{:else}
				{#if trimmed === ''}<p class="pista">Lo más consultado</p>{/if}
				<ul>
					{#each list as tile (`${tile.product.id}::${tile.variant?.id ?? ''}`)}
						{@const image = (tile.variant ? null : pastelPhoto(tile.product, 480)) ?? tileImage(tile.product, tile.variant)}
						<li>
							<a href={tileHref(tile)} onclick={closeSearch}>
								<span class="mini">{#if image}<img src={image} alt="" width="64" height="64" loading="lazy" decoding="async" />{/if}</span>
								<span>{nombre(tile.product.name)}<small>{tile.variant ? nombre(variantDisplayName(tile.variant)) : `Por ${cardPrice(tile.product).unit}`}</small></span>
								<span class="num">{priceOf(tile)}</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if trimmed !== '' && results.length > list.length}
					<p class="mas"><button type="button" class="enl" onclick={() => (limit += catalogSearchDefaults.pageSize)}>Ver más resultados</button></p>
				{/if}
			{/if}
		</div>
	{/if}
</div>

<style>
	.velo {
		position: fixed;
		inset: 0;
		z-index: 50;
		width: 100%;
		cursor: default;
		background: #3b162173;
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 0.18s,
			visibility 0s 0.18s;
	}
	.velo.si {
		opacity: 1;
		visibility: visible;
		transition: opacity 0.24s;
	}
	.buscador {
		position: fixed;
		z-index: 51;
		inset: calc(10px + env(safe-area-inset-top)) 12px auto;
		display: flex;
		flex-direction: column;
		width: min(calc(100% - 24px), 820px);
		max-height: 88dvh;
		margin: 0 auto;
		overflow: hidden;
		border-radius: var(--r);
		background: var(--marfil);
		opacity: 0;
		visibility: hidden;
		transform: translateY(-24px);
		transition:
			transform 0.16s var(--sale),
			opacity 0.16s,
			visibility 0s 0.16s;
	}
	.buscador.si {
		opacity: 1;
		visibility: visible;
		transform: none;
		transition:
			transform 0.26s var(--sale),
			opacity 0.2s;
	}
	.linea {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--linea);
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		background: none;
		outline: 0;
		font-size: 21px;
	}
	input::placeholder {
		color: var(--suave);
	}
	input::-webkit-search-cancel-button {
		display: none;
	}
	.linea button {
		font-weight: 700;
		min-height: 44px;
		padding: 0 8px;
	}
	.res {
		overflow: auto;
		overscroll-behavior: contain;
		padding: 8px 20px max(24px, env(safe-area-inset-bottom));
	}
	.res a {
		display: grid;
		grid-template-columns: 64px 1fr auto;
		align-items: center;
		gap: 16px;
		padding: 10px 0;
		border-bottom: 1px solid var(--linea);
		line-height: 1.35;
	}
	.mini {
		width: 64px;
		height: 64px;
		overflow: hidden;
		border-radius: 16px;
		background: var(--piel);
	}
	.mini img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	small {
		display: block;
		font-size: 15px;
		color: var(--suave);
	}
	.pista {
		padding: 10px 0 2px;
		font-size: 15px;
		color: var(--suave);
	}
	.nada {
		padding: 26px 0;
	}
	.nada .letrero {
		margin-bottom: 6px;
		font-size: 27px;
		line-height: 1.2;
	}
	.mas {
		padding-top: 14px;
		text-align: center;
	}
	@media (hover: hover) {
		.res a:hover {
			color: var(--vino);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.buscador {
			transform: none;
		}
	}
</style>

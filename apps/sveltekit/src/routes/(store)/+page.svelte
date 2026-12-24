<script lang="ts">
	import { onDestroy } from 'svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import GridSkeleton from '#lib/components/catalog/GridSkeleton.svelte';
	import ProductGrid from '#lib/components/catalog/ProductGrid.svelte';
	import FilterBar from '#lib/components/catalog/FilterBar.svelte';
	import { categoryHref } from '#lib/components/nav.ts';
	import Trazo from '#lib/components/Trazo.svelte';
	import { cada, enLetras, nombre, unidades } from '#lib/catalog/texto.ts';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { bulkSavings } from '#lib/catalog/bulk-savings.ts';
	import { visibleCategories } from '#lib/catalog/categories.ts';
	import { allFilter, catalogFilters, matchesFilter } from '#lib/catalog/filtros.ts';
	import { homeProducts, popularProducts } from '#lib/catalog/home.ts';
	import { pastelPhoto, pastelTone } from '#lib/catalog/pastel.ts';
	import { customCover } from '#lib/catalog/portada.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { activeVariants, cardPrice, isSoldOut, tileAddTarget, tileHref } from '#lib/catalog/view.ts';
	import { familyCoverImage, formatSoles } from '#lib/catalog/visual.ts';
	import { rememberPhoto } from '#lib/ui/motion.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { openSearch } from '#lib/ui/search.svelte.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';

	const HERO = 'coronitas-decorativas';
	const LIMPIAPIPAS = 'limpiapipas-premium-8mm';
	const picks = [
		'cinta-eternal-love',
		'mariposas-decorativas',
		'cinta-corazones-dorados',
		'perlas-decorativas',
		'cinta-organza-con-perlas',
		'alambre-floral',
		'cinta-tornasol-4cm-7m',
		'papel-leche-cortado'
	];

	const catalog = $derived(catalogStore.catalog);
	const failed = $derived(catalog === null && catalogStore.status === 'error');
	const products = $derived(catalog ? homeProducts(catalog.products) : []);
	const bySlug = $derived(new Map(products.map((product) => [product.id, product])));
	const hero = $derived(bySlug.get(HERO) ?? null);
	/** Título, texto o foto cambiados desde «Portada» en el panel. */
	const cover = $derived(customCover(catalog?.settings ?? null));
	let brokenPhoto = $state<string | null>(null);
	const ownPhoto = $derived(cover.image !== null && cover.image !== brokenPhoto ? cover.image : null);

	const pipes = $derived(bySlug.get(LIMPIAPIPAS) ?? null);
	const pipeColors = $derived(pipes ? activeVariants(pipes).length : 0);

	/* ---- «Más consultados» con su filtro ---- */
	const filters = $derived(catalogFilters(visibleCategories(catalog), catalog?.products ?? []));
	let filterKey = $state('todo');
	const filter = $derived(filters.find((item) => item.key === filterKey) ?? allFilter);
	/** Ocho: en «Todo», la selección de la portada; si falta alguno o hay filtro, lo más consultado. */
	const featured = $derived.by(() => {
		const pool = products.filter((item) => matchesFilter(item, filter) && !isSoldOut(item));
		const chosen =
			filter.category === null
				? picks.map((slug) => pool.find((item) => item.id === slug)).filter((item): item is CatalogProduct => item !== undefined)
				: [];
		for (const item of popularProducts(pool, catalogStore.popularSlugs, 16)) {
			if (chosen.length >= 8) break;
			if (!chosen.includes(item)) chosen.push(item);
		}
		return chosen;
	});

	/** Los cuatro descuentos por cantidad más grandes de hoy. */
	const deals = $derived(
		products
			.flatMap((product) => {
				const saving = isSoldOut(product) ? null : bulkSavings(product);
				return saving && saving.percent > 0 ? [{ product, saving, price: cardPrice(product) }] : [];
			})
			.sort((a, b) => b.saving.percent - a.saving.percent)
			.slice(0, 4)
	);

	/* ---- agregar desde la portada ---- */
	const heroTarget = $derived(hero && !isSoldOut(hero) ? tileAddTarget({ product: hero, variant: null }) : null);
	let done = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));
	function addHero(): void {
		if (!hero || !heroTarget) return;
		if (!cartStore.add(hero, { variantId: heroTarget.variantId })) {
			notices.show('Revisa la disponibilidad o el límite del carrito.', { tone: 'info' });
			return;
		}
		done = true;
		clearTimeout(timer);
		timer = setTimeout(() => (done = false), 1500);
		notices.show(`${nombre(hero.name)} en tu carrito`, { actionLabel: 'Ver carrito', onAction: () => openCart() });
	}
	let heroPhoto = $state<HTMLElement | null>(null);

	// Papel coreano: cuántos diseños hay y a cuánto, siempre con los datos de hoy.
	const papers = $derived(products.filter((product) => product.category === 'korean_paper'));
	const designs = $derived(papers.reduce((sum, product) => sum + Math.max(1, activeVariants(product).length), 0));
	const paperPrice = $derived.by(() => {
		if (papers.length === 0) return '';
		const prices = papers.map(cardPrice);
		const low = prices.reduce((a, b) => (b.cents < a.cents ? b : a));
		if (prices.some((item) => item.cents !== low.cents || item.from)) return `Desde ${formatSoles(low.cents)} por ${low.unit}.`;
		const tiers = papers.map((product) => [...product.priceTiers].filter((tier) => tier.minQuantity > 1).sort((a, b) => a.minQuantity - b.minQuantity)[0]);
		const first = tiers[0];
		const same = first !== undefined && tiers.every((tier) => tier?.minQuantity === first.minQuantity && tier.unitPriceCents === first.unitPriceCents);
		return same && first.unitPriceCents < low.cents
			? `Cada ${low.unit} a ${formatSoles(low.cents)}, y a ${formatSoles(first.unitPriceCents)} ${cada(low.unit)} desde ${enLetras(first.minQuantity).toLowerCase()}.`
			: `Cada ${low.unit} a ${formatSoles(low.cents)}.`;
	});
	const facts = [
		{ icon: 'ok', title: 'Cotiza sin registro', text: 'Selecciona tus materiales y coordina directo, sin contraseñas.' },
		{ icon: 'porciento', title: 'Precios por volumen', text: 'El precio baja solo al llevar más limpiapipas, cintas y accesorios.' },
		{ icon: 'camion', title: 'Recojo y envíos Shalom', text: 'Recoge en nuestro local de Huancayo o recibe en todo el Perú.' }
	] as const;
</script>

<svelte:head>
	<title>Expresiones · Materiales para crear y expresar más</title>
	<meta
		name="description"
		content="Limpiapipas premium, cintas, papel coreano y accesorios para manualidades y flores eternas. Cotiza sin registro y recoge en Huancayo o recibe por Shalom."
	/>
	<link rel="preload" as="image" href="/images/pastel/coronitas-decorativas.webp" fetchpriority="high" />
</svelte:head>

<div class="bento" data-testid="home-hero">
	<section class="tarjeta lema">
		<p class="gota"><Trazo name="tienda" size={17} />Huancayo, con envíos a todo el Perú</p>
		{#if cover.title}
			<h1 class="letrero">{cover.title}</h1>
		{:else}
			<h1 class="letrero">Encuentra lo que <em>necesitas</em></h1>
		{/if}
		<p class="bajada">{cover.subtitle ?? 'Materiales, colores y acabados para crear detalles que expresan más.'}</p>
		<button type="button" class="busca" onclick={openSearch} aria-haspopup="dialog" data-testid="home-search">
			<Trazo name="lupa" /><span>Busca un material</span><b>Buscar</b>
		</button>
		<p class="popular">
			Popular:
			{#if catalog === null || pipes}<a class="gota" href={`/producto/${LIMPIAPIPAS}`}>Limpiapipas</a>{/if}
			<a class="gota" href="/catalogo?categoria=materials&grupo=cintas">Cintas</a>
			{#if catalog === null || papers.length > 0}<a class="gota" href={categoryHref('korean_paper')}>Papel coreano</a>{/if}
		</p>
	</section>

	{#if ownPhoto}
		<div class="estrella propia"><img src={ownPhoto} alt="" fetchpriority="high" onerror={() => (brokenPhoto = ownPhoto)} /></div>
	{:else if catalog === null || hero}
		<section class="estrella" style:background={hero ? pastelTone(hero) : '#fadde2'} data-testid="product-card">
			<div class="rotulo">
				<h2 class="letrero">{hero ? nombre(hero.name) : 'Coronita 3 cm dorada'}</h2>
				{#if hero}
					{@const saving = bulkSavings(hero)}
					{#if saving}<p class="gota num">Hasta −{saving.percent}% por mayor</p>{/if}
				{/if}
			</div>
			<a class="figura" href={`/producto/${HERO}`} tabindex="-1" aria-hidden="true" bind:this={heroPhoto} data-photo={HERO} data-fly-source onclick={() => rememberPhoto(HERO, heroPhoto)}>
				<img src={(hero && (pastelPhoto(hero) ?? familyCoverImage(hero))) ?? '/images/pastel/coronitas-decorativas.webp'} alt="" width="900" height="900" fetchpriority="high" />
			</a>
			{#if hero}
				<div class="pie">
					<b class="num">{formatSoles(cardPrice(hero).cents)}</b>
					<a href={tileHref({ product: hero, variant: null })} onclick={() => rememberPhoto(HERO, heroPhoto)}>Detalles</a>
					{#if heroTarget}
						<button type="button" class="boton" onclick={addHero}>{#if done}<Trazo name="ok" size={19} />Agregado{:else}Agregar{/if}</button>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	{#if catalog === null || pipes}
		<a class="mural" href={`/producto/${LIMPIAPIPAS}`}>
			<img src="/images/tienda/limpia.webp" alt="" width="560" height="784" />
			<span class="tarjeta">
				<b class="letrero">Limpiapipas</b>
				<small class="num">{pipeColors > 1 ? `${pipeColors} colores` : 'Muchos colores'}</small>
			</span>
		</a>
	{/if}
	<button type="button" class="jashy" onclick={() => tour.start()} data-guide="jashy">
		<span><b class="letrero">¿Primera vez?</b><small>Jashy te enseña a cotizar</small></span>
		<img src="/images/jashy_chibi_assistant.webp" alt="" width="640" height="585" />
	</button>
</div>

<ul class="hechos" data-testid="trust-row">
	{#each facts as fact (fact.title)}
		<li class="tarjeta"><i><Trazo name={fact.icon} /></i><div><h3>{fact.title}</h3><p>{fact.text}</p></div></li>
	{/each}
</ul>

<section class="sec" data-testid="home-featured">
	<div class="tit">
		<h2>{#if cover.featuredTitle}{cover.featuredTitle}{:else}Más <em>consultados</em>{/if}</h2>
		{#if catalog && filters.length > 2}<FilterBar {filters} selected={filter.key} onSelect={(next) => (filterKey = next.key)} />{/if}
	</div>
	{#if failed}
		<EmptyState title="No pudimos cargar los productos" message="Revisa tu conexión e inténtalo de nuevo.">
			{#snippet action()}<button type="button" class="boton" onclick={() => void catalogStore.reload()}>Reintentar</button>{/snippet}
		</EmptyState>
	{:else if catalog === null}
		<GridSkeleton />
	{:else}
		<ProductGrid products={featured} filas testid="home-grid" />
		<p class="centro"><a class="boton hueco" href="/catalogo">Ver los {products.length} productos</a></p>
	{/if}
</section>

{#if deals.length > 0}
	<section class="mayor" data-testid="home-deals">
		<div>
			<h2 class="letrero">Lleva más y paga <em>menos</em></h2>
			<p>El precio baja solo en tu carrito al llegar a la cantidad. No necesitas pedirlo.</p>
			<a class="boton" href="/catalogo">Ver productos</a>
		</div>
		<ul>
			{#each deals as { product, saving, price } (product.id)}
				<li>
					<a class="tarjeta" href={tileHref({ product, variant: null })}>
						<span class="mini" style:background={pastelTone(product)}><img src={pastelPhoto(product) ?? familyCoverImage(product)} alt="" width="84" height="84" loading="lazy" decoding="async" /></span>
						<span class="d">
							<b>{nombre(product.name)}</b>
							<small class="num">Desde {saving.bestMinQuantity} {unidades(price.unit, saving.bestMinQuantity)}</small>
							<span class="num"><s aria-label={`Antes ${formatSoles(price.cents)}`}>{formatSoles(price.cents)}</s> <strong>{formatSoles(saving.bestCents)}</strong></span>
						</span>
						<em class="num">−{saving.percent}%</em>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if papers.length > 0}
	<section class="papel tarjeta" data-testid="home-paper">
		<a class="zoom" href={categoryHref('korean_paper')} aria-label="Ver los papeles coreanos" tabindex="-1">
			<img src="/images/tienda/papel.webp" alt="Pliegos de papel coreano en tonos pastel y vino" width="1200" height="660" loading="lazy" decoding="async" />
		</a>
		<div>
			<h2 class="letrero">{enLetras(designs)} {designs === 1 ? 'diseño' : 'diseños'} de <em>papel coreano</em></h2>
			<p>Lisos, translúcidos, con corazones o con flores. {paperPrice}</p>
			<a class="boton" href={categoryHref('korean_paper')}>Ver los papeles</a>
		</div>
	</section>
{/if}

<style>
	/* Vitrina: lema, producto estrella, mural de colores y Jashy. Una sola entrada para todo el conjunto. */
	.bento {
		display: grid;
		grid-template-columns: 4fr 3fr 5fr;
		grid-template-rows: auto minmax(200px, 1fr);
		gap: 14px;
		padding: 14px var(--lado) 0;
		animation: store-aparece 0.4s ease both;
	}
	.lema {
		grid-column: 1 / 3;
		padding: clamp(28px, 3vw, 46px);
	}
	.lema h1 {
		max-width: 11ch;
		margin: 26px 0 14px;
		font-size: clamp(46px, 5.6vw, 84px);
		line-height: 0.98;
	}
	.bajada {
		max-width: 40ch;
		font-size: 18px;
		color: var(--suave);
	}
	.busca {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		max-width: 520px;
		min-height: 60px;
		margin: 26px 0 16px;
		padding: 6px 6px 6px 20px;
		border-radius: 999px;
		background: var(--fondo);
		color: var(--suave);
		text-align: left;
	}
	.busca span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.busca b {
		display: grid;
		place-items: center;
		min-height: 48px;
		padding: 0 24px;
		border-radius: 999px;
		background: var(--vino);
		color: #fff;
		font-weight: 800;
	}
	.popular {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--suave);
	}
	.popular .gota {
		min-height: 40px;
		background: var(--piel);
		color: var(--vino2);
	}

	.estrella {
		position: relative;
		grid-row: 1 / 3;
		grid-column: 3;
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		border-radius: var(--r);
	}
	.rotulo {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: start;
		justify-content: space-between;
		gap: 12px;
		padding: 26px 26px 0;
	}
	.rotulo h2 {
		font-size: 26px;
		line-height: 1.12;
	}
	.rotulo .gota {
		background: var(--vino);
		color: #fff;
	}
	.figura {
		position: relative;
		flex: 1;
		min-height: 300px;
	}
	.figura img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.propia img {
		position: absolute;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.pie {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 14px 14px;
		padding: 7px 7px 7px 22px;
		border-radius: 999px;
		background: var(--marfil);
	}
	.pie b {
		flex: 1;
		font: 650 23px/1.2 var(--font-display);
		white-space: nowrap;
	}
	.pie a {
		display: inline-flex;
		align-items: center;
		min-height: 48px;
		padding: 0 14px;
		font-weight: 700;
	}
	.pie .boton {
		min-width: 128px;
		min-height: 48px;
		padding: 0 20px;
	}

	.mural {
		position: relative;
		min-height: 210px;
		overflow: hidden;
		border-radius: var(--r);
		background: var(--piel);
	}
	.mural img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.6s var(--sale);
	}
	.mural span {
		position: absolute;
		left: 12px;
		bottom: 12px;
		padding: 9px 18px 10px;
		border-radius: 20px;
	}
	.mural b,
	.jashy b {
		display: block;
		font-size: 21px;
		line-height: 1.2;
	}
	.mural small,
	.jashy small {
		display: block;
		font-size: 14px;
		line-height: 1.35;
		color: var(--suave);
	}
	.jashy {
		position: relative;
		min-height: 210px;
		overflow: hidden;
		border-radius: var(--r);
		background: #faecc4;
		text-align: left;
	}
	.jashy span {
		position: absolute;
		top: 20px;
		left: 22px;
		right: 16px;
	}
	.jashy small {
		color: #6b4b22;
	}
	.jashy img {
		position: absolute;
		right: 50%;
		bottom: -14%;
		width: auto;
		height: 78%;
		max-width: none;
		translate: 50% 0;
		transition: transform 0.3s var(--sale);
	}

	.hechos {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 14px;
		padding: 14px var(--lado) 0;
	}
	.hechos li {
		display: flex;
		gap: 16px;
		padding: 22px 24px;
	}
	.hechos i {
		display: grid;
		flex: none;
		place-items: center;
		width: 46px;
		height: 46px;
		border-radius: 50%;
		background: var(--piel);
		color: var(--vino);
	}
	.hechos h3 {
		font-size: 17px;
		font-weight: 800;
	}
	.hechos p {
		font-size: 15px;
		line-height: 1.45;
		color: var(--suave);
	}
	.tit em {
		color: var(--vino);
	}
	.centro {
		padding-top: 32px;
		text-align: center;
	}

	.mayor {
		display: grid;
		grid-template-columns: 1fr 1.55fr;
		align-items: center;
		gap: 30px 4vw;
		margin: 72px var(--lado) 0;
		padding: clamp(24px, 3vw, 44px);
		border-radius: var(--r);
		background: #f9dde3;
	}
	.mayor h2,
	.papel h2 {
		font-size: clamp(32px, 3.6vw, 52px);
		line-height: 1.04;
	}
	.mayor > div p {
		max-width: 34ch;
		margin: 14px 0 24px;
	}
	.mayor ul {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.mayor li a {
		position: relative;
		display: flex;
		align-items: center;
		gap: 14px;
		height: 100%;
		padding: 12px 14px 12px 12px;
		border-radius: 24px;
		box-shadow: none;
		transition: transform 0.16s var(--sale);
	}
	.mini {
		flex: none;
		width: 84px;
		height: 84px;
		overflow: hidden;
		border-radius: 16px;
	}
	.mini img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.d {
		flex: 1;
		min-width: 0;
		line-height: 1.35;
	}
	.d > * {
		display: block;
	}
	.d b {
		padding-right: 62px;
	}
	.d small {
		font-size: 14px;
		color: var(--suave);
	}
	.d s {
		color: var(--suave);
	}
	.d strong {
		font: 650 21px/1.3 var(--font-display);
	}
	.mayor li em {
		position: absolute;
		top: 12px;
		right: 12px;
		padding: 2px 10px;
		border-radius: 999px;
		background: var(--rebajafondo);
		color: var(--rebaja);
		font-size: 15px;
		font-style: normal;
		font-weight: 800;
	}

	.papel {
		display: grid;
		grid-template-columns: 1.4fr 1fr;
		margin: 14px var(--lado) 0;
		padding: 12px;
	}
	.papel .zoom {
		min-height: 400px;
		border-radius: 18px;
	}
	.papel .zoom img {
		position: absolute;
		inset: 0;
	}
	.papel > div {
		align-self: center;
		padding: 34px clamp(20px, 4vw, 60px);
	}
	.papel p {
		max-width: 36ch;
		margin: 16px 0 24px;
	}
	@media (hover: hover) {
		.busca:hover b {
			background: var(--vino2);
		}
		.mural:hover img {
			transform: scale(1.035);
		}
		.jashy:hover img {
			transform: translateY(-5px);
		}
	}
	@media (min-width: 761px) and (max-width: 1080px) {
		.bento {
			grid-template-columns: 1.35fr 1fr;
			grid-template-rows: auto 1fr 1fr;
		}
		.lema {
			grid-column: 1 / -1;
		}
		.lema h1 {
			max-width: none;
		}
		.estrella {
			grid-row: 2 / 4;
			grid-column: 1;
			min-height: 470px;
		}
	}
	@media (max-width: 1080px) {
		.mayor {
			grid-template-columns: 1fr;
		}
		.hechos li {
			flex-direction: column;
			gap: 12px;
		}
	}
	@media (max-width: 760px) {
		.bento {
			grid-template-columns: 1fr 1fr;
			grid-template-rows: none;
			gap: 10px;
			padding-top: 10px;
		}
		.lema {
			grid-column: 1 / -1;
			padding: 22px 20px;
		}
		.lema h1 {
			margin: 18px 0 10px;
			font-size: clamp(42px, 13vw, 58px);
		}
		.bajada {
			font-size: 16px;
		}
		.busca {
			margin: 18px 0 14px;
			padding-left: 16px;
		}
		.pie a {
			padding: 0 8px;
		}
		.pie .boton {
			min-width: 112px;
		}
		.busca b {
			padding: 0 18px;
		}
		.estrella {
			grid-row: auto;
			grid-column: 1 / -1;
		}
		.rotulo {
			padding: 20px 18px 0;
		}
		.rotulo h2 {
			font-size: 23px;
		}
		.figura {
			flex: none;
			aspect-ratio: 1 / 0.86;
			min-height: 0;
			margin-top: -14px;
		}
		.propia {
			aspect-ratio: 16 / 10;
		}
		.pie {
			padding-left: 18px;
			margin: 0 10px 10px;
		}
		.mural,
		.jashy {
			min-height: 200px;
		}
		.mural b,
		.jashy b {
			font-size: 18px;
		}
		.mural span {
			left: 9px;
			bottom: 9px;
			padding: 8px 14px;
			border-radius: 18px;
		}
		.jashy span {
			top: 16px;
			left: 16px;
			right: 10px;
		}
		.jashy img {
			height: 68%;
		}
		.hechos {
			grid-template-columns: 1fr;
			gap: 10px;
			padding-top: 10px;
		}
		.hechos li {
			flex-direction: row;
			padding: 16px 18px;
		}
		.mayor {
			margin-top: 48px;
			padding: 26px 12px 12px;
		}
		.mayor > div {
			padding: 0 10px;
		}
		.mayor > div p {
			margin: 10px 0 18px;
		}
		.mayor ul {
			grid-template-columns: 1fr;
			gap: 8px;
		}
		.papel {
			grid-template-columns: 1fr;
			margin-top: 10px;
			padding: 10px;
		}
		.papel .zoom {
			min-height: 0;
			aspect-ratio: 1.35;
			border-radius: 20px;
		}
		.papel > div {
			padding: 24px 12px 20px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.mural img,
		.jashy img {
			transition: none;
		}
	}
</style>

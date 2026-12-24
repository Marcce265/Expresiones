<script lang="ts">
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import GridSkeleton from '#lib/components/catalog/GridSkeleton.svelte';
	import ProductGrid from '#lib/components/catalog/ProductGrid.svelte';
	import Petalos from '#lib/components/home/Petalos.svelte';
	import { categoryHref } from '#lib/components/nav.ts';
	import Trazo from '#lib/components/Trazo.svelte';
	import { cada, enLetras, nombre } from '#lib/catalog/texto.ts';
	import { homeProducts, popularProducts } from '#lib/catalog/home.ts';
	import { customCover } from '#lib/catalog/portada.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { activeVariants, cardPrice, isSoldOut, tileHref } from '#lib/catalog/view.ts';
	import { formatSoles } from '#lib/catalog/visual.ts';
	import { openSearch } from '#lib/ui/search.svelte.ts';

	const HERO = 'cinta-eternal-love';
	/** Materiales de la vitrina, con su foto vertical preparada. Si uno sale del catálogo, su foto no se muestra. */
	const showcase = [
		{ slug: 'cinta-satinada-100m', label: 'Cinta satinada', photo: 'satin' },
		{ slug: 'tul-con-perlas', label: 'Tul con perlas', photo: 'tul' },
		{ slug: 'limpiapipas-premium-8mm', label: 'Limpiapipas', photo: 'limpia' },
		{ slug: 'corona-dorada-perlada-7cm', label: 'Corona perlada', photo: 'corona' }
	] as const;
	const picks = [
		'cinta-organza-con-perlas',
		'tul-con-perlas',
		HERO,
		'perlas-decorativas',
		'cinta-corazones-dorados',
		'corona-dorada-perlada-5cm',
		'mariposas-decorativas',
		'cinta-tornasol-4cm-7m'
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

	const priceText = (product: CatalogProduct): string => {
		const price = cardPrice(product);
		return `${price.from ? 'Desde ' : ''}${formatSoles(price.cents)} por ${price.unit}`;
	};
	const materials = $derived(
		showcase.flatMap((item) => {
			const product = bySlug.get(item.slug);
			return catalog !== null && !product ? [] : [{ ...item, href: `/producto/${item.slug}`, price: product ? priceText(product) : '' }];
		})
	);

	/** Ocho para la portada: la selección de la dueña y, si falta alguno, lo más consultado. */
	const featured = $derived.by(() => {
		const chosen = picks.map((slug) => bySlug.get(slug)).filter((item): item is CatalogProduct => item !== undefined && !isSoldOut(item));
		for (const item of popularProducts(products, catalogStore.popularSlugs, 16)) {
			if (chosen.length >= 8) break;
			if (!chosen.includes(item) && !isSoldOut(item)) chosen.push(item);
		}
		return chosen;
	});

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
		{ title: 'Cotiza sin registro', text: 'Selecciona tus materiales y coordina directo, sin contraseñas.' },
		{ title: 'Precios por volumen', text: 'El precio baja solo al llevar más limpiapipas, cintas y accesorios.' },
		{ title: 'Recojo y envíos Shalom', text: 'Recoge en nuestro local de Huancayo o recibe en todo el Perú.' }
	];
</script>

<svelte:head>
	<title>Expresiones · Materiales para crear y expresar más</title>
	<meta
		name="description"
		content="Limpiapipas premium, cintas, papel coreano y accesorios para manualidades y flores eternas. Cotiza sin registro y recoge en Huancayo o recibe por Shalom."
	/>
	<link rel="preload" as="image" href="/images/tienda/portada-cel.webp" media="(max-width: 760px)" fetchpriority="high" />
	<link rel="preload" as="image" href="/images/tienda/portada.webp" media="(min-width: 761px)" fetchpriority="high" />
</svelte:head>

<section class={['hero', ownPhoto && 'propia']} data-testid="home-hero">
	{#if ownPhoto}
		<img class="fondo" src={ownPhoto} alt="" fetchpriority="high" onerror={() => (brokenPhoto = ownPhoto)} />
	{:else}
		<picture>
			<source media="(max-width: 760px)" srcset="/images/tienda/portada-cel.webp" width="900" height="882" />
			<img class="fondo" src="/images/tienda/portada.webp" alt="Rollos de cinta Eternal Love en rosado, negro y vino" width="1900" height="1060" fetchpriority="high" />
		</picture>
	{/if}
	<Petalos />
	<div class="txt">
		{#if cover.title}
			<h1 class="propio">{cover.title}</h1>
		{:else}
			<h1 aria-label="Todo para crear flores eternas">
				<span aria-hidden="true">Todo para crear</span><b aria-hidden="true"><i class="letra">F</i>lores<br />eternas</b>
			</h1>
		{/if}
		<p>{cover.subtitle ?? 'Cintas, papeles y detalles para tus ramos. Recojo en Huancayo y envíos a todo el Perú.'}</p>
		<div class="pares">
			<a class="boton" href="/catalogo">Ver productos</a>
			{#if catalog === null || papers.length > 0}<a class="enl" href={categoryHref('korean_paper')}>Ver papel coreano</a>{/if}
		</div>
	</div>
	{#if hero && !ownPhoto}<a class="enl nota" href={tileHref({ product: hero, variant: null })}>{nombre(hero.name)}, {formatSoles(cardPrice(hero).cents)}</a>{/if}
</section>

<button type="button" class="busca" onclick={openSearch} aria-haspopup="dialog" data-testid="home-search"><Trazo name="lupa" size={26} />¿Qué estás buscando?</button>

<section class="sec" data-testid="home-materials">
	<div class="tit"><h2>Elige tu material</h2></div>
	<ul class="mat">
		{#each materials as item (item.slug)}
			<li>
				<a href={item.href}>
					<span class="zoom"><img src={`/images/tienda/${item.photo}.webp`} alt="" width="560" height="784" loading="lazy" decoding="async" /></span>
					<h3>{item.label}</h3>
					<small class="num">{item.price || '\u00a0'}</small>
				</a>
			</li>
		{/each}
		{#if catalog === null || papers.length > 0}
			<li>
				<a href={categoryHref('korean_paper')}>
					<span class="zoom"><img src="/images/tienda/papel-alto.webp" alt="" width="520" height="650" loading="lazy" decoding="async" /></span>
					<h3>Papel coreano</h3>
					<small class="num">{papers.length > 0 ? `${designs} diseños` : '\u00a0'}</small>
				</a>
			</li>
		{/if}
	</ul>
</section>

<section class="sec" data-testid="home-featured">
	<div class="tit"><h2>{cover.featuredTitle ?? 'Cintas y detalles'}</h2></div>
	{#if failed}
		<EmptyState title="No pudimos cargar los productos" message="Revisa tu conexión e inténtalo de nuevo.">
			{#snippet action()}<button type="button" class="boton" onclick={() => void catalogStore.reload()}>Reintentar</button>{/snippet}
		</EmptyState>
	{:else if catalog === null}
		<GridSkeleton />
	{:else}
		<ProductGrid products={featured} filas testid="home-grid" />
		<p class="centro"><a class="enl" href="/catalogo">Ver los {products.length} productos</a></p>
	{/if}
</section>

{#if papers.length > 0}
	<section class="papel" data-testid="home-paper">
		<a class="zoom" href={categoryHref('korean_paper')} aria-label="Ver los papeles coreanos" tabindex="-1">
			<img src="/images/tienda/papel.webp" alt="Pliegos de papel coreano en tonos pastel y vino" width="1200" height="660" loading="lazy" decoding="async" />
		</a>
		<div>
			<h2 class="letrero">{enLetras(designs)} {designs === 1 ? 'diseño' : 'diseños'} de papel coreano</h2>
			<p>Lisos, translúcidos, con corazones o con flores. {paperPrice}</p>
			<a class="boton" href={categoryHref('korean_paper')}>Ver los papeles</a>
		</div>
	</section>
{/if}

<ul class="hechos" data-testid="trust-row">
	{#each facts as fact (fact.title)}<li><h3>{fact.title}</h3><p>{fact.text}</p></li>{/each}
</ul>

<style>
	.hero {
		position: relative;
		height: clamp(460px, calc(100svh - 72px - 84px), 54vw);
		overflow: hidden;
		background: #efdfd1;
	}
	.fondo {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: 100% 66%;
		animation: asienta 1.5s var(--sale) both;
	}
	@keyframes asienta {
		from {
			transform: scale(1.05);
		}
	}
	.txt {
		position: absolute;
		z-index: 3;
		top: 50%;
		left: var(--lado);
		width: min(43vw, 660px);
		transform: translateY(-50%);
	}
	h1 {
		font-family: var(--font-display);
		line-height: 1;
		letter-spacing: -0.012em;
		color: var(--vino);
	}
	h1 span {
		display: block;
		margin-bottom: 0.95em;
		font-size: clamp(28px, 2.9vw, 46px);
	}
	h1 b {
		display: block;
		padding-left: 0.44em;
		font-size: clamp(60px, 7.6vw, 124px);
		font-weight: 400;
		line-height: 0.98;
		letter-spacing: -0.02em;
	}
	h1 .letra {
		margin-left: -0.44em;
	}
	/* Título escrito por la dueña: hasta 54 letras, sin la inicial caligráfica. */
	h1.propio {
		font-size: clamp(38px, 5vw, 80px);
		line-height: 1.04;
		text-wrap: balance;
	}
	/* Foto de la dueña (16:9): al lado del texto, para que siempre se lea. */
	.propia .fondo {
		left: 50%;
		width: 50%;
		object-position: 50% 50%;
	}
	.propia .txt {
		width: calc(46% - var(--lado));
	}
	.txt p {
		max-width: 33ch;
		margin: 26px 0 32px;
		font-size: 19px;
	}
	.nota {
		position: absolute;
		z-index: 3;
		bottom: 18px;
		left: 49vw;
	}
	.busca {
		display: flex;
		align-items: center;
		gap: 18px;
		width: 100%;
		padding: 24px var(--lado);
		border-bottom: 1px solid var(--linea);
		font: 400 clamp(22px, 2.3vw, 32px) / 1.2 var(--font-display);
		text-align: left;
		color: var(--suave);
	}
	.busca:focus-visible {
		outline-offset: -4px;
	}
	.busca :global(svg) {
		color: var(--vino);
	}

	.mat {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 18px;
	}
	.mat a {
		display: block;
	}
	.mat .zoom {
		aspect-ratio: 3 / 4.2;
	}
	.mat h3 {
		margin-top: 14px;
		font: 400 24px/1.15 var(--font-display);
	}
	.mat small {
		font-size: 15px;
		color: var(--suave);
	}
	.centro {
		padding-top: 34px;
		text-align: center;
	}
	.papel {
		display: grid;
		grid-template-columns: 1.5fr 1fr;
		margin-top: 104px;
		background: var(--piel);
	}
	.papel .zoom {
		min-height: 500px;
	}
	.papel .zoom img {
		position: absolute;
		inset: 0;
	}
	.papel > div {
		align-self: center;
		padding: 60px 5vw;
	}
	.papel h2 {
		font-size: clamp(34px, 4vw, 58px);
		line-height: 1.06;
	}
	.papel p {
		max-width: 36ch;
		margin: 20px 0 28px;
		font-size: 18px;
	}
	.hechos {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 48px;
		padding: 88px var(--lado);
	}
	.hechos h3 {
		margin-bottom: 6px;
		font-size: 19px;
		font-weight: 500;
	}
	.hechos p {
		max-width: 38ch;
		color: var(--suave);
	}
	@media (min-width: 761px) and (max-width: 1080px) {
		.nota,
		.txt .enl {
			display: none;
		}
		.txt p {
			margin: 18px 0 20px;
			font-size: 17px;
		}
		.mat {
			gap: 12px;
		}
	}
	@media (max-width: 760px) {
		.hero {
			display: flex;
			flex-direction: column;
			height: auto;
			background: #ecdac9;
		}
		.fondo {
			position: static;
			height: auto;
			aspect-ratio: 1 / 0.98;
			object-position: 100% 50%;
		}
		.propia .fondo {
			width: 100%;
			aspect-ratio: 16 / 9;
		}
		.txt,
		.propia .txt {
			position: relative;
			top: auto;
			left: auto;
			order: -1;
			width: auto;
			padding: 30px 20px 8px;
			text-align: center;
			transform: none;
		}
		.propia .txt {
			padding-bottom: 28px;
		}
		h1.propio {
			font-size: clamp(36px, 11vw, 54px);
		}
		h1 span {
			margin-bottom: 0.7em;
			font-size: 29px;
		}
		h1 b {
			padding-left: 0.3em;
			font-size: clamp(50px, 17vw, 76px);
		}
		h1 .letra {
			margin-left: -0.3em;
		}
		.txt p {
			margin: 18px auto 20px;
			font-size: 17px;
		}
		.pares {
			justify-content: center;
		}
		.nota {
			bottom: 6px;
			left: 20px;
		}
		.busca {
			padding: 20px;
		}
		.mat {
			display: flex;
			gap: 12px;
			margin: 0 -20px;
			padding: 0 20px;
			overflow-x: auto;
			scroll-snap-type: x mandatory;
			scroll-padding: 0 20px;
			scrollbar-width: none;
		}
		.mat li {
			flex: 0 0 58vw;
			scroll-snap-align: start;
		}
		.papel {
			grid-template-columns: 1fr;
			margin-top: 64px;
		}
		.papel .zoom {
			min-height: 0;
			aspect-ratio: 1.25;
		}
		.papel > div {
			padding: 38px 20px 46px;
		}
		.hechos {
			grid-template-columns: 1fr;
			gap: 28px;
			padding: 60px 20px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.fondo {
			animation: none;
		}
	}
</style>

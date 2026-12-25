<script lang="ts">
	import '@fontsource-variable/nunito';
	import nunito from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?url';
	import fraunces from '#lib/fonts/fraunces-650.woff2?url';
	import './tienda.css';
	import { onMount, untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import AppNotice from '#lib/components/AppNotice.svelte';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import CartDrawer from '#lib/components/cart/CartDrawer.svelte';
	import JashyTour from '#lib/components/JashyTour.svelte';
	import PetaloFormas from '#lib/components/PetaloFormas.svelte';
	import SealLoader from '#lib/components/SealLoader.svelte';
	import SearchSheet from '#lib/components/SearchSheet.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import StoreHeader from '#lib/components/StoreHeader.svelte';
	import CookieNotice from '#lib/components/legal/CookieNotice.svelte';
	import VisitTracker from '#lib/metrics/VisitTracker.svelte';
	import LegalDialog from '#lib/components/legal/LegalDialog.svelte';
	import { activeNav } from '#lib/components/nav.ts';
	import { visibleCategories } from '#lib/catalog/categories.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { photoKey } from '#lib/catalog/view.ts';
	import { supabaseUrl } from '#lib/config/public.ts';
	import { canonicalUrl, isPersonalPath, siteUrl } from '#lib/config/site.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { flight, startFly } from '#lib/cart/fly.svelte.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { brand, homeDescription, homeTitle } from '#lib/seo/negocio.ts';
	import { trackNavigationDepth } from '#lib/ui/history.svelte.ts';
	import { growPhoto } from '#lib/ui/motion.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Agregar se ve en el vuelo y en el número del carrito; esto es lo mismo, para lectores de pantalla.
	let added = $state('');

	trackNavigationDepth();
	onMount(() => {
		catalogStore.start();
		cartStore.start();
		startFly();
		cartStore.onAdd(() => (added = `Agregado. ${cartStore.count} ${cartStore.count === 1 ? 'artículo' : 'artículos'} en tu carrito.`));
		checkoutStore.start();
	});

	// Al volver de una ficha, la foto grande regresa a su tarjeta (el desplazamiento ya se restauró).
	afterNavigate(({ from, to, type }) => {
		// Lo que Cloudflare escribió para la ficha con la que se entró (`functions/producto`) ya no describe esta página.
		if (type !== 'enter' && from?.url.pathname !== to?.url.pathname) for (const tag of document.head.querySelectorAll('[data-previa]')) tag.remove();
		const slug = from?.params?.slug;
		if (type === 'enter' || !slug || !from || from.url.href === to?.url.href) return;
		const key = photoKey(slug, from.url.searchParams.get('variante'));
		for (const photo of document.querySelectorAll<HTMLElement>(`[data-photo="${CSS.escape(key)}"]`)) {
			const { top, bottom, width } = photo.getBoundingClientRect();
			if (width > 0 && bottom > 0 && top < innerHeight) {
				growPhoto(key, photo);
				return;
			}
		}
	});

	// El catálogo llegó (o cambió): el carrito deja solo lo que sigue existiendo.
	$effect(() => {
		const catalog = catalogStore.catalog;
		if (catalog === null) return;
		const products = new Map(catalog.products.map((product) => [product.id, product]));
		untrack(() => cartStore.reconcile(products));
	});

	// `url.searchParams` no existe al prerenderizar: la categoría se lee ya en el navegador.
	let category = $state<string | null>(null);
	$effect(() => {
		void page.url.href;
		category = new URLSearchParams(window.location.search).get('categoria');
	});
	const categories = $derived(visibleCategories(catalogStore.catalog));
	const active = $derived.by(() => {
		const { pathname } = page.url;
		// En la ficha queda marcada la categoría del propio producto.
		const product = pathname.startsWith('/producto')
			? catalogStore.catalog?.products.find((item) => item.id === page.params.slug)
			: undefined;
		return activeNav({ pathname, category: product?.category ?? category, categories: categories.map((item) => item.slug) });
	});
	const cartCount = $derived(Math.max(0, cartStore.count - flight.pending));

	// La ficha del celular tiene su barra de compra abajo: los avisos salen encima.
	const buying = $derived(page.url.pathname.startsWith('/producto'));
</script>

<svelte:head>
	{#if supabaseUrl}
		<!-- El catálogo y las fotos vienen de Supabase: se abre la conexión mientras baja el código. -->
		<link rel="preconnect" href={new URL(supabaseUrl).origin} crossorigin="anonymous" />
		<link rel="preconnect" href={new URL(supabaseUrl).origin} />
	{/if}
	<!-- Las letras de lo primero que se ve: sin esto se piden recién después de los estilos. -->
	<link rel="preload" as="font" type="font/woff2" href={nunito} crossorigin="anonymous" />
	<link rel="preload" as="font" type="font/woff2" href={fraunces} crossorigin="anonymous" />
	<link rel="icon" type="image/png" href="/favicon.png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	{#if isPersonalPath(page.url.pathname)}
		<meta name="robots" content="noindex" />
	{:else}
		<link rel="canonical" href={canonicalUrl(page.url.pathname)} />
	{/if}
	<!-- Vista previa al compartir el enlace (WhatsApp, Facebook). -->
	<meta property="og:site_name" content={brand} />
	<meta property="og:type" content="website" />
	<meta property="og:locale" content="es_PE" />
	<meta property="og:title" content={homeTitle} />
	<meta property="og:description" content={homeDescription} />
	<meta property="og:url" content={canonicalUrl(page.url.pathname)} />
	<meta property="og:image" content={`${siteUrl}/images/compartir.jpg`} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<div class={['store', buying && 'comprando']}>
	<PetaloFormas />
	<StoreHeader {active} {cartCount} {categories} />
	<main>{@render children()}</main>
	<p class="solo" role="status" data-testid="cart-status">{added}</p>
	<StoreFooter />
	<BottomNav {active} {cartCount} />
	<CartDrawer />
	<SearchSheet />
	<AppNotice />
	<VisitTracker />
	<LegalDialog />
	<JashyTour />
	<CookieNotice />
	<SealLoader />
</div>

<style>
	main {
		min-height: 62svh;
		overflow-x: clip;
	}
	@media (max-width: 760px) {
		.store {
			--piso: 72px;
		}
		/* Ficha: el menú y, encima, la barra de compra. */
		.comprando {
			--piso: 138px;
		}
		main {
			padding-top: env(safe-area-inset-top);
		}
	}
</style>

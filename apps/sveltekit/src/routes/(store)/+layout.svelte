<script lang="ts">
	import '@fontsource-variable/fraunces/wght.css';
	import '@fontsource-variable/fraunces/wght-italic.css';
	import '@fontsource-variable/nunito';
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
	import { supabaseUrl } from '#lib/config/public.ts';
	import { canonicalUrl, isPersonalPath, siteUrl } from '#lib/config/site.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { flight, startFly } from '#lib/cart/fly.svelte.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { trackNavigationDepth } from '#lib/ui/history.svelte.ts';
	import { growPhoto } from '#lib/ui/motion.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	trackNavigationDepth();
	onMount(() => {
		catalogStore.start();
		cartStore.start();
		startFly();
		checkoutStore.start();
	});

	// Al volver de una ficha, la foto grande regresa a su tarjeta (el desplazamiento ya se restauró).
	afterNavigate(({ from, to, type }) => {
		const slug = from?.params?.slug;
		if (type === 'enter' || !slug || from?.url.pathname === to?.url.pathname) return;
		for (const photo of document.querySelectorAll<HTMLElement>(`[data-photo="${CSS.escape(slug)}"]`)) {
			const { top, bottom, width } = photo.getBoundingClientRect();
			if (width > 0 && bottom > 0 && top < innerHeight) {
				growPhoto(slug, photo);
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
	// Ficha y pasos del pedido: el celular deja sola la acción de esa pantalla y el carrito pasa arriba.
	const focused = $derived(buying || /^\/(carrito|coordinar|revisar)/.test(page.url.pathname));
	let path = '';
	$effect(() => {
		const next = page.url.pathname;
		// Un aviso «en tu carrito» ya no dice nada en la pantalla siguiente; los errores sí se quedan.
		if (path !== '' && path !== next) untrack(() => notices.current?.actionLabel && notices.dismiss(notices.current.id));
		path = next;
	});
</script>

<svelte:head>
	{#if supabaseUrl}
		<!-- El catálogo y las fotos vienen de Supabase: se abre la conexión mientras baja el código. -->
		<link rel="preconnect" href={new URL(supabaseUrl).origin} crossorigin="anonymous" />
		<link rel="preconnect" href={new URL(supabaseUrl).origin} />
	{/if}
	<link rel="icon" type="image/png" href="/favicon.png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	{#if isPersonalPath(page.url.pathname)}
		<meta name="robots" content="noindex" />
	{:else}
		<link rel="canonical" href={canonicalUrl(page.url.pathname)} />
	{/if}
	<!-- Vista previa al compartir el enlace (WhatsApp, Facebook). -->
	<meta property="og:site_name" content="Expresiones" />
	<meta property="og:type" content="website" />
	<meta property="og:locale" content="es_PE" />
	<meta property="og:title" content="Expresiones · Materiales para crear y expresar más" />
	<meta property="og:description" content="Materiales para manualidades y flores eternas. Cotiza sin registro." />
	<meta property="og:url" content={canonicalUrl(page.url.pathname)} />
	<meta property="og:image" content={`${siteUrl}/images/compartir.jpg`} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<div class={['store', buying && 'comprando', focused && 'atento']}>
	<PetaloFormas />
	<StoreHeader {active} {cartCount} {categories} />
	<main>{@render children()}</main>
	<StoreFooter />
	{#if !focused}<BottomNav {active} {cartCount} />{/if}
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
		.atento {
			--piso: 0px;
		}
		.comprando {
			--piso: 76px;
		}
	}
</style>

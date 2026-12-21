<script lang="ts">
	import '@fontsource-variable/fraunces';
	import '@fontsource-variable/nunito';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import AppNotice from '#lib/components/AppNotice.svelte';
	import CartDrawer from '#lib/components/cart/CartDrawer.svelte';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import DesktopNav from '#lib/components/DesktopNav.svelte';
	import JashyButton from '#lib/components/JashyButton.svelte';
	import JashyTour from '#lib/components/JashyTour.svelte';
	import SealLoader from '#lib/components/SealLoader.svelte';
	import CookieNotice from '#lib/components/legal/CookieNotice.svelte';
	import VisitTracker from '#lib/metrics/VisitTracker.svelte';
	import LegalDialog from '#lib/components/legal/LegalDialog.svelte';
	import { activeNav } from '#lib/components/nav.ts';
	import { tipsFor } from '#lib/components/tips.ts';
	import { visibleCategories } from '#lib/catalog/categories.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { startFly } from '#lib/cart/fly.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';
	import { navOrigin, trackNavigationDepth } from '#lib/ui/history.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const legalPaths = new Set(['/terminos', '/privacidad', '/entrega-devolucion', '/cookies', '/libro-de-reclamaciones']);

	trackNavigationDepth();
	onMount(() => {
		catalogStore.start();
		cartStore.start();
		startFly();
		checkoutStore.start();
		tour.loadPreferences();
	});

	// Primera visita: la guía de Jashy sale en el inicio cuando el catálogo ya cargó.
	$effect(() => {
		if (page.url.pathname !== '/') return;
		if (catalogStore.status !== 'ready' && catalogStore.status !== 'error') return;
		const frame = requestAnimationFrame(() => requestAnimationFrame(() => tour.maybeStartOnboarding()));
		return () => cancelAnimationFrame(frame);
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
	// El detalle de producto conserva la pestaña de la que se abrió (`currentIndex: _index` en Flutter):
	// sin pantalla previa (enlace directo) el índice es el inicial, Inicio. Desde el catálogo manda
	// la categoría del propio producto (`catalogCategory: product.category`).
	const categories = $derived(visibleCategories(catalogStore.catalog));
	const categorySlugs = $derived(categories.map((item) => item.slug));
	const active = $derived.by(() => {
		const { pathname } = page.url;
		if (pathname.startsWith('/producto')) {
			const origin = navOrigin.pathname ?? '/';
			if (origin.startsWith('/catalogo')) {
				const slug = decodeURIComponent(pathname.split('/')[2] ?? '');
				const product = catalogStore.catalog?.products.find((item) => item.id === slug);
				return activeNav({ pathname: origin, category: product?.category ?? navOrigin.category, categories: categorySlugs });
			}
			return activeNav({ pathname: origin, category: navOrigin.category, categories: categorySlugs });
		}
		return activeNav({ pathname, category, categories: categorySlugs });
	});
	const cartCount = $derived(cartStore.count);
	// El detalle de producto es una pantalla apilada: sin cabecera ni barra inferior bajo 1024 px.
	const stacked = $derived(page.url.pathname.startsWith('/producto'));
	// Los documentos legales son pantallas sueltas (sin navegación ni asistente), como en Flutter.
	const bare = $derived(legalPaths.has(page.url.pathname.replace(/\/$/, '')));
</script>

<svelte:head>
	<link rel="icon" type="image/png" href="/favicon.png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
</svelte:head>

<div class="store">
	<div class="min-h-screen lg:flex">
		{#if !bare}<DesktopNav active={active.sidebar} {cartCount} {categories} />{/if}
		<!-- Sin cabecera superior: cada pantalla empieza con su contenido. El espacio de la barra flotante
		     lo reserva el pie (--dock-space) para que su fondo llegue hasta abajo sin franja vacía. -->
		<div
			class={['min-w-0 flex-1 pt-[env(safe-area-inset-top)] lg:pt-0', !stacked && !bare && '[--dock-space:44px] lg:[--dock-space:0px]']}
		>
			<main>{@render children()}</main>
		</div>
		{#if !stacked && !bare}<BottomNav active={active.bar} {cartCount} />{/if}
		{#if !bare}<JashyButton tips={tipsFor(page.url.pathname)} raised={!stacked} />{/if}
	</div>
	{#if !bare}<CartDrawer />{/if}
	<AppNotice />
	<VisitTracker />
	<LegalDialog />
	<JashyTour />
	<CookieNotice />
	<!-- Precarga con el sello: la tienda aparece cuando termina la animación y el catálogo está listo. -->
	<SealLoader ready={catalogStore.status === 'ready' || catalogStore.status === 'error'} />
</div>

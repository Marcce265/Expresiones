<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import AppNotice from '#lib/components/AppNotice.svelte';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import DesktopNav from '#lib/components/DesktopNav.svelte';
	import JashyButton from '#lib/components/JashyButton.svelte';
	import JashyTour from '#lib/components/JashyTour.svelte';
	import LegalDialog from '#lib/components/legal/LegalDialog.svelte';
	import MobileHeader from '#lib/components/MobileHeader.svelte';
	import { activeNav } from '#lib/components/nav.ts';
	import { tipsFor } from '#lib/components/tips.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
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
	const active = $derived.by(() => {
		const { pathname } = page.url;
		if (pathname.startsWith('/producto')) {
			const origin = navOrigin.pathname ?? '/';
			if (origin.startsWith('/catalogo')) {
				const slug = decodeURIComponent(pathname.split('/')[2] ?? '');
				const product = catalogStore.catalog?.products.find((item) => item.id === slug);
				return activeNav({ pathname: origin, category: product?.category ?? navOrigin.category });
			}
			return activeNav({ pathname: origin, category: navOrigin.category });
		}
		return activeNav({ pathname, category });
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

<div class="min-h-screen lg:flex">
	{#if !bare}<DesktopNav active={active.sidebar} {cartCount} />{/if}
	<div class={['min-w-0 flex-1', stacked || bare ? '' : 'md:pb-[69px] lg:pb-0']}>
		{#if !stacked && !bare}<MobileHeader active={active.bar} {cartCount} />{/if}
		<main>{@render children()}</main>
	</div>
	{#if !stacked && !bare}<BottomNav active={active.bar} {cartCount} />{/if}
	{#if !bare}<JashyButton tips={tipsFor(page.url.pathname)} raised={!stacked} />{/if}
</div>
<AppNotice />
<LegalDialog />
<JashyTour />

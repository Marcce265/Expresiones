<script lang="ts">
	import { page } from '$app/state';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import type { CatalogCategory } from '#lib/catalog/types.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import { openSearch } from '#lib/ui/search.svelte.ts';
	import { categoryHref, type NavKey } from './nav.ts';
	import Trazo from './Trazo.svelte';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
		/** Categorías públicas con productos, en el orden de la dueña. */
		categories: readonly CatalogCategory[];
	}
	let { active, cartCount = 0, categories }: Props = $props();

	// Los materiales son el catálogo mismo («Productos»); las demás categorías tienen su enlace.
	const links = $derived<{ key: NavKey; label: string; href: string; guide?: string }[]>([
		{ key: 'catalog', label: 'Productos', href: '/catalogo', guide: 'nav-catalog' },
		...categories
			.filter((item) => item.slug !== 'materials')
			.slice(0, 3)
			.map((item) => ({ key: `category:${item.slug}` as NavKey, label: nombre(item.name), href: categoryHref(item.slug) })),
		{ key: 'help', label: 'Ayuda', href: '/ayuda', guide: 'nav-help' }
	]);

	let scrollY = $state(0);

	/** El botón Carrito abre el panel lateral; con Ctrl/Cmd/medio clic (o ya en /carrito) navega como un enlace. */
	function onCartClick(event: MouseEvent): void {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (page.url.pathname.startsWith('/carrito')) return;
		event.preventDefault();
		openCart();
	}
</script>

<svelte:window bind:scrollY />

{#snippet nav()}
	<nav class="nav" aria-label="Navegación principal">
		{#each links as link (link.key)}
			<a href={link.href} data-guide={link.guide} aria-current={active === link.key ? 'page' : undefined}>{link.label}</a>
		{/each}
	</nav>
{/snippet}

<header class={['cab', scrollY > 8 && 'baja']} data-testid="store-header">
	<a href="/" class="logo" aria-label="Expresiones Eternas, ir al inicio" data-guide="nav-home" aria-current={active === 'home' ? 'page' : undefined}>
		<img src="/images/brand/ramo.webp" alt="" width="300" height="327" />
	</a>
	{@render nav()}
	<div class="acc">
		<button type="button" onclick={() => openSearch()} aria-haspopup="dialog" aria-label="Buscar" data-testid="open-search">
			<Trazo name="lupa" /><span class="pal">Buscar</span>
		</button>
		<a
			href="/carrito"
			class="bolsa"
			data-guide="nav-cart"
			data-cart-target
			aria-haspopup="dialog"
			aria-label={cartCount > 0 ? `Carrito, ${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'}` : 'Carrito'}
			aria-current={active === 'cart' ? 'page' : undefined}
			onclick={onCartClick}
		>
			<Trazo name="bolsa" /><span class="pal">Carrito</span>
			{#if cartCount > 0}
				<span class="cuenta num" data-testid="cart-badge">{#key cartCount}<b>{cartCount}</b>{/key}</span>
			{/if}
		</a>
	</div>
</header>

<style>
	/* Barra flotante: cápsula blanca que acompaña al bajar. */
	.cab {
		position: sticky;
		top: calc(10px + env(safe-area-inset-top));
		z-index: 20;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		min-height: 66px;
		margin: calc(10px + env(safe-area-inset-top)) var(--lado) 0;
		padding: 7px 8px 7px 12px;
		border-radius: 999px;
		background: var(--marfil);
		box-shadow: var(--sombra);
		transition: box-shadow 0.2s;
	}
	.baja {
		box-shadow:
			0 1px 2px #5a28330f,
			0 14px 34px #5a283324;
	}
	.nav {
		display: flex;
		gap: 4px;
	}
	.nav a,
	.acc > * {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 48px;
		padding: 0 16px;
		border-radius: 999px;
		font-weight: 700;
		white-space: nowrap;
		transition:
			background-color 0.16s,
			color 0.16s,
			transform 0.16s var(--sale);
	}
	.acc > :active {
		transform: scale(0.97);
	}
	.nav [aria-current='page'] {
		background: var(--piel);
		color: var(--vino);
	}
	.logo {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		justify-self: start;
		min-width: 48px;
		min-height: 48px;
	}
	/* Solo el ramito, 2 px más grande que los iconos (22), como pidió el dueño. */
	.logo img {
		width: auto;
		height: 24px;
	}
	.acc {
		display: flex;
		justify-content: flex-end;
		gap: 4px;
	}
	.bolsa {
		position: relative;
		background: var(--vino);
		color: #fff;
	}
	.cuenta {
		min-width: 24px;
		height: 24px;
		margin-right: -6px;
		padding: 0 6px;
		overflow: hidden;
		border-radius: 12px;
		background: #fff;
		color: var(--vino);
		font-size: 13px;
		line-height: 24px;
		text-align: center;
	}
	.cuenta b {
		display: block;
		font-weight: 800;
		animation: llega 0.26s var(--sale);
	}
	@keyframes llega {
		from {
			transform: translateY(100%);
		}
	}
	@media (hover: hover) {
		.nav a:hover,
		.acc > button:hover {
			background: var(--fondo);
		}
		.bolsa:hover {
			background: var(--vino2);
		}
	}
	@media (max-width: 1080px) {
		.cab {
			grid-template-columns: auto 1fr auto;
			padding-left: 8px;
		}
		.nav {
			justify-content: center;
		}
		.nav a {
			padding: 0 11px;
		}
		.pal {
			display: none;
		}
		.acc > * {
			justify-content: center;
			min-width: 48px;
			padding: 0 13px;
		}
	}
	@media (max-width: 760px) {
		/* En el celular el único menú es el de abajo: aquí solo queda el ramito, sin barra, y sube con la página. */
		.cab {
			position: relative;
			top: 0;
			grid-template-columns: 1fr auto 1fr;
			min-height: 48px;
			margin: calc(6px + env(safe-area-inset-top)) 12px 0;
			padding: 0;
			background: none;
			box-shadow: none;
		}
		.nav {
			display: none;
		}
		.logo {
			grid-column: 2;
			grid-row: 1;
		}
		.acc {
			display: contents;
		}
		.acc > * {
			grid-row: 1;
		}
		.acc > button {
			grid-column: 1;
			justify-self: start;
		}
		.bolsa {
			grid-column: 3;
			justify-self: end;
		}
		:global(.store:not(.atento)) .acc > * {
			display: none;
		}
		/* Ficha: sin menú abajo, el carrito acompaña para ver cómo sube el número. */
		:global(.comprando) .bolsa {
			position: fixed;
			top: calc(6px + env(safe-area-inset-top));
			right: 12px;
			box-shadow: 0 6px 18px #5a283333;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cuenta b {
			animation: none;
		}
	}
</style>

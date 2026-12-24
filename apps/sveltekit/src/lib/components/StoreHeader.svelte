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

{#snippet nav(className: string)}
	<nav class={['nav', className]} aria-label="Navegación principal">
		{#each links as link (link.key)}
			<a href={link.href} data-guide={link.guide} aria-current={active === link.key ? 'page' : undefined}>{link.label}</a>
		{/each}
	</nav>
{/snippet}

<header class={['cab', scrollY > 8 && 'baja']} data-testid="store-header">
	{@render nav('arriba')}
	<a href="/" class="logo" aria-label="Expresiones Eternas, ir al inicio" data-guide="nav-home" aria-current={active === 'home' ? 'page' : undefined}>
		<img src="/images/brand/ramo.webp" alt="" width="300" height="327" />
	</a>
	<div class="acc">
		<button type="button" onclick={openSearch} aria-haspopup="dialog" aria-label="Buscar" data-testid="open-search">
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
{@render nav('abajo')}

<style>
	.cab {
		position: sticky;
		top: 0;
		z-index: 20;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		min-height: 72px;
		padding: calc(8px + env(safe-area-inset-top)) 3.2vw 8px;
		background: var(--marfil);
		border-bottom: 1px solid transparent;
		transition: border-color 0.2s;
	}
	.baja {
		border-color: var(--linea);
	}
	.nav {
		display: flex;
		gap: 30px;
	}
	.nav a,
	.acc > * {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		white-space: nowrap;
	}
	.nav [aria-current='page'] {
		color: var(--vino);
		background: linear-gradient(var(--oro), var(--oro)) 0 calc(50% + 13px) / 100% 1px no-repeat;
	}
	.abajo {
		display: none;
	}
	.logo {
		display: grid;
		place-items: center;
		min-width: 44px;
		min-height: 44px;
	}
	.logo img {
		width: auto;
		height: 24px;
	}
	.acc {
		display: flex;
		justify-content: flex-end;
		gap: 22px;
	}
	.bolsa {
		position: relative;
	}
	.cuenta {
		position: absolute;
		top: -3px;
		/* Crece hacia afuera: con tres cifras no tapa la palabra. */
		left: calc(100% - 3px);
		min-width: 22px;
		height: 22px;
		padding: 0 6px;
		overflow: hidden;
		border-radius: 11px;
		background: var(--vino);
		color: #fff;
		font-size: 13px;
		line-height: 22px;
		text-align: center;
	}
	.cuenta b {
		display: block;
		font-weight: 500;
		animation: llega 0.26s var(--sale);
	}
	@keyframes llega {
		from {
			transform: translateY(100%);
		}
	}
	@media (hover: hover) {
		.nav a:hover,
		.acc > *:hover {
			color: var(--vino);
		}
	}
	@media (max-width: 1080px) {
		.arriba {
			gap: clamp(14px, 2vw, 22px);
		}
		.acc {
			gap: 10px;
		}
		.acc > * {
			justify-content: center;
			min-width: 44px;
		}
		.pal {
			display: none;
		}
		.cuenta {
			top: 0;
			right: 0;
			left: auto;
		}
	}
	@media (max-width: 760px) {
		.cab {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 10px;
			min-height: 56px;
			padding: calc(6px + env(safe-area-inset-top)) 12px 2px 18px;
		}
		.arriba {
			display: none;
		}
		.logo {
			justify-self: start;
			justify-items: start;
		}
		.acc {
			gap: 2px;
		}
		.cuenta {
			top: 2px;
			right: -2px;
			min-width: 20px;
			height: 20px;
			padding: 0 5px;
			line-height: 20px;
		}
		.abajo {
			display: flex;
			justify-content: safe center;
			gap: 28px;
			padding: 0 20px;
			overflow-x: auto;
			scrollbar-width: none;
			border-bottom: 1px solid var(--linea);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cuenta b {
			animation: none;
		}
	}
</style>

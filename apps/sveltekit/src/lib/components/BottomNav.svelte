<script lang="ts">
	import { page } from '$app/state';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import { openSearch } from '#lib/ui/search.svelte.ts';
	import { hrefs, type NavKey, type StaticNavKey } from './nav.ts';
	import Trazo, { type TrazoName } from './Trazo.svelte';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
	}
	let { active, cartCount = 0 }: Props = $props();

	const items: { key: StaticNavKey; label: string; icon: TrazoName }[] = [
		{ key: 'home', label: 'Inicio', icon: 'casa' },
		{ key: 'catalog', label: 'Productos', icon: 'cuadros' },
		{ key: 'cart', label: 'Carrito', icon: 'bolsa' },
		{ key: 'help', label: 'Ayuda', icon: 'duda' }
	];
	const current = $derived<StaticNavKey | null>(active?.startsWith('category:') ? 'catalog' : (active as StaticNavKey | null));

	/** Igual que arriba: el carrito abre el panel; con Ctrl/Cmd navega como un enlace. */
	function onCartClick(event: MouseEvent): void {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (page.url.pathname.startsWith('/carrito')) return;
		event.preventDefault();
		openCart();
	}
</script>

<!-- El único menú del celular: cápsula flotante; el destino activo muestra su nombre. -->
<nav class="dock" aria-label="Navegación principal" data-testid="bottom-nav">
	{#each items as item (item.key)}
		{#if item.key === 'cart'}
			<button type="button" aria-label="Buscar" aria-haspopup="dialog" data-testid="open-search" onclick={() => openSearch()}><Trazo name="lupa" /></button>
		{/if}
		<a
			href={hrefs[item.key]}
			class={[current === item.key && 'si']}
			data-guide={`nav-${item.key}`}
			data-cart-target={item.key === 'cart' ? '' : undefined}
			aria-haspopup={item.key === 'cart' ? 'dialog' : undefined}
			aria-current={current === item.key ? 'page' : undefined}
			aria-label={item.key === 'cart' && cartCount > 0 ? `Carrito, ${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'}` : item.label}
			onclick={item.key === 'cart' ? onCartClick : undefined}
		>
			<Trazo name={item.icon} />
			{#if current === item.key}<span>{item.label}</span>{/if}
			{#if item.key === 'cart' && cartCount > 0}<b class="num" data-testid="cart-badge">{cartCount}</b>{/if}
		</a>
	{/each}
</nav>

<style>
	.dock {
		position: fixed;
		z-index: 30;
		bottom: calc(12px + env(safe-area-inset-bottom));
		left: 50%;
		display: none;
		gap: 2px;
		padding: 5px;
		border-radius: 999px;
		background: var(--marfil);
		box-shadow:
			0 0 0 1px #5a28330d,
			0 10px 30px #5a28333d;
		transform: translateX(-50%);
	}
	a,
	button {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-width: 48px;
		height: 48px;
		border-radius: 999px;
		font-size: 15px;
		font-weight: 800;
		transition: transform 0.16s var(--sale);
	}
	a:active,
	button:active {
		transform: scale(0.95);
	}
	.si {
		padding: 0 14px;
		background: var(--vino);
		color: #fff;
	}
	b {
		position: absolute;
		top: 3px;
		right: 5px;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: 10px;
		background: var(--vino);
		color: #fff;
		font-size: 12px;
		line-height: 20px;
		text-align: center;
	}
	@media (max-width: 350px) {
		span {
			display: none;
		}
	}
	@media (max-width: 760px) {
		.dock {
			display: flex;
		}
	}
</style>

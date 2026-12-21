<script lang="ts">
	import { page } from '$app/state';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import Icon from './Icon.svelte';
	import { hrefs, type NavKey, type StaticNavKey } from './nav';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
	}
	let { active, cartCount = 0 }: Props = $props();

	const items: { key: StaticNavKey; label: string; outline: IconName; filled: IconName }[] = [
		{ key: 'home', label: 'Inicio', outline: 'home_outlined', filled: 'home_rounded' },
		{ key: 'catalog', label: 'Catálogo', outline: 'grid_view_outlined', filled: 'grid_view_rounded' },
		{ key: 'cart', label: 'Carrito', outline: 'shopping_cart_outlined', filled: 'shopping_cart_rounded' },
		{ key: 'help', label: 'Ayuda', outline: 'help_outline_rounded', filled: 'help_rounded' }
	];

	/** El botón Carrito abre el panel lateral; con Ctrl/Cmd/medio clic (o ya en /carrito) navega como un enlace. */
	function onCartClick(event: MouseEvent): void {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (page.url.pathname.startsWith('/carrito')) return;
		event.preventDefault();
		openCart();
	}
</script>

<!-- Barra flotante en cápsula (celular y tableta): ramo a la izquierda, solo el destino activo muestra su texto. -->
<nav
	class="dock fixed bottom-[calc(15px+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-max max-w-[calc(100%-22px)] -translate-x-1/2 items-center gap-[6px] rounded-full px-[9px] py-[6px] lg:hidden"
	aria-label="Navegación principal"
>
	<img src="/images/brand/ramo.webp" alt="" width="300" height="327" class="mr-[3px] ml-[2px] h-[32px] w-auto shrink-0 mix-blend-multiply" />
	{#each items as item (item.key)}
		{@const selected = active === item.key}
		<a
			href={hrefs[item.key]}
			data-guide={`nav-${item.key}`}
			data-cart-target={item.key === 'cart' ? '' : undefined}
			aria-haspopup={item.key === 'cart' ? 'dialog' : undefined}
			onclick={item.key === 'cart' ? onCartClick : undefined}
			aria-current={selected ? 'page' : undefined}
			aria-label={item.label}
			class={[
				'relative flex h-[41px] min-w-[44px] shrink-0 items-center justify-center gap-[7px] rounded-full text-[13px] font-bold whitespace-nowrap transition-colors duration-150',
				selected ? 'bg-rose px-[15px] text-crema shadow-[var(--flotante)]' : 'text-ink hover:bg-pink-soft/70'
			]}
		>
			<Icon name={selected ? item.filled : item.outline} size={20} />
			{#if selected}<span>{item.label}</span>{/if}
			{#if item.key === 'cart' && cartCount > 0}
				<span
					class="absolute -top-[2px] -right-[2px] min-w-4 rounded-full bg-rose px-1 text-center text-[10px] leading-4 font-extrabold text-crema ring-2 ring-[#fcf8f2]"
					data-testid="cart-badge">{cartCount}</span
				>
			{/if}
		</a>
	{/each}
</nav>

<style>
	/* Misma cápsula que la barra del panel: crema con relieve suave. */
	.dock {
		background: linear-gradient(145deg, #fffbf4, #fcf8f2 47%, #faf4ec);
		box-shadow:
			0 4px 14px #622b2d1f,
			0 1px 4px #65342b13,
			inset 0 1px 1px #fffcf4;
	}
</style>

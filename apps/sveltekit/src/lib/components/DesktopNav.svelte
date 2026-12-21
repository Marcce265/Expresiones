<script lang="ts">
	import { page } from '$app/state';
	import { openCart } from '#lib/cart/drawer.svelte.ts';
	import Icon from './Icon.svelte';
	import { categoryIcons, defaultCategories } from '#lib/catalog/categories.ts';
	import type { CatalogCategory } from '#lib/catalog/types.ts';
	import { navHref, type NavKey } from './nav';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
		/** Categorías públicas con productos, en el orden de la dueña. */
		categories?: readonly CatalogCategory[];
	}
	let { active, cartCount = 0, categories = defaultCategories }: Props = $props();

	interface Item {
		key: NavKey;
		label: string;
		outline: IconName;
		filled: IconName;
	}
	/** Elementos que resalta la guía de Jashy (la primera categoría representa al catálogo). */
	const guideKeys: Partial<Record<NavKey, string>> = {
		home: 'nav-home',
		cart: 'nav-cart',
		help: 'nav-help'
	};
	const sections = $derived<{ title: string | null; items: Item[] }[]>([
		{ title: null, items: [{ key: 'home', label: 'Inicio', outline: 'home_outlined', filled: 'home_rounded' }] },
		{
			title: 'PARA EMPRENDER',
			items: categories.map((category) => ({
				key: `category:${category.slug}` as NavKey,
				label: category.name,
				...categoryIcons(category.slug)
			}))
		},
		{
			title: 'MI PEDIDO',
			items: [{ key: 'cart', label: 'Carrito', outline: 'shopping_cart_outlined', filled: 'shopping_cart_rounded' }]
		},
		{
			title: 'SOPORTE',
			items: [{ key: 'help', label: 'Ayuda', outline: 'help_outline_rounded', filled: 'help_rounded' }]
		}
	]);

	/** El botón Carrito abre el panel lateral; con Ctrl/Cmd/medio clic (o ya en /carrito) navega como un enlace. */
	function onCartClick(event: MouseEvent): void {
		if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		if (page.url.pathname.startsWith('/carrito')) return;
		event.preventDefault();
		openCart();
	}
</script>

<aside
	class="surface-relief sticky top-0 hidden h-screen w-sidebar shrink-0 flex-col px-4 pt-[22px] pb-[18px] lg:flex"
>
	<a href="/" class="mx-auto block" aria-label="Expresiones Eternas, ir al inicio">
		<img
			src="/images/brand/logo-vertical.webp"
			width="866"
			height="631"
			alt="Expresiones Eternas"
			class="h-auto w-[176px] object-contain"
			fetchpriority="high"
		/>
	</a>
	<nav class="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto" aria-label="Navegación principal">
		{#each sections as section, index (index)}
			{#if section.title}
				<div class="mt-[2px] mb-1 flex items-center px-[2px] py-[6px]" role="presentation">
					<span class="h-px flex-1 bg-border"></span>
					<span class="px-2 text-[10px] leading-4 font-bold tracking-[1.1px] text-muted">{section.title}</span>
					<span class="h-px flex-1 bg-border"></span>
				</div>
			{:else if index > 0}
				<div class="h-[6px]"></div>
			{/if}
			{#each section.items as item, position (item.key)}
				{@const selected = active === item.key}
				<a
					href={navHref(item.key)}
					data-guide={guideKeys[item.key] ?? (index === 1 && position === 0 ? 'nav-catalog' : undefined)}
					data-cart-target={item.key === 'cart' ? '' : undefined}
					aria-haspopup={item.key === 'cart' ? 'dialog' : undefined}
					onclick={item.key === 'cart' ? onCartClick : undefined}
					aria-current={selected ? 'page' : undefined}
					class={[
						'mb-1 flex items-center gap-3 rounded-full px-[16px] py-3 text-label-lg transition-colors duration-[140ms] ease-out',
						selected ? 'bg-rose text-crema shadow-[0_2px_5px_#96244420]' : 'text-ink hover:bg-pink-soft/60'
					]}
				>
					<span class="relative flex h-5 w-5 items-center justify-center">
						<Icon name={selected ? item.filled : item.outline} size={20} />
						{#if item.key === 'cart' && cartCount > 0}
							<span
								class="absolute -top-2 -right-2 min-w-4 rounded-full bg-rose px-1 text-center text-[10px] leading-4 text-crema"
								data-testid="cart-badge" >{cartCount}</span
							>
						{/if}
					</span>
					<span class={selected ? 'font-semibold' : 'font-medium'}>{item.label}</span>
				</a>
			{/each}
		{/each}
	</nav>
	<div class="mt-2 w-full rounded-2xl bg-pink-soft p-[14px] shadow-[var(--bajo)]">
		<Icon name="lock_open_rounded" size={20} />
		<p class="mt-2 text-label-lg">Cotiza libremente</p>
		<p class="mt-[3px] text-body-sm text-muted">
			Elige materiales y prepara tu cotización sin iniciar sesión.
		</p>
	</div>
</aside>

<script lang="ts">
	import Icon from './Icon.svelte';
	import { hrefs, type NavKey } from './nav';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
	}
	let { active, cartCount = 0 }: Props = $props();

	const items: { key: NavKey; label: string; outline: IconName; filled: IconName }[] = [
		{ key: 'home', label: 'Inicio', outline: 'home_outlined', filled: 'home_rounded' },
		{ key: 'catalog', label: 'Catálogo', outline: 'grid_view_outlined', filled: 'grid_view_rounded' },
		{ key: 'cart', label: 'Carrito', outline: 'shopping_cart_outlined', filled: 'shopping_cart_rounded' },
		{ key: 'help', label: 'Ayuda', outline: 'help_outline_rounded', filled: 'help_rounded' }
	];
</script>

<nav
	class="fixed inset-x-0 bottom-0 z-30 hidden h-[69px] border-t border-border bg-surface md:flex lg:hidden"
	aria-label="Navegación principal"
>
	{#each items as item (item.key)}
		{@const selected = active === item.key}
		<a
			href={hrefs[item.key]}
			data-guide={`nav-${item.key}`}
			aria-current={selected ? 'page' : undefined}
			class={[
				'flex flex-1 flex-col items-center gap-1 pt-2 text-[11px] leading-4',
				selected ? 'font-bold text-rose-deep' : 'font-medium text-muted'
			]}
		>
			<span
				class={[
					'relative flex h-8 w-16 items-center justify-center rounded-full',
					selected ? 'bg-pink-soft' : ''
				]}
			>
				<Icon name={selected ? item.filled : item.outline} size={24} />
				{#if item.key === 'cart' && cartCount > 0}
					<span
						class="absolute top-0 right-3 min-w-4 rounded-full bg-rose px-1 text-center text-[10px] leading-4 text-white"
						data-testid="cart-badge" >{cartCount}</span
					>
				{/if}
			</span>
			{item.label}
		</a>
	{/each}
</nav>

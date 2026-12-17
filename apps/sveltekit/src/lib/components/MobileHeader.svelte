<script lang="ts">
	import Icon from './Icon.svelte';
	import { hrefs, type NavKey } from './nav';

	interface Props {
		active: NavKey | null;
		cartCount?: number;
	}
	let { active, cartCount = 0 }: Props = $props();

	const buttons = [
		{ key: 'catalog', label: 'Abrir catálogo', outline: 'grid_view_outlined', filled: 'grid_view_rounded' },
		{ key: 'cart', label: 'Abrir carrito', outline: 'shopping_cart_outlined', filled: 'shopping_cart_rounded' },
		{ key: 'help', label: 'Abrir ayuda', outline: 'help_outline_rounded', filled: 'help_rounded' }
	] as const;
</script>

<header
	class="sticky top-0 z-30 flex h-[61px] items-center border-b border-border bg-surface pr-[12px] pl-[12px] md:hidden"
>
	<a href="/" data-guide="nav-home" class="flex flex-1 items-center rounded-lg py-1" aria-label="Expresiones, ir al inicio">
		<img
			src="/images/brand/expresiones_mobile_v2.png"
			alt="Expresiones"
			height="44"
			width="136"
			class="h-11 w-auto object-contain object-left"
			fetchpriority="high"
		/>
	</a>
	<nav class="flex items-center gap-[2px]" aria-label="Accesos rápidos">
		{#each buttons as button (button.key)}
			{@const isActive = active === button.key}
			<a
				href={hrefs[button.key]}
				data-guide={`nav-${button.key}`}
				aria-label={button.label}
				title={button.label}
				aria-current={isActive ? 'page' : undefined}
				class={[
					'relative flex h-[42px] w-[42px] items-center justify-center rounded-xl',
					isActive ? 'bg-pink-soft text-rose-deep' : 'text-ink'
				]}
			>
				<Icon name={isActive ? button.filled : button.outline} size={24} />
				{#if button.key === 'cart' && cartCount > 0}
					<span
						class="absolute top-[3px] right-[3px] min-w-4 rounded-full bg-rose px-1 text-center text-[10px] leading-4 text-white"
						data-testid="cart-badge" >{cartCount}</span
					>
				{/if}
			</a>
		{/each}
	</nav>
</header>

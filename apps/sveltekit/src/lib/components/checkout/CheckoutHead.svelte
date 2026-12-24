<script lang="ts">
	import Volver from '#lib/components/Volver.svelte';

	interface Props {
		step: 1 | 2 | 3;
		title: string;
		fallback: string;
	}
	let { step, title, fallback }: Props = $props();
	const steps = [
		{ label: 'Carrito', href: '/carrito' },
		{ label: 'Entrega', href: '/coordinar' },
		{ label: 'Revisión', href: '/revisar' }
	];
</script>

<div class="arriba">
	<Volver {fallback} />
	<ol aria-label="Pasos del pedido" data-testid="checkout-steps">
		{#each steps as item, index (item.href)}
			<li aria-current={index + 1 === step ? 'step' : undefined} class={[index + 1 <= step && 'hecho']}>
				{#if index + 1 < step}<a href={item.href}>{item.label}</a>{:else}<span>{item.label}</span>{/if}
			</li>
		{/each}
	</ol>
</div>
<h1 class="titulo">{title}</h1>

<style>
	.arriba {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 24px;
		margin-bottom: 14px;
	}
	ol {
		display: flex;
		color: var(--suave);
	}
	li {
		display: flex;
		align-items: center;
	}
	li + li::before {
		content: '';
		width: clamp(14px, 4vw, 44px);
		height: 1px;
		margin: 0 10px;
		background: var(--borde);
	}
	li.hecho + li.hecho::before {
		background: var(--oro);
	}
	a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
	[aria-current] {
		color: var(--vino);
	}
	@media (hover: hover) {
		a:hover {
			color: var(--vino);
			text-decoration: underline;
			text-underline-offset: 4px;
		}
	}
	@media (max-width: 420px) {
		li + li::before {
			margin: 0 7px;
		}
	}
</style>

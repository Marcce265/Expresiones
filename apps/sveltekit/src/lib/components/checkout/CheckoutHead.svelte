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
				<i class="num" aria-hidden="true">{index + 1}</i>{#if index + 1 < step}<a href={item.href}>{item.label}</a>{:else}<span>{item.label}</span>{/if}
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
		padding: 5px 18px 5px 6px;
		border-radius: 999px;
		background: var(--marfil);
		font-weight: 700;
		color: var(--suave);
	}
	i {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		margin-right: 9px;
		border-radius: 50%;
		background: var(--fondo);
		font-size: 15px;
		font-style: normal;
		font-weight: 800;
	}
	.hecho i {
		background: var(--piel);
		color: var(--vino);
	}
	[aria-current] i {
		background: var(--vino);
		color: #fff;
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
		min-height: 34px;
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
	@media (max-width: 480px) {
		.arriba {
			flex-wrap: nowrap;
			gap: 8px;
		}
		li + li::before {
			margin: 0 7px;
		}
		li:not([aria-current]) :is(a, span) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		li:not([aria-current]) i {
			margin: 0;
		}
		ol {
			padding-right: 6px;
		}
		[aria-current] {
			padding-right: 8px;
		}
	}
</style>

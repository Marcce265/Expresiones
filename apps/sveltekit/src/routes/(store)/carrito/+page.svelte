<script lang="ts">
	import { onMount } from 'svelte';
	import CartLines from '#lib/components/cart/CartLines.svelte';
	import CartTotal from '#lib/components/cart/CartTotal.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import CheckoutHead from '#lib/components/checkout/CheckoutHead.svelte';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { resolveQuoteLines } from '#lib/domain/pricing.ts';
	import { metrics } from '#lib/metrics/client.ts';

	const catalog = $derived(catalogStore.catalog);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const resolved = $derived(resolveQuoteLines(cartStore.lines, productsById));
	const loading = $derived(catalog === null && catalogStore.status !== 'error' && cartStore.lines.length > 0);
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');
	onMount(() => metrics.recordCartView());
</script>

<svelte:head>
	<title>Carrito · Expresiones</title>
</svelte:head>

<div class="pagina">
	{#if loading}
		<CheckoutHead step={1} title="Tu carrito" fallback="/catalogo" />
		<div class="espera cargando" aria-hidden="true"></div>
	{:else if resolved.length === 0}
		<EmptyState
			level={1}
			title={text(StorefrontText.quoteEmptyTitle) || 'Tu carrito está vacío'}
			message={text(StorefrontText.quoteEmptyBody) || 'Explora el catálogo y agrega los materiales que quieras consultar.'}
		>
			{#snippet action()}<a href="/catalogo" class="boton">Ver productos</a>{/snippet}
		</EmptyState>
	{:else}
		<CheckoutHead step={1} title="Tu carrito" fallback="/catalogo" />
		<div class="cols">
			<div class="tarjeta lineas"><CartLines {resolved} {productsById} /></div>
			<aside data-testid="cart-next">
				<CartTotal {resolved} />
				<p class="nota">El envío por Shalom se suma en el siguiente paso. El recojo en Huancayo es gratis.</p>
				<a href="/coordinar" class="boton" data-testid="continue-quote">Continuar con mi pedido</a>
				<a href="/catalogo" class="enl">Agregar más productos</a>
			</aside>
		</div>
	{/if}
</div>

<style>
	.cargando {
		height: 220px;
		margin-top: 30px;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(300px, 1fr);
		align-items: start;
		gap: 14px;
		margin-top: 20px;
	}
	.lineas {
		padding: 8px 26px;
	}
	.lineas :global(li:last-child) {
		border-bottom: 0;
	}
	aside {
		position: sticky;
		top: 90px;
		display: grid;
		padding: 26px;
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	.nota {
		margin: 14px 0 18px;
		font-size: 15px;
		color: var(--suave);
	}
	.enl {
		justify-self: center;
		margin-top: 8px;
	}
	@media (max-width: 900px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
		.lineas {
			padding: 4px 16px;
		}
		aside {
			position: static;
			padding: 22px 18px;
		}
	}
</style>

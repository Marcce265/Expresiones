<script lang="ts">
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { cartLineKey } from '#lib/domain/cart.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import Trazo from './Trazo.svelte';

	interface Props {
		product: CatalogProduct;
		variantId: string | null;
		title: string;
		/** En la portada el botón dice «Agregar» mientras no hay ninguno. */
		texto?: boolean;
	}
	let { product, variantId, title, texto = false }: Props = $props();

	const key = $derived(cartLineKey({ productId: product.id, variantId, quantity: 1, customization: '' }));
	const line = $derived(cartStore.lines.find((item) => cartLineKey(item) === key) ?? null);
	const quantity = $derived(line?.quantity ?? 0);
	let more = $state<HTMLButtonElement | null>(null);

	function add(): void {
		if (!cartStore.add(product, { variantId })) notices.show('Revisa la disponibilidad o el límite del carrito.', { tone: 'info' });
	}
	function less(): void {
		if (!line) return;
		// Con el último se va el botón «−»: el foco pasa al «+», que se queda.
		if (line.quantity === 1) more?.focus({ preventScroll: true });
		cartStore.setQuantity(line, product, line.quantity - 1);
	}
</script>

<!-- El «+» suma uno y se abre en «− cantidad +»: siempre lo que hay en el carrito. -->
<div class={['sumar', quantity > 0 && 'abierto', texto && 'texto']} role="group" aria-label={`Cantidad de ${title}`} data-testid="stepper">
	{#if quantity > 0}
		<button type="button" class="menos" aria-label={`Quitar uno de ${title}`} onclick={less}><Trazo name="menos" size={20} /></button>
		<b class="num" data-testid="stepper-count">{quantity}</b>
	{/if}
	<button type="button" class="suma" bind:this={more} aria-label={texto && quantity === 0 ? undefined : `Añadir ${title} al carrito`} onclick={add}>
		{#if texto && quantity === 0}Agregar{:else}<Trazo name="mas" size={20} />{/if}
	</button>
</div>

<style>
	.sumar {
		--alto: 44px;
		display: flex;
		align-items: center;
		width: max-content;
		border-radius: 999px;
		background: var(--vino);
		color: #fff;
	}
	.abierto {
		padding: 0 2px;
		animation: abre 0.24s var(--sale);
	}
	@keyframes abre {
		from {
			clip-path: inset(0 0 0 calc(100% - var(--alto)) round 999px);
		}
		to {
			clip-path: inset(0 round 999px);
		}
	}
	button {
		position: relative;
		display: grid;
		place-items: center;
		min-width: var(--alto);
		height: var(--alto);
		border-radius: 999px;
		transition:
			background-color 0.2s,
			transform 0.16s var(--sale);
	}
	/* El dedo tiene más espacio que el dibujo. */
	button::after {
		content: '';
		position: absolute;
		inset: -5px;
	}
	.abierto button {
		min-width: 28px;
	}
	.abierto .menos::after {
		inset: -5px 0 -5px -10px;
	}
	.abierto .suma::after {
		inset: -5px -8px -5px 0;
	}
	button:active {
		transform: scale(0.94);
	}
	button:focus-visible {
		outline: 2px solid #fff;
		outline-offset: -4px;
	}
	b {
		min-width: 17px;
		font-size: 15px;
		font-weight: 800;
		text-align: center;
	}
	.texto {
		--alto: 48px;
	}
	.texto.abierto button {
		min-width: var(--alto);
	}
	.texto b {
		min-width: 26px;
		font-size: 17px;
	}
	.texto:not(.abierto) .suma {
		min-width: 128px;
		padding: 0 22px;
		font-weight: 800;
	}
	@media (hover: hover) {
		button:hover {
			background: var(--vino2);
		}
	}
	@media (max-width: 760px) {
		.texto:not(.abierto) .suma {
			min-width: 112px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.abierto {
			animation: none;
		}
	}
</style>

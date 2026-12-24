<script lang="ts">
	import Contar from '#lib/components/Contar.svelte';
	import { bulkSaved } from '#lib/cart/bulk.ts';
	import { formatSoles } from '#lib/catalog/visual.ts';
	import { quoteAmounts, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';

	/** Total del carrito y, si llevó más, cuánto está ahorrando. */
	let { resolved }: { resolved: readonly ResolvedQuoteLine[] } = $props();
	const total = $derived(quoteAmounts(resolved).subtotalCents);
	const saved = $derived(bulkSaved(resolved));
</script>

<div class="tot"><span>Total</span><strong><Contar cents={total} data-testid="cart-subtotal" /></strong></div>
{#if saved > 0}
	<p class="ahorro num" data-testid="cart-saved">Ahorras <b>{formatSoles(saved)}</b> por llevar más</p>
{/if}

<style>
	.tot {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	strong {
		font: 650 30px/1.2 var(--font-display);
	}
	.ahorro {
		margin-top: 8px;
		padding: 8px 14px;
		border-radius: 999px;
		background: var(--rebajafondo);
		color: var(--rebaja);
		text-align: center;
		animation: store-aparece 0.24s var(--sale);
	}
	b {
		font-weight: 800;
	}
</style>

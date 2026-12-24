<script lang="ts">
	import type { StockStatus } from '#lib/domain/pricing.ts';
	import { availabilityLabel } from '#lib/catalog/view.ts';

	interface Props {
		status: StockStatus;
		stock: number | null | undefined;
		unitLabel: string;
	}
	let { status, stock, unitLabel }: Props = $props();
</script>

<span class={['stock', status]} data-testid="availability">{availabilityLabel(status, stock, unitLabel)}</span>

<style>
	.stock {
		display: inline-flex;
		align-items: center;
		gap: 9px;
	}
	.stock::before {
		content: '';
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #4c7a4a;
	}
	.low_stock::before,
	.made_to_order::before,
	.check_availability::before {
		background: var(--oro);
	}
	.out_of_stock::before {
		background: var(--color-error);
	}
</style>

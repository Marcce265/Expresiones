<script lang="ts">
	import Icon from './Icon.svelte';
	import type { StockStatus } from '#lib/domain/pricing.ts';
	import { availabilityLabel } from '#lib/catalog/view.ts';

	interface Props {
		status: StockStatus;
		stock: number | null | undefined;
		unitLabel: string;
	}
	let { status, stock, unitLabel }: Props = $props();

	const label = $derived(availabilityLabel(status, stock, unitLabel));
</script>

<span
	class={[
		'inline-flex max-w-full items-center rounded-full border border-border px-3 py-[6px]',
		status === 'low_stock' ? 'bg-pink-soft' : 'bg-canvas'
	]}
	data-testid="availability"
>
	<Icon name={status === 'out_of_stock' ? 'block_rounded' : 'check_circle_outline_rounded'} size={15} />
	<span class="ml-[6px] truncate text-[12px] leading-[1.22] font-semibold tracking-[0.45px]">{label}</span>
</span>

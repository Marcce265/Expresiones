<script lang="ts">
	import { adminStockStatuses, type StockKey } from '../types.ts';

	interface Props {
		value: StockKey;
		onchange: (value: StockKey) => void;
		testid?: string;
	}
	let { value, onchange, testid }: Props = $props();
	let box: HTMLDivElement | undefined = $state();
	let wide = $state(false);
	$effect(() => {
		if (!box) return;
		const observer = new ResizeObserver(([entry]) => (wide = entry.contentRect.width + 16 >= 430));
		observer.observe(box);
		return () => observer.disconnect();
	});
</script>

<div bind:this={box} class={['rounded-[12px] border border-border bg-surface px-2', wide ? 'flex items-center gap-2 py-1' : 'py-[7px]']} data-testid={testid}>
	<p class={['text-[11px] font-semibold text-muted', wide ? '' : 'mb-[5px] pl-[3px]']}>Disponibilidad</p>
	<div class="flex h-[38px] min-w-0 flex-1 items-center">
		{#each adminStockStatuses as status (status.key)}
			{@const selected = status.key === value}
			<div class="min-w-0 flex-1 px-0.5">
				<button
					type="button"
					title={status.label}
					aria-pressed={selected}
					class={[
						'flex min-h-[34px] w-full items-center justify-center rounded-[8px] px-1 py-[5px] text-center text-[11px] leading-[1.05]',
						selected ? 'bg-ink font-bold text-white' : 'bg-canvas font-medium text-ink'
					]}
					onclick={() => onchange(status.key)}>{status.label}</button
				>
			</div>
		{/each}
	</div>
</div>

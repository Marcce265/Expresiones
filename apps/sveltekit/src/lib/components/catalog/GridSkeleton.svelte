<script lang="ts">
	let viewport = $state(0);
	const compact = $derived(viewport < 640);
	const spacing = $derived(compact ? 12 : 16);
	const inset = $derived(viewport > 1180 ? (viewport - 1180) / 2 + 20 : 20);
	const columns = $derived(
		viewport === 0 ? 2 : Math.max(1, Math.ceil((viewport - inset * 2) / ((compact ? 210 : 260) + spacing)))
	);
</script>

<div bind:clientWidth={viewport} aria-hidden="true" data-testid="catalog-skeleton">
	<ul
		class="mx-auto grid max-w-storefront px-5 pb-[14px]"
		style:grid-template-columns={`repeat(${columns}, minmax(0, 1fr))`}
		style:grid-auto-rows={compact ? '250px' : '304px'}
		style:gap={`${spacing}px`}
	>
		{#each Array(8) as _, index (index)}
			<li class="animate-pulse rounded-card border border-card-edge bg-surface"></li>
		{/each}
	</ul>
</div>

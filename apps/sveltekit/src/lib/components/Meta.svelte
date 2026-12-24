<script lang="ts">
	import type { BulkGoal } from '#lib/cart/bulk.ts';

	/** Cuánto falta para el siguiente precio, con una barra que se llena. */
	let { goal, testid = 'bulk-hint' }: { goal: BulkGoal; testid?: string } = $props();
</script>

<div class={['meta', goal.missing === 0 && 'lograda']}>
	<p class="num" data-testid={testid}>{goal.text}</p>
	<i aria-hidden="true"><b style:transform="scaleX({goal.progress})"></b></i>
</div>

<style>
	.meta {
		font-size: 15px;
		line-height: 1.4;
		color: var(--suave);
	}
	.lograda {
		font-weight: 500;
		color: var(--rebaja);
	}
	i,
	b {
		display: block;
		height: 4px;
	}
	i {
		margin-top: 6px;
		overflow: hidden;
		background: #2b111917;
	}
	b {
		background: var(--oro);
		transform-origin: 0 0;
		transition: transform 0.4s var(--sale);
	}
	@media (prefers-reduced-motion: reduce) {
		b {
			transition: none;
		}
	}
</style>

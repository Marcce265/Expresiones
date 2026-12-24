<script lang="ts">
	import { onDestroy } from 'svelte';
	import { formatSoles } from '#lib/catalog/visual.ts';
	import { calmado } from '#lib/ui/motion.ts';

	interface Props {
		/** Importe en céntimos. */
		cents: number;
		[key: `data-${string}`]: string;
		class?: string;
	}
	let { cents, class: className = '', ...rest }: Props = $props();

	let shown = $state<number | null>(null);
	let target: number | null = null;
	let frame = 0;

	// El número sube o baja contando; si cambia a mitad de camino, sigue desde donde va.
	$effect(() => {
		const to = cents;
		if (target === to) return;
		const from = shown ?? to;
		const first = target === null;
		target = to;
		cancelAnimationFrame(frame);
		if (first || from === to || calmado()) {
			shown = to;
			return;
		}
		const start = performance.now();
		const duration = Math.min(520, Math.max(260, Math.abs(to - from) / 12));
		const paint = (now: number): void => {
			const k = Math.min(1, (now - start) / duration);
			shown = k < 1 ? Math.round(from + (to - from) * (1 - (1 - k) ** 4)) : to;
			if (k < 1) frame = requestAnimationFrame(paint);
		};
		frame = requestAnimationFrame(paint);
	});
	onDestroy(() => {
		if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
	});
</script>

<span class={['num', className]} {...rest}>{formatSoles(shown ?? cents)}</span>

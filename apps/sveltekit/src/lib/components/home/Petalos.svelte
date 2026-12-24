<script lang="ts">
	import Petalo from '#lib/components/Petalo.svelte';

	// [x %, segundos, desfase, tamaño, tono, dónde se posa %, vaivén]
	const falling = [
		[43, 15, -1, 30, 1, 88, 4], [52, 18, -9, 24, 3, 80, -3], [60, 14, -5, 38, 1, 93, 3], [67, 20, -13, 22, 2, 78, 4],
		[73, 16, -3, 32, 3, 90, -4], [80, 19, -16, 26, 1, 84, 3], [86, 15, -7, 36, 2, 92, -3], [92, 17, -11, 24, 1, 80, -4],
		[96, 21, -2, 30, 3, 88, -3], [8, 22, -15, 24, 3, 94, 4], [22, 19, -6, 28, 1, 96, 3], [34, 24, -19, 20, 3, 92, 3],
		[57, 12, -8, 62, 1, 118, 6], [90, 13, -4.5, 74, 3, 120, -6]
	] as const;
	const resting = [[47, 89, 30, 1, 20], [55, 95, 24, 3, 110], [78, 94, 28, 2, 200], [95, 90, 34, 1, 300], [4, 95, 26, 1, 70]] as const;

	let box = $state<HTMLDivElement | null>(null);
	let height = $state(0);
	let away = $state(false);
	// Fuera de la vista no gastan batería.
	$effect(() => {
		if (!box) return;
		const observer = new IntersectionObserver((entries) => (away = !entries[0]!.isIntersecting));
		observer.observe(box);
		return () => observer.disconnect();
	});
</script>

<div bind:this={box} bind:clientHeight={height} class={['petalos', away && 'pausa']} style:--alto="{Math.max(0, height - 26)}px" aria-hidden="true" data-testid="petals">
	{#if height > 0}
		{#each falling as [x, t, d, s, tone, end, sway], index (index)}
			<i class="pe" class:cerca={s > 50} style="--x:{x}%;--t:{t}s;--d:{d}s;--s:{s}px;--fin:calc(var(--alto) * {end / 100});--v:{sway}vw;--g:{index * 47}deg"><b><Petalo {tone} /></b></i>
		{/each}
	{/if}
	{#each resting as [x, y, s, tone, g], index (index)}
		<i class="quieto" style="left:{x}%;top:calc({y}% - {s / 2}px);--s:{s}px;--g:{g}deg"><b><Petalo {tone} /></b></i>
	{/each}
</div>

<style>
	.petalos {
		position: absolute;
		inset: 0;
		z-index: 2;
		overflow: hidden;
		pointer-events: none;
		perspective: 900px;
	}
	b {
		display: block;
		width: 100%;
		height: 100%;
	}
	.pe {
		position: absolute;
		left: var(--x);
		top: 0;
		width: var(--s);
		height: var(--s);
		opacity: 0;
		animation: cae var(--t) var(--d) infinite both ease-in-out;
		will-change: transform, opacity;
	}
	.pe b {
		animation: gira var(--t) var(--d) infinite both ease-in-out;
	}
	.cerca {
		filter: blur(3px);
	}
	.quieto {
		position: absolute;
		width: var(--s);
		height: var(--s);
	}
	.quieto b {
		transform: rotateX(58deg) rotateZ(var(--g));
	}
	.quieto::before {
		content: '';
		position: absolute;
		inset: 44% -6% 12% 4%;
		background: radial-gradient(closest-side, #5b2a1d4d, #5b2a1d00);
	}
	.pausa .pe,
	.pausa .pe b {
		animation-play-state: paused;
	}
	@keyframes cae {
		0% { transform: translate3d(0, -90px, 0); opacity: 0; }
		5% { opacity: 1; }
		20% { transform: translate3d(var(--v), calc(var(--fin) * 0.24), 0); }
		40% { transform: translate3d(calc(var(--v) * -0.5), calc(var(--fin) * 0.5), 0); }
		60% { transform: translate3d(calc(var(--v) * 0.9), calc(var(--fin) * 0.76), 0); }
		78%, 93% { transform: translate3d(calc(var(--v) * 0.3), var(--fin), 0); opacity: 1; }
		100% { transform: translate3d(calc(var(--v) * 0.3), var(--fin), 0); opacity: 0; }
	}
	@keyframes gira {
		0% { transform: rotateX(20deg) rotateY(0) rotateZ(var(--g)); }
		20% { transform: rotateX(50deg) rotateY(35deg) rotateZ(calc(var(--g) + 40deg)); }
		40% { transform: rotateX(10deg) rotateY(-40deg) rotateZ(calc(var(--g) + 75deg)); }
		60% { transform: rotateX(55deg) rotateY(30deg) rotateZ(calc(var(--g) + 120deg)); }
		78%, 100% { transform: rotateX(58deg) rotateY(0) rotateZ(calc(var(--g) + 150deg)); }
	}
	@media (prefers-reduced-motion: reduce) {
		.pe {
			display: none;
		}
	}
</style>

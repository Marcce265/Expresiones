<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Petalo from '#lib/components/Petalo.svelte';
	import { calmado } from '#lib/ui/motion.ts';

	/** Pantalla final: la cotización ya quedó guardada y falta mandar el mensaje. */
	interface Props {
		name: string;
		code: string;
		message: string;
		whatsappUrl: string;
		onBack: () => void;
	}
	let { name, code, message, whatsappUrl, onBack }: Props = $props();
	const first = $derived(name.trim().split(/\s+/u)[0] ?? '');

	let title = $state<HTMLElement | null>(null);
	let rain = $state<HTMLElement | null>(null);
	let petals = $state<{ size: number; tone: number }[]>([]);
	const between = (a: number, b: number): number => a + Math.random() * (b - a);

	onMount(() => {
		window.scrollTo({ top: 0, behavior: 'instant' });
		title?.focus({ preventScroll: true });
		if (calmado()) return;
		// WhatsApp se abre en otra pestaña: los pétalos esperan a que el cliente vuelva a esta.
		const start = (): void => {
			if (document.hidden) return;
			document.removeEventListener('visibilitychange', start);
			void drop();
		};
		document.addEventListener('visibilitychange', start);
		start();
		return () => document.removeEventListener('visibilitychange', start);
	});

	/** Los pétalos salen del sello, se abren en abanico y caen; al terminar se quitan solos. */
	async function drop(): Promise<void> {
		const count = innerWidth <= 760 ? 20 : 34;
		petals = Array.from({ length: count }, (_, i) => ({ size: between(16, i % 6 ? 34 : 50), tone: (i % 3) + 1 }));
		await tick();
		if (!rain) return;
		const { clientWidth: width, clientHeight: height } = rain;
		const moves = [...rain.children].map((node, i) => {
			const angle = (i / count) * Math.PI * 2 + between(-0.2, 0.2);
			const reach = between(0.45, 1) * Math.min(width * 0.46, 430);
			const x = Math.cos(angle) * reach;
			const y = Math.sin(angle) * reach * 0.42;
			const turn = between(120, 420) * (i % 2 ? 1 : -1);
			return node.animate(
				[
					{ transform: 'translate(0,0) scale(.3)', opacity: 0, easing: 'cubic-bezier(.15,.7,.3,1)' },
					{ opacity: 1, offset: 0.05 },
					{ transform: `translate(${x}px,${y}px) rotate3d(1,.6,.4,${turn / 2}deg)`, opacity: 1, offset: 0.26, easing: 'cubic-bezier(.3,.25,.7,1)' },
					{ opacity: 1, offset: 0.85 },
					{ transform: `translate(${x + between(-70, 70)}px,${height * between(0.7, 1)}px) rotate3d(1,.6,.4,${turn}deg)`, opacity: 0 }
				],
				{ duration: between(3000, 4600), delay: 260 + i * 9, fill: 'both' }
			);
		});
		await Promise.allSettled(moves.map((move) => move.finished));
		petals = [];
	}
</script>

<section class="gracias" data-testid="thanks" data-clarity-mask="true">
	<div class="lluvia" bind:this={rain} aria-hidden="true">
		{#each petals as petal, index (index)}
			<i style:width="{petal.size}px" style:height="{petal.size}px" style:margin="-{petal.size / 2}px"><Petalo tone={petal.tone} /></i>
		{/each}
	</div>
	<div class="tarjeta hoja">
	<svg class="sello" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="1" /><path d="M15 24.5l6.4 6.4L33.5 18" pathLength="1" /></svg>
	<h1 bind:this={title} class="letrero" tabindex="-1">¡Gracias{#if first}, <em>{first}</em>{/if}!</h1>
	<p class="entra2 dice">Tu cotización <b class="num" data-testid="thanks-code">{code}</b> ya quedó guardada. Envía el mensaje de WhatsApp para que la confirmemos contigo.</p>
	<div class="entra2 pares">
		<a class="boton" href={whatsappUrl} target="_blank" rel="noopener" data-testid="open-whatsapp">Abrir WhatsApp</a>
		<a class="enl" href="/catalogo" data-testid="keep-browsing">Seguir viendo</a>
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="entra2 chat" tabindex="0" role="region" aria-label="Mensaje que se envía" data-testid="thanks-message">{message}</div>
	<button type="button" class="entra2 enl" data-testid="back-to-review" onclick={onBack}>Volver a mi pedido</button>
	</div>
</section>

<style>
	.gracias {
		position: relative;
		display: grid;
		justify-items: center;
		align-content: center;
		min-height: calc(100svh - 90px);
		padding: 40px var(--lado);
		overflow: hidden;
		text-align: center;
	}
	.gracias > :global(*) {
		position: relative;
		z-index: 3;
	}
	.hoja {
		display: grid;
		justify-items: center;
		width: min(100%, 640px);
		padding: 44px 34px 26px;
		animation: store-sube 0.36s var(--sale) both;
	}
	.gracias > .lluvia {
		position: absolute;
		z-index: 4;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.lluvia i {
		position: absolute;
		top: 104px;
		left: 50%;
		will-change: transform;
	}
	.sello {
		width: 92px;
		height: 92px;
		fill: none;
		stroke: #fff;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.sello circle {
		fill: #2f8a5b;
		stroke: none;
		transform-origin: center;
		animation: brota 0.34s var(--sale) both;
	}
	.sello path {
		stroke-dasharray: 1;
		animation: traza 0.28s 0.4s var(--sale) both;
	}
	@keyframes brota {
		from {
			opacity: 0;
			transform: scale(0.8);
		}
	}
	@keyframes traza {
		from {
			stroke-dashoffset: 1;
			opacity: 0;
		}
		1% {
			opacity: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	h1 {
		max-width: 100%;
		margin: 18px 0 0.3em;
		font-size: clamp(38px, 5vw, 60px);
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.dice {
		max-width: 44ch;
		font-size: 18px;
	}
	.dice b {
		font-weight: 800;
		white-space: nowrap;
	}
	.pares {
		justify-content: center;
		margin-top: 26px;
	}
	.entra2 {
		animation: store-sube 0.5s 0.34s var(--sale) both;
	}
	.entra2 + .entra2 {
		animation-delay: 0.42s;
	}
	.chat {
		width: min(100%, 420px);
		max-height: 210px;
		margin: 34px 0 10px;
		padding: 16px 18px;
		overflow: auto;
		border-radius: 20px 20px 20px 5px;
		background: #e7f3df;
		font-size: 15px;
		line-height: 1.5;
		text-align: left;
		white-space: pre-line;
	}
	@media (max-width: 760px) {
		.gracias {
			padding: 22px 12px;
		}
		.hoja {
			padding: 32px 18px 18px;
		}
		.lluvia i {
			top: 82px;
		}
		h1 {
			line-height: 1.12;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sello circle,
		.sello path,
		.hoja,
		.entra2 {
			animation: none;
		}
	}
</style>

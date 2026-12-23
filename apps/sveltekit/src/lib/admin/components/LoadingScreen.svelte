<script lang="ts">
	import ramo from '../assets/ramo.webp';
	import { onMount } from 'svelte';
	import { watchSeal } from '../../components/seal-timing.ts';
	import { chooseExit, INTRO_MIN_MS, EXIT_SHORT_MS } from '../loading.ts';

	// Letras del sello: arriba «EXPRESIONES» de −66° a 66°; abajo «ETERNAS» de 52° a −52°.
	function ring(text: string, from: number, to: number, side: 'arriba' | 'abajo', start: number) {
		const chars = [...text];
		return chars.map((char, k) => ({
			char,
			side,
			angle: from + (to - from) * (k / (chars.length - 1)),
			index: start + k
		}));
	}
	const letters = [...ring('EXPRESIONES', -66, 66, 'arriba', 0), ...ring('ETERNAS', 52, -52, 'abajo', 11)];

	let { ondone }: { ondone: () => void } = $props();
	let seal: HTMLDivElement;

	// El panel se monta solo en el navegador. Leer la sesión una vez por montaje.
	function shortExit() {
		try {
			return chooseExit(window.sessionStorage, new URLSearchParams(location.search).has('carga')) === 'short';
		} catch {
			return false;
		}
	}
	const short = shortExit();
	onMount(() => watchSeal(seal, ondone));
</script>

<div
	bind:this={seal}
	class="carga"
	class:fin={!short}
	class:fin-corto={short}
	style:--intro="{INTRO_MIN_MS}ms"
	style:--short="{EXIT_SHORT_MS}ms"
	data-testid="admin-loading"
	role="status"
>
	<span class="oculto-lector">Comprobando tu acceso…</span>
	<div class="sello" aria-hidden="true">
		<img class="ramo" src={ramo} alt="" width="300" height="327" fetchpriority="high" />
		<div class="anillo">
			<i class="punto izq"></i><i class="punto der"></i>
			{#each letters as l (l.index)}
				<i class="l {l.side}" style:--a="{l.angle}deg"><span style:--i={l.index}>{l.char}</span></i>
			{/each}
		</div>
	</div>
</div>

<style>
	.carga {
		--sello: min(80vw, 330px);
		position: fixed;
		inset: 0;
		z-index: 100;
		background: #fefaf4;
		display: grid;
		place-items: center;
	}
	.carga.fin {
		animation: fondo 260ms ease calc(var(--intro) + 760ms) forwards;
	}
	.carga.fin-corto {
		animation: fondo var(--short) ease 0ms forwards;
	}
	.sello {
		position: relative;
		width: var(--sello);
		aspect-ratio: 1;
	}
	.ramo {
		position: absolute;
		z-index: 1;
		left: 50%;
		top: 50%;
		width: 55%;
		height: auto;
		translate: -50% -50%;
		will-change: transform, opacity;
	}
	.fin .ramo {
		animation: acercarse 640ms cubic-bezier(0.55, 0, 0.25, 1) calc(var(--intro) + 400ms) forwards;
	}
	.l {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 0;
		height: 0;
	}
	.l span {
		position: absolute;
		left: 0;
		top: 0;
		translate: -50% -50%;
		font: 900 calc(var(--sello) * 0.122) / 1 'Nunito Variable', Nunito, system-ui, sans-serif;
		color: #bc7778;
		display: block;
		opacity: 1;
	}
	.arriba {
		transform: rotate(var(--a)) translateY(calc(var(--sello) * -0.405));
	}
	.abajo {
		transform: rotate(var(--a)) translateY(calc(var(--sello) * 0.405));
	}
	.arriba span {
		--fuera: -1;
	}
	.abajo span {
		--fuera: 1;
	}
	.anillo {
		position: absolute;
		inset: 0;
		animation: girar 2000ms linear infinite;
		will-change: transform;
	}
	.fin .l span {
		animation: irse 340ms cubic-bezier(0.4, 0, 1, 1) calc(var(--intro) + var(--i) * 22ms) forwards;
	}
	.fin .punto {
		animation: irse-punto 260ms ease var(--intro) forwards;
	}
	.punto {
		position: absolute;
		top: 50%;
		width: 4.2%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: #bc7778;
		translate: 0 -50%;
	}
	.punto.izq {
		left: 3.5%;
	}
	.punto.der {
		right: 3.5%;
	}
	@keyframes girar {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes irse {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translateY(calc(var(--fuera) * 26px)) scale(0.6);
		}
	}
	@keyframes irse-punto {
		to {
			opacity: 0;
			transform: scale(0.2);
		}
	}
	@keyframes acercarse {
		0% {
			transform: scale(1);
			opacity: 1;
		}
		100% {
			transform: scale(3.2);
			opacity: 0;
		}
	}
	@keyframes fondo {
		to {
			opacity: 0;
			visibility: hidden;
		}
	}
	.oculto-lector {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	@media (prefers-reduced-motion: reduce) {
		/* La dueña quiere ver el sello completo también con «reducir movimiento»: el anillo gira (es el
		   indicador de carga) y la salida es más suave (sin acercamiento grande ni desplazamientos). */
		.anillo {
			animation-duration: 3600ms;
		}
		.carga.fin .l span {
			animation-name: irse-suave;
		}
		.carga.fin .ramo {
			animation-name: acercarse-suave;
		}
	}
	@keyframes irse-suave {
		to {
			opacity: 0;
		}
	}
	@keyframes acercarse-suave {
		to {
			transform: scale(1.12);
			opacity: 0;
		}
	}
</style>

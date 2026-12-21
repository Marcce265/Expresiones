<script lang="ts">
	import ramo from '../assets/ramo.webp';
	import { chooseExit, exitDuration } from '../loading.ts';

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

	let status = $state('Comprobando tu acceso…');

	/** Transición de salida propia: aplica la clase de salida y dura lo que la animación. */
	function exit(node: HTMLElement) {
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const kind = chooseExit(window.sessionStorage, reduced);
		node.classList.add(kind === 'full' ? 'fin' : 'fin-corto');
		status = 'Panel listo';
		return { duration: exitDuration(kind) };
	}
</script>

<div
	class="carga"
	data-testid="admin-loading"
	role="status"
	out:exit|global
>
	<span class="oculto-lector">{status}</span>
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
	:global(.carga.fin),
	:global(.carga.fin-corto) {
		pointer-events: none;
	}
	.carga:global(.fin) {
		animation: fondo 260ms ease 760ms forwards;
	}
	.carga:global(.fin-corto) {
		animation: fondo 200ms ease 0ms forwards;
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
	:global(.fin) .ramo {
		animation: acercarse 640ms cubic-bezier(0.55, 0, 0.25, 1) 400ms forwards;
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
	:global(.fin) .l span {
		animation: irse 340ms cubic-bezier(0.4, 0, 1, 1) calc(var(--i) * 22ms) forwards;
	}
	:global(.fin) .punto {
		animation: irse-punto 260ms ease forwards;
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
		.carga:global(.fin) .l span {
			animation-name: irse-suave;
		}
		.carga:global(.fin) .ramo {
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

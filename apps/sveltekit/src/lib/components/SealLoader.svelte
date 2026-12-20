<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Precarga de la tienda con el sello de Expresiones Eternas (misma animación que el admin:
	 * D:\ExpresionesBo\Prototipos\carga). Va en el HTML prerenderizado, así que se ve desde el primer
	 * instante. El anillo de letras gira al menos una vuelta completa; cuando además el catálogo está
	 * listo, las letras se van, el ramo se acerca desvaneciéndose y aparece la tienda.
	 * Copia propia (la tienda no importa código del panel).
	 */
	interface Props {
		/** El catálogo ya llegó (o falló): se puede salir en cuanto termine la vuelta mínima. */
		ready: boolean;
	}
	let { ready }: Props = $props();

	const MIN_MS = 2600; // una vuelta del anillo
	const MAX_MS = 8000; // nunca bloquea más que esto
	const EXIT_MS = 1020; // letras 340 ms en cascada + ramo 640 ms (desde 400 ms) + fondo
	const EXIT_REDUCED_MS = 200;

	function ring(text: string, from: number, to: number, side: 'arriba' | 'abajo', start: number) {
		const chars = [...text];
		return chars.map((char, k) => ({ char, side, angle: from + (to - from) * (k / (chars.length - 1)), index: start + k }));
	}
	const letters = [...ring('EXPRESIONES', -66, 66, 'arriba', 0), ...ring('ETERNAS', 52, -52, 'abajo', 11)];

	let minDone = $state(false);
	let forced = $state(false);
	let leaving = $state<'' | 'fin' | 'fin-corto'>('');
	let gone = $state(false);
	let status = $state('Cargando la tienda de Expresiones Eternas…');

	const SEEN_KEY = 'exp-tienda-carga-vista';

	onMount(() => {
		const force = new URLSearchParams(location.search).has('carga');
		let seen = false;
		try {
			seen = sessionStorage.getItem(SEEN_KEY) !== null;
			sessionStorage.setItem(SEEN_KEY, '1');
		} catch {
			// Sin almacenamiento se muestra como primera visita.
		}
		// Ya se vio en esta sesión (recarga o navegación): no se muestra.
		if (seen && !force) {
			gone = true;
			return;
		}
		document.documentElement.classList.remove('sin-carga');
		// Pruebas automáticas: sin espera (salvo ?carga=1 para revisarla).
		const automated = navigator.webdriver && !new URLSearchParams(location.search).has('carga');
		const min = setTimeout(() => (minDone = true), automated ? 0 : MIN_MS);
		const max = setTimeout(() => (forced = true), MAX_MS);
		return () => {
			clearTimeout(min);
			clearTimeout(max);
		};
	});

	$effect(() => {
		if (leaving || !((minDone && ready) || forced)) return;
		// Solo las pruebas automáticas usan el fundido corto; con «reducir movimiento» se ve el sello entero.
		const short = navigator.webdriver && !new URLSearchParams(location.search).has('carga');
		leaving = short ? 'fin-corto' : 'fin';
		status = 'Tienda lista';
		// Sin limpieza: cambiar `leaving` vuelve a ejecutar este efecto y no debe cancelar la retirada.
		setTimeout(() => (gone = true), short ? EXIT_REDUCED_MS : EXIT_MS);
	});
</script>

{#if !gone}
	<div class={['carga', leaving]} role="status" data-testid="store-loading">
		<span class="oculto-lector">{status}</span>
		<div class="sello" aria-hidden="true">
			<img class="ramo" src="/images/brand/ramo.webp" alt="" width="300" height="327" fetchpriority="high" />
			<div class="anillo">
				<i class="punto izq"></i><i class="punto der"></i>
				{#each letters as l (l.index)}
					<i class="l {l.side}" style:--a="{l.angle}deg"><span style:--i={l.index}>{l.char}</span></i>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	/* Recarga en la misma sesión: oculta desde el primer pintado (clase puesta en app.html). */
	:global(html.sin-carga) .carga {
		display: none;
	}
	.carga {
		--sello: min(80vw, 330px);
		position: fixed;
		inset: 0;
		z-index: 200;
		background: #fefaf4;
		display: grid;
		place-items: center;
		/* Sin JavaScript nunca se queda tapando la tienda. */
		animation: fondo 300ms ease 9s forwards;
	}
	.carga.fin {
		pointer-events: none;
		animation: fondo 260ms ease 760ms forwards;
	}
	.carga.fin-corto {
		pointer-events: none;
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
	.fin .ramo {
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
		font: 900 calc(var(--sello) * 0.122) / 1 'Nunito Variable', 'EE Nunito Base', Nunito, system-ui, sans-serif;
		color: #bc7778;
		display: block;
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
		animation: girar 2600ms linear infinite;
		will-change: transform;
	}
	.fin .l span {
		animation: irse 340ms cubic-bezier(0.4, 0, 1, 1) calc(var(--i) * 22ms) forwards;
	}
	.fin .punto {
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
		.fin .l span {
			animation-name: irse-suave;
		}
		.fin .ramo {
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

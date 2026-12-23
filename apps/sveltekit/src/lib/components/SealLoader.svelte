<script lang="ts">
	import { onMount } from 'svelte';

	import { STORE_INTRO_MS, watchSeal } from './seal-timing.ts';

	function ring(text: string, from: number, to: number, side: 'arriba' | 'abajo', start: number) {
		const chars = [...text];
		return chars.map((char, k) => ({ char, side, angle: from + (to - from) * (k / (chars.length - 1)), index: start + k }));
	}
	const letters = [...ring('EXPRESIONES', -66, 66, 'arriba', 0), ...ring('ETERNAS', 52, -52, 'abajo', 11)];

	let gone = $state(false);
	let seal = $state<HTMLDivElement>();

	onMount(() => {
		const force = new URLSearchParams(location.search).has('carga');
		try {
			const key = 'exp-tienda-carga-vista';
			if (!force && sessionStorage.getItem(key) !== null) {
				gone = true;
				return;
			}
			sessionStorage.setItem(key, '1');
		} catch {
			// Sin almacenamiento se muestra el sello completo.
		}
		document.documentElement.classList.remove('sin-carga');
		if (seal) return watchSeal(seal, () => (gone = true));
	});
</script>

{#if !gone}
	<div bind:this={seal} class="carga" style:--intro="{STORE_INTRO_MS}ms" role="status" data-testid="store-loading">
		<span class="oculto-lector">Cargando la tienda de Expresiones Eternas…</span>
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
		animation: fondo 220ms ease calc(var(--intro) + 600ms) forwards;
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
	.carga .ramo {
		animation: acercarse 520ms cubic-bezier(0.55, 0, 0.25, 1) calc(var(--intro) + 250ms) forwards;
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
		animation: girar 1500ms linear infinite;
		will-change: transform;
	}
	.carga .l span {
		animation: irse 260ms cubic-bezier(0.4, 0, 1, 1) calc(var(--intro) + var(--i) * 14ms) forwards;
	}
	.carga .punto {
		animation: irse-punto 220ms ease var(--intro) forwards;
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
			animation-duration: 1500ms;
		}
		.carga .l span {
			animation-name: irse-suave;
		}
		.carga .ramo {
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

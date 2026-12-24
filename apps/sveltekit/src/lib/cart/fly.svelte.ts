/**
 * La foto del producto «vuela» a la bolsa de la cabecera y el número cambia cuando llega.
 * Solo transform/opacity, nunca bloquea clics y la copia se elimina sola. No toca las tarjetas:
 * recuerda el último elemento tocado y busca la foto desde ahí.
 */
import { cartStore } from '#lib/cart/store.svelte.ts';
import { calmado, SALE } from '#lib/ui/motion.ts';

const SIZE = 160;
const FLIGHT_MS = 640;
/** Un toque más viejo que esto ya no explica el añadido (p. ej. Enter con teclado). */
const POINTER_FRESH_MS = 2000;

let lastTarget: Element | null = null;
let lastTime = 0;

/** Unidades que todavía van por el aire: la cabecera las suma al llegar. */
class Flight {
	pending = $state(0);
}
export const flight = new Flight();

const visible = (el: Element): boolean => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;

function cartIcon(): Element | null {
	for (const el of document.querySelectorAll('[data-cart-target]')) if (visible(el)) return el.querySelector('svg') ?? el;
	return null;
}

/** Foto de origen: la de la tarjeta tocada; si no, la principal de la ficha. */
export function findSource(origin: Element | null): HTMLImageElement | null {
	const near = origin?.closest('[data-testid="product-card"]')?.querySelector('[data-fly-source]');
	for (const holder of [near, ...document.querySelectorAll('main [data-fly-source="ficha"]')]) {
		// La última foto es la vigente (las anteriores se están despidiendo).
		const image = holder ? [...holder.querySelectorAll('img')].at(-1) : null;
		if (image && visible(image)) return image;
	}
	return null;
}

function land(): void {
	cartIcon()?.animate([{ transform: 'none' }, { transform: 'translateY(3px) scale(1.16)', offset: 0.3 }, { transform: 'none' }], {
		duration: 340,
		easing: SALE
	});
}

/** Lanza la copia; devuelve `false` si no hay de dónde o a dónde volar (o el sistema pide calma). */
function fly(origin: Element | null, arrived: () => void): boolean {
	const source = findSource(origin);
	const target = cartIcon();
	if (!source || !target || calmado()) return false;
	const from = source.getBoundingClientRect();
	const to = target.getBoundingClientRect();
	const outer = document.createElement('div');
	const inner = document.createElement('div');
	const photo = document.createElement('img');
	photo.src = source.currentSrc || source.src;
	photo.alt = '';
	outer.setAttribute('data-testid', 'cart-flyer');
	outer.setAttribute('aria-hidden', 'true');
	Object.assign(outer.style, { position: 'fixed', left: '0', top: '0', width: `${SIZE}px`, height: `${SIZE}px`, zIndex: '60', pointerEvents: 'none' });
	Object.assign(photo.style, { width: '100%', height: '100%', objectFit: 'cover', boxShadow: '0 14px 34px #3a0a1c40' });
	inner.append(photo);
	outer.append(inner);
	document.body.append(outer);

	const scale = Math.max(0.6, Math.min(1.7, (from.width * 0.62) / SIZE));
	const half = SIZE / 2;
	const startY = Math.min(Math.max(from.top + from.height / 2, 60), innerHeight - 60);
	const options = { duration: FLIGHT_MS, fill: 'forwards' } as const;
	// Un eje por capa, cada uno con su curva: la suma dibuja el arco.
	outer.animate(
		[{ transform: `translateX(${from.left + from.width / 2 - half}px)` }, { transform: `translateX(${to.left + to.width / 2 - half}px)` }],
		{ ...options, easing: 'cubic-bezier(0.3, 0.5, 0.5, 1)' }
	);
	inner.animate([{ transform: `translateY(${startY - half}px)` }, { transform: `translateY(${to.top + to.height / 2 - half}px)` }], {
		...options,
		easing: 'cubic-bezier(0.6, -0.12, 0.75, 0.6)'
	});
	photo.animate(
		[
			{ transform: `scale(${scale * 0.94})`, opacity: 0, borderRadius: '0%' },
			{ transform: `scale(${scale})`, opacity: 1, borderRadius: '8%', offset: 0.12 },
			{ transform: 'scale(0.42)', opacity: 1, borderRadius: '50%', offset: 0.72 },
			{ transform: 'scale(0.12)', opacity: 0.2, borderRadius: '50%' }
		],
		options
	);
	setTimeout(() => {
		outer.remove();
		arrived();
	}, FLIGHT_MS - 30);
	return true;
}

let started = false;

/** Engancha el vuelo al evento de añadir del carrito. Idempotente. */
export function startFly(): void {
	if (started || typeof window === 'undefined') return;
	started = true;
	window.addEventListener(
		'pointerdown',
		(event) => {
			lastTarget = event.target instanceof Element ? event.target : null;
			lastTime = performance.now();
		},
		true
	);
	cartStore.onAdd(({ added }) => {
		const origin = performance.now() - lastTime < POINTER_FRESH_MS ? lastTarget : document.activeElement;
		const flying = fly(origin, () => {
			flight.pending = Math.max(0, flight.pending - added);
			land();
		});
		if (flying) flight.pending += added;
	});
}

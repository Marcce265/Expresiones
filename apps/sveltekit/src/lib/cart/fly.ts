/**
 * El producto «vuela» al botón Carrito: una copia redondeada de la foto viaja en arco y el
 * contador rebota al llegar. Solo transform/opacity, nunca bloquea clics, la copia se elimina sola.
 * No toca las tarjetas: recuerda el último elemento tocado y busca la foto desde ahí.
 */
import { cartStore } from '#lib/cart/store.svelte.ts';

const SIZE = 60;
const NORMAL_MS = 600;
const REDUCED_MS = 350;
/** Un toque más viejo que esto ya no explica el añadido (p. ej. Enter con teclado). */
const POINTER_FRESH_MS = 2000;

let lastTarget: Element | null = null;
let lastTime = 0;

function reduced(): boolean {
	return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function visible(el: Element): boolean {
	const rect = el.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0 && el.getClientRects().length > 0;
}

/** Botón Carrito visible (barra inferior o lateral, según el ancho). */
export function visibleCartTarget(): HTMLElement | null {
	for (const el of document.querySelectorAll<HTMLElement>('[data-cart-target]')) if (visible(el)) return el;
	return null;
}

/** Foto de origen: `[data-fly-source]` (del toque hacia arriba o dentro de su tarjeta); si no, la `img` más cercana; si no, la mayor de la pantalla. */
export function findSource(origin: Element | null): { rect: DOMRect; src: string | null } | null {
	const fromImg = (img: HTMLImageElement) => ({ rect: img.getBoundingClientRect(), src: img.currentSrc || img.src || null });
	const imgOf = (photo: Element | null | undefined): HTMLImageElement | null =>
		photo ? ((photo.matches('img') ? photo : photo.querySelector('img')) as HTMLImageElement | null) : null;
	const sources = (): Element[] => [...document.querySelectorAll('[data-fly-source]')];

	if (origin) {
		const container = origin.closest('article, [data-testid="product-card"]');
		const photo = origin.closest('[data-fly-source]') ?? container?.querySelector('[data-fly-source]') ?? null;
		const img = imgOf(photo) ?? container?.querySelector('img') ?? null;
		if (img && visible(img)) return fromImg(img);
		if (photo && visible(photo)) return { rect: photo.getBoundingClientRect(), src: null };
		// Ficha de producto: la foto principal, marcada o la mayor de la pantalla.
		for (const marked of sources()) {
			const inner = imgOf(marked);
			if (inner && visible(inner)) return fromImg(inner);
		}
	}
	let best: HTMLImageElement | null = null;
	let bestArea = 0;
	for (const img of document.querySelectorAll<HTMLImageElement>('main img')) {
		const r = img.getBoundingClientRect();
		const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
		if (!inView || r.width < 80 || r.height < 80) continue;
		if (r.width * r.height > bestArea) {
			best = img;
			bestArea = r.width * r.height;
		}
	}
	return best ? fromImg(best) : null;
}

function bounce(target: HTMLElement | null): void {
	if (!target) return;
	const badge = target.querySelector<HTMLElement>('[data-testid="cart-badge"]') ?? target;
	badge.animate(
		[
			{ transform: 'scale(1)' },
			{ transform: 'scale(1.45)', offset: 0.35 },
			{ transform: 'scale(0.92)', offset: 0.7 },
			{ transform: 'scale(1)' }
		],
		{ duration: 380, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
	);
}

export function fly(origin: Element | null): void {
	if (typeof document === 'undefined') return;
	const target = visibleCartTarget();
	const source = findSource(origin);
	const short = reduced();
	const duration = short ? REDUCED_MS : NORMAL_MS;

	const toRect = target?.getBoundingClientRect();
	const endX = toRect ? toRect.left + toRect.width / 2 : innerWidth / 2;
	const endY = toRect ? toRect.top + toRect.height / 2 : innerHeight - 24;

	let startX: number;
	let startY: number;
	if (source) {
		startX = source.rect.left + source.rect.width / 2;
		startY = source.rect.top + source.rect.height / 2;
	} else if (origin) {
		const r = origin.getBoundingClientRect();
		startX = r.left + r.width / 2;
		startY = r.top + r.height / 2;
	} else {
		return;
	}

	const el = document.createElement('div');
	el.setAttribute('data-testid', 'cart-flyer');
	el.setAttribute('aria-hidden', 'true');
	const size = source ? SIZE : 18;
	Object.assign(el.style, {
		position: 'fixed',
		left: '0',
		top: '0',
		width: `${size}px`,
		height: `${size}px`,
		borderRadius: source ? '16px' : '999px',
		pointerEvents: 'none',
		zIndex: '90',
		overflow: 'hidden',
		willChange: 'transform, opacity',
		background: source?.src ? `#fbf3e9 center / cover no-repeat url("${source.src.replace(/"/g, '%22')}")` : 'var(--color-rose, #be4467)',
		boxShadow: '0 6px 16px #622b2d40',
		transform: `translate(${startX - size / 2}px, ${startY - size / 2}px)`
	} satisfies Partial<CSSStyleDeclaration>);
	document.body.appendChild(el);

	// Camino: línea recta (poco movimiento) o arco con la curva de Bézier cuadrática.
	const steps = short ? 2 : 16;
	const peak = Math.min(startY, endY) - Math.max(60, Math.abs(endX - startX) * 0.25);
	const frames: Keyframe[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const u = 1 - t;
		const x = short ? startX + (endX - startX) * t : u * u * startX + 2 * u * t * ((startX + endX) / 2) + t * t * endX;
		const y = short ? startY + (endY - startY) * t : u * u * startY + 2 * u * t * peak + t * t * endY;
		const scale = short ? 1 : 1 - 0.7 * t;
		const opacity = t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15;
		frames.push({
			offset: t,
			opacity,
			transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`
		});
	}

	let done = false;
	const finish = (): void => {
		if (done) return;
		done = true;
		el.remove();
		bounce(target);
	};
	const animation = el.animate(frames, { duration, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' });
	animation.onfinish = finish;
	animation.oncancel = finish;
	setTimeout(finish, duration + 250);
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
	cartStore.onAdd(() => {
		const fresh = performance.now() - lastTime < POINTER_FRESH_MS;
		const active = document.activeElement instanceof Element && document.activeElement !== document.body ? document.activeElement : null;
		fly(fresh ? lastTarget : active);
	});
}

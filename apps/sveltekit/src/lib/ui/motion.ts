/** Curvas y movimientos compartidos de la tienda. */
export const SALE = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const PANEL = 'cubic-bezier(0.32, 0.72, 0, 1)';

/** El sistema pide menos movimiento: sin desplazamientos, solo fundidos cortos. */
export function calmado(): boolean {
	return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Para `animate:` de Svelte: cada producto va a su nuevo lugar; el que venía de lejos aparece ahí mismo. */
export function acomoda(node: Element, { from, to }: { from: DOMRect; to: DOMRect }) {
	const dx = from.left - to.left;
	const dy = from.top - to.top;
	const far = from.bottom < -80 || from.top > innerHeight + 80;
	const hidden = far && (to.bottom < -80 || to.top > innerHeight + 80);
	if (hidden || calmado() || (dx === 0 && dy === 0)) return { duration: 0 };
	return {
		duration: far ? 240 : 340,
		easing: panelEase,
		css: far
			? (t: number, u: number) => `opacity:${t};transform:translateY(${u * 24}px)`
			: (_: number, u: number) => `transform:translate(${u * dx}px,${u * dy}px)`
	};
}
/** Salida fuerte (≈ `PANEL`) como función, para los movimientos que genera Svelte. */
export function panelEase(t: number): number {
	return 1 - (1 - t) ** 4;
}
/** Para `in:`: aparece desde casi su tamaño. */
export function asoma(node: Element) {
	return calmado()
		? { duration: 120, css: (t: number) => `opacity:${t}` }
		: { duration: 240, easing: panelEase, css: (t: number) => `opacity:${t};transform:scale(${0.96 + 0.04 * t})` };
}

/* ---- la foto de la tarjeta crece hasta ser la foto grande, y al volver regresa a su lugar ---- */
let saved: { slug: string; rect: DOMRect; at: number } | null = null;

export function rememberPhoto(slug: string, element: Element | null | undefined): void {
	const rect = element?.getBoundingClientRect();
	saved = rect && rect.width > 0 ? { slug, rect, at: performance.now() } : null;
}

/** Anima `element` desde la última foto recordada del mismo producto. */
export function growPhoto(slug: string, element: HTMLElement | null | undefined): void {
	const from = saved;
	saved = null;
	if (!from || !element || from.slug !== slug || performance.now() - from.at > 1500 || calmado()) return;
	const to = element.getBoundingClientRect();
	const { rect } = from;
	if (to.width === 0 || to.bottom < 0 || to.top > innerHeight) return;
	const k = Math.max(rect.width / to.width, rect.height / to.height);
	const cx = ((1 - rect.width / (to.width * k)) / 2) * 100;
	const cy = ((1 - rect.height / (to.height * k)) / 2) * 100;
	const x = rect.left - to.left - (to.width * k - rect.width) / 2;
	const y = rect.top - to.top - (to.height * k - rect.height) / 2;
	element.style.zIndex = '9';
	const done = (): void => {
		element.style.zIndex = '';
	};
	element
		.animate(
			[
				{ transformOrigin: '0 0', transform: `translate(${x}px,${y}px) scale(${k})`, clipPath: `inset(${cy}% ${cx}%)` },
				{ transformOrigin: '0 0', transform: 'none', clipPath: 'inset(0)' }
			],
			{ duration: 420, easing: PANEL }
		)
		.finished.then(done, done);
}

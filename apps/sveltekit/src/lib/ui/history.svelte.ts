import { afterNavigate, goto } from '$app/navigation';

/** Cuántas navegaciones internas hay detrás de la pantalla actual. */
let depth = 0;

/** Última pantalla de lista (inicio, catálogo, carrito…): el detalle conserva su pestaña activa. */
export const navOrigin = $state<{ pathname: string | null; category: string | null }>({
	pathname: null,
	category: null,
});

/** Llamar una vez desde el diseño raíz. */
export function trackNavigationDepth(): void {
	afterNavigate((navigation) => {
		const to = navigation.to;
		if (to && !to.url.pathname.startsWith('/producto')) {
			navOrigin.pathname = to.url.pathname;
			navOrigin.category = to.url.searchParams.get('categoria');
		}
		if (navigation.from === null) return;
		if (navigation.type === 'popstate') depth = Math.max(0, depth + (navigation.delta ?? -1));
		else depth += 1;
	});
}

/** `Navigator.maybePop`: vuelve atrás si venimos de otra pantalla de la tienda; si no, va al destino. */
export function goBack(fallback: string): void {
	if (depth > 0 && typeof history !== 'undefined') history.back();
	else void goto(fallback);
}

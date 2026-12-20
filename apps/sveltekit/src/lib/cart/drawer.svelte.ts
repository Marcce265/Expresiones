/** Carrito lateral: abierto o cerrado, y el control que lo abrió (para devolverle el foco). */
class CartDrawer {
	open = $state(false);
	opener: HTMLElement | null = null;
}

export const cartDrawer = new CartDrawer();

/** `true` mientras el panel está abierto. */
export function cartOpen(): boolean {
	return cartDrawer.open;
}

export function openCart(): void {
	if (cartDrawer.open) return;
	const active = typeof document === 'undefined' ? null : document.activeElement;
	cartDrawer.opener = active instanceof HTMLElement && active !== document.body ? active : null;
	cartDrawer.open = true;
}

export function closeCart(): void {
	cartDrawer.open = false;
}

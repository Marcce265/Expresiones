export type StaticNavKey = 'home' | 'catalog' | 'cart' | 'help';
/** Destino de la navegación; las categorías del catálogo son `category:<slug>`. */
export type NavKey = StaticNavKey | `category:${string}`;

export interface NavLocation {
	pathname: string;
	/** Categoría del catálogo en la URL (`?categoria=`) o la del producto abierto. */
	category: string | null;
	/** Slugs de las categorías visibles, en orden. */
	categories?: readonly string[];
}

/** Destino activo según la ruta. «Productos» es todo el catálogo; las demás categorías tienen su enlace. */
export function activeNav({ pathname, category, categories }: NavLocation): NavKey | null {
	if (pathname === '/') return 'home';
	if (pathname.startsWith('/catalogo') || pathname.startsWith('/producto')) {
		const known = categories ?? ['materials', 'korean_paper'];
		return category !== null && category !== 'materials' && known.includes(category) ? `category:${category}` : 'catalog';
	}
	if (pathname.startsWith('/carrito') || pathname.startsWith('/coordinar') || pathname.startsWith('/revisar')) return 'cart';
	if (pathname.startsWith('/ayuda')) return 'help';
	return null;
}

export const hrefs = {
	home: '/',
	catalog: '/catalogo',
	cart: '/carrito',
	help: '/ayuda',
} as const satisfies Record<StaticNavKey, string>;

export function categoryHref(slug: string): string {
	return `/catalogo?categoria=${encodeURIComponent(slug)}`;
}

/** Dirección de un destino de la navegación. */
export function navHref(key: NavKey): string {
	return key.startsWith('category:') ? categoryHref(key.slice('category:'.length)) : hrefs[key as StaticNavKey];
}

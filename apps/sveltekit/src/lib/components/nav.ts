import type { IconName } from '#lib/icons/paths.ts';

export type StaticNavKey = 'home' | 'catalog' | 'cart' | 'help';
/** Destino de la navegación; las categorías del catálogo son `category:<slug>`. */
export type NavKey = StaticNavKey | `category:${string}`;

export interface NavLocation {
	pathname: string;
	/** Categoría del catálogo en la URL (`?categoria=`). */
	category: string | null;
	/** Slugs de las categorías visibles, en orden; si la pedida no está, manda la primera. */
	categories?: readonly string[];
}

/** Destino activo según la ruta (la primera categoría es el catálogo por defecto). */
export function activeNav({ pathname, category, categories }: NavLocation): { sidebar: NavKey | null; bar: NavKey | null } {
	if (pathname === '/') return { sidebar: 'home', bar: 'home' };
	if (pathname.startsWith('/catalogo') || pathname.startsWith('/producto')) {
		const known = categories ?? ['materials', 'korean_paper'];
		const slug = category !== null && known.includes(category) ? category : (known[0] ?? 'materials');
		return { sidebar: `category:${slug}`, bar: 'catalog' };
	}
	if (pathname.startsWith('/carrito') || pathname.startsWith('/coordinar') || pathname.startsWith('/revisar')) {
		return { sidebar: 'cart', bar: 'cart' };
	}
	if (pathname.startsWith('/ayuda')) return { sidebar: 'help', bar: 'help' };
	return { sidebar: null, bar: null };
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

export interface NavIcons {
	outline: IconName;
	filled: IconName;
}

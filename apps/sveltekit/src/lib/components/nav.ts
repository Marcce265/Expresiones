import type { IconName } from '#lib/icons/paths.ts';

export type NavKey = 'home' | 'materials' | 'koreanPaper' | 'catalog' | 'cart' | 'help';

export interface NavLocation {
	pathname: string;
	/** Categoría del catálogo en la URL (`?categoria=`). */
	category: string | null;
}

/** Destino activo según la ruta (Materiales es el catálogo por defecto). */
export function activeNav({ pathname, category }: NavLocation): { sidebar: NavKey | null; bar: NavKey | null } {
	if (pathname === '/') return { sidebar: 'home', bar: 'home' };
	if (pathname.startsWith('/catalogo') || pathname.startsWith('/producto')) {
		return { sidebar: category === 'korean_paper' ? 'koreanPaper' : 'materials', bar: 'catalog' };
	}
	if (pathname.startsWith('/carrito') || pathname.startsWith('/coordinar') || pathname.startsWith('/revisar')) {
		return { sidebar: 'cart', bar: 'cart' };
	}
	if (pathname.startsWith('/ayuda')) return { sidebar: 'help', bar: 'help' };
	return { sidebar: null, bar: null };
}

export const hrefs = {
	home: '/',
	materials: '/catalogo?categoria=materials',
	koreanPaper: '/catalogo?categoria=korean_paper',
	catalog: '/catalogo',
	cart: '/carrito',
	help: '/ayuda',
} as const satisfies Record<NavKey, string>;

export interface NavIcons {
	outline: IconName;
	filled: IconName;
}

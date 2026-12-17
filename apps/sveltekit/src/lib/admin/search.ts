import type { CatalogProduct } from '#lib/catalog/types.ts';
import type { ModuleKey } from './types.ts';

export type AdminTarget = 'cart' | 'hero' | 'settings' | 'analytics' | 'audit' | 'catalog';

/** `_normalizeSearch`: minúsculas sin acentos. */
export function normalizeSearch(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.replace(/[áàäâ]/g, 'a')
		.replace(/[éèëê]/g, 'e')
		.replace(/[íìïî]/g, 'i')
		.replace(/[óòöô]/g, 'o')
		.replace(/[úùüû]/g, 'u')
		.replace(/ñ/g, 'n');
}

const has = (query: string, words: string[]) => words.some((word) => query.includes(word));

/** `_runAdminSearch`: a dónde lleva una búsqueda del inicio. */
export function routeAdminSearch(raw: string): { target: AdminTarget; module?: ModuleKey; query?: string } | null {
	const query = normalizeSearch(raw);
	if (query === '') return null;
	if (has(query, ['fecha', 'calendario', 'capacidad', 'dia', 'shalom', 'recojo'])) return { target: 'cart' };
	if (query.includes('portada')) return { target: 'hero' };
	if (has(query, ['texto', 'titulo', 'descripcion', 'whatsapp', 'privacidad', 'contenido'])) return { target: 'settings' };
	if (has(query, ['actividad', 'consulta', 'busqueda', 'estadistica'])) return { target: 'analytics' };
	if (has(query, ['historial', 'auditoria', 'registro administrativo'])) return { target: 'audit' };
	// Compras y pagos no existen en la web: el índice 3 del original cae en Auditoría.
	if (has(query, ['compra', 'venta', 'pago'])) return { target: 'audit' };
	if (has(query, ['carrito', 'formulario', 'entrega', 'ubicacion', 'mapa'])) return { target: 'cart' };
	const lower = raw.trim().toLowerCase();
	const module: ModuleKey = lower.includes('corona') ? 'crowns' : lower.includes('papel') || lower.includes('corean') ? 'korean_paper' : 'materials';
	return { target: 'catalog', module, query: lower };
}

/** Texto en el que busca el catálogo del administrador. */
export function productHaystack(product: CatalogProduct): string {
	return [product.name, product.sku ?? '', product.description, ...product.variants.map((variant) => variant.name), ...product.variants.map((variant) => variant.sku ?? '')]
		.join(' ')
		.toLowerCase();
}

/** `_countModuleProducts`. */
export function countModuleProducts(count: number, module: ModuleKey): string {
	const term =
		module === 'materials'
			? count === 1 ? 'material' : 'materiales'
			: module === 'korean_paper'
				? count === 1 ? 'papel coreano' : 'papeles coreanos'
				: module === 'crowns'
					? count === 1 ? 'corona' : 'coronas'
					: count === 1 ? 'producto' : 'productos';
	return `${count} ${term}`;
}

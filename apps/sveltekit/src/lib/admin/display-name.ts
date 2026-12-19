const KOREAN_PREFIX = /^\s*PAPEL\s+COREANO\s+/i;

/**
 * Nombre que se muestra en la tarjeta del catálogo. En la pestaña de papel coreano, sin búsqueda activa,
 * se quita el prefijo «PAPEL COREANO» (el módulo ya lo dice). El dato guardado no cambia.
 * Si al quitarlo no queda nada, devuelve el nombre completo.
 */
export function displayProductName(name: string, module: string, searching: boolean): string {
	if (searching || module !== 'korean_paper') return name;
	const stripped = name.replace(KOREAN_PREFIX, '').trim();
	return stripped === '' ? name : stripped;
}

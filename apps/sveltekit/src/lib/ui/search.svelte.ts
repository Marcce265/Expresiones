/** Buscador de la tienda: abierto o cerrado, y el control que lo abrió. */
class SearchSheet {
	open = $state(false);
	/** Palabra con la que empieza («Cintas» en la portada). */
	start = '';
	opener: HTMLElement | null = null;
}
export const searchSheet = new SearchSheet();

export function openSearch(start = ''): void {
	if (searchSheet.open) return;
	searchSheet.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	searchSheet.start = start;
	searchSheet.open = true;
}
export function closeSearch(): void {
	searchSheet.open = false;
}

import type { LegalSection } from '#lib/legal/docs.ts';

/** Documento legal abierto como diálogo sobre la pantalla actual (`showLegalDocumentDialog`). */
export const legalDialog = $state<{ section: LegalSection | null }>({ section: null });

export function openLegal(section: LegalSection): void {
	legalDialog.section = section;
}

export function closeLegal(): void {
	legalDialog.section = null;
}

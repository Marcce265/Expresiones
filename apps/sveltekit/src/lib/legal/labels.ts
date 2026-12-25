/** Aparte de los textos completos: la tienda solo los baja cuando alguien abre un documento. */
export type LegalSection = 'privacy' | 'terms' | 'refunds' | 'cookies' | 'claims';

export const legalLabels: Readonly<Record<LegalSection, string>> = {
	privacy: 'Política de Privacidad',
	terms: 'Términos y Condiciones',
	refunds: 'Política de Reembolsos',
	cookies: 'Política de Cookies',
	claims: 'Libro de Reclamaciones'
};

/** Ruta de cada documento cuando se abre como página completa. */
export const legalPaths: Readonly<Record<LegalSection, string>> = {
	privacy: '/privacidad',
	terms: '/terminos',
	refunds: '/entrega-devolucion',
	cookies: '/cookies',
	claims: '/libro-de-reclamaciones',
};

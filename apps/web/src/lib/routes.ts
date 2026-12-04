export const modules = {
  materiales: { category: 'materials', name: 'Materiales' },
  'papel-coreano': { category: 'korean_paper', name: 'Papel Coreano' },
  coronas: { category: 'crowns', name: 'Coronas' },
  ramos: { category: 'bouquets', name: 'Ramos' },
  'regalos-personalizados': {
    category: 'personalized_gifts',
    name: 'Regalos personalizados',
  },
} as const;

export const legalPages = {
  privacidad: 'Política de Privacidad',
  terminos: 'Términos y Condiciones',
  reembolsos: 'Política de Reembolsos y Cambios',
  cookies: 'Política de Cookies y Almacenamiento Local',
  'libro-de-reclamaciones': 'Libro de Reclamaciones Virtual',
} as const;

export const contactUrl = 'https://wa.me/51956744914';
export const productSlug = /^[a-z\d]+(?:-[a-z\d]+)*$/u;

export function productPath(slug: string) {
  return `/producto/${slug}/`;
}

export function mainPages() {
  return [
    '/',
    '/catalogo/',
    ...Object.keys(modules).map((slug) => `/catalogo/${slug}/`),
    '/ayuda/',
    ...Object.keys(legalPages).map((slug) => `/${slug}/`),
  ];
}

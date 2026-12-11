import type { CatalogCard } from './document';
import { modules, productPath } from '../routes';

export function productModule(category: string) {
  const entry = Object.entries(modules).find(
    ([, module]) => module.category === category,
  );
  return entry
    ? { name: entry[1].name, path: '/catalogo/' + entry[0] + '/' }
    : { name: 'Catálogo', path: '/catalogo/' };
}

export function distinctProduct(
  product: CatalogCard,
  catalog: readonly CatalogCard[],
) {
  if (
    !catalog.some(
      ({ id, caption }) => id !== product.id && caption === product.caption,
    )
  )
    return product;
  return {
    ...product,
    caption: product.id
      .replaceAll('-', ' ')
      .replace(/^\p{L}/u, (initial) => initial.toUpperCase()),
  };
}

export function productDescription(product: CatalogCard) {
  return `Consulta ${product.caption} en el catálogo de Expresiones.`;
}

export function productSchema(product: CatalogCard, site: URL) {
  const image = product.detail || product.thumbnail;
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.caption,
    description: productDescription(product),
    url: new URL(productPath(product.id), site).href,
    ...(image ? { image: new URL(image, site).href } : {}),
    brand: { '@type': 'Brand', name: 'Expresiones' },
  }).replaceAll('<', '\\u003c');
}

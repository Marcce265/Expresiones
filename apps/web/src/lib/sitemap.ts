import { mainPages, productPath } from './routes';

export function sitemap(site: URL, products: readonly string[]) {
  const paths = [...mainPages(), ...products.map(productPath)];
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths
      .map((path) => `<url><loc>${new URL(path, site).href}</loc></url>`)
      .join('\n') +
    '\n</urlset>\n'
  );
}

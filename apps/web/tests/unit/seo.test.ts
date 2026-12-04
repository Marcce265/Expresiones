import { expect, test } from 'vitest';
import { fallbackCatalog } from '../../src/lib/catalog/build-snapshot';
import {
  distinctProduct,
  productDescription,
  productSchema,
} from '../../src/lib/catalog/product-page';
import { seoCatalog } from '../../src/lib/catalog/seo-snapshot';
import { mainPages, productPath } from '../../src/lib/routes';
import { sitemap } from '../../src/lib/sitemap';

const site = new URL('https://expresiones.example');
const sample = fallbackCatalog.items[0]!;

test('nombres iguales se desambiguan con sus slugs públicos', () => {
  const first = { ...sample, id: 'corona-dorada', caption: 'CORONA' };
  const second = { ...sample, id: 'corona-plateada', caption: 'CORONA' };
  expect(distinctProduct(first, [first])).toBe(first);
  expect(distinctProduct(first, [first, second]).caption).toBe('Corona dorada');
});

test('el sitemap estático enumera rutas canónicas públicas sin duplicados', () => {
  expect(seoCatalog).toEqual(fallbackCatalog);
  const slugs = seoCatalog.items.map(({ id }) => id);
  const xml = sitemap(site, slugs);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
    (match) => match[1],
  );
  expect(urls).toEqual(
    [...mainPages(), ...slugs.map(productPath)].map(
      (path) => new URL(path, site).href,
    ),
  );
  expect(new Set(urls).size).toBe(urls.length);
  expect(xml).not.toMatch(/admin|carrito|plantilla-interna/u);
});

test('el esquema describe la ficha, respeta la foto disponible y neutraliza el cierre del script', () => {
  const caption = 'Papel </script><script>alert(1)</script>';
  for (const image of [null, '/assets/images/miniatura.webp']) {
    const card = { ...sample, caption, detail: null, thumbnail: image };
    const json = productSchema(card, site);
    const data = JSON.parse(json);
    expect(json).not.toContain('<');
    expect(data).toMatchObject({
      '@type': 'Product',
      name: caption,
      description: productDescription(card),
      url: new URL(productPath(card.id), site).href,
    });
    expect(data.image).toBe(image ? new URL(image, site).href : undefined);
    expect(data.offers).toBeUndefined();
    expect(data.aggregateRating).toBeUndefined();
  }
});

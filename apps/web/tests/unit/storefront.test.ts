import { expect, test } from 'vitest';
import searchFixture from '../../../../docs/migracion/fixtures/fase-4/search.json';
import sample from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import type { CatalogProduct } from '../../src/lib/domain/catalog';
import { fallbackCatalog } from '../../src/lib/catalog/build-snapshot';
import {
  maximumCatalogBytes,
  readCatalog,
} from '../../src/lib/catalog/document';
import { projectCatalog } from '../../src/lib/catalog/project';
import {
  productRenderKey,
  productView,
} from '../../src/lib/catalog/product-view';
import {
  availableTiles,
  featuredTiles,
  tileCard,
  tileHref,
} from '../../src/lib/catalog/tiles';

const publicCatalog = projectCatalog(sample.input);
const paper = publicCatalog.products!.find(({ id }) => id === 'papel-qa')!;
const reference = searchFixture.catalog as unknown as CatalogProduct[];

test.each(searchFixture.searches.filter(({ query }) => query.trim()))(
  'el escaparate respeta orden y variantes del caso Dart «$query»',
  ({ query, expandFamilyMatches, expected }) => {
    expect(
      availableTiles(reference, query, undefined, expandFamilyMatches).map(
        ({ product, variant }) => [product.id, variant?.id ?? null],
      ),
    ).toEqual(expected);
  },
);

test('la opción inicial, la variante enlazada y el precio por volumen tienen la misma fuente', () => {
  const result = availableTiles(
    publicCatalog.products!,
    'QA AZUL',
    'korean_paper',
  );
  const entry = result[0]!;
  expect(tileHref(entry)).toBe('/producto/papel-qa/?opcion=azul');
  expect(tileCard(entry).label).toBe('AZUL');
  expect(productView(paper, 'azul').photo).toContain('azul.webp');
  expect(productView(paper, 'inactiva').variant?.id).toBe('amarillo');
  expect(productRenderKey(paper, 'inactiva')).toBe(
    productRenderKey(paper, 'amarillo'),
  );
  expect(productRenderKey(paper, 'azul')).not.toBe(
    productRenderKey(paper, 'amarillo'),
  );
  const ribbon = fallbackCatalog.products!.find(
    ({ id }) => id === 'cinta-satinada-100m',
  )!;
  expect(productView(ribbon, 'satin-02', 1)).toMatchObject({
    cents: 2900,
    total: 2900,
  });
  expect(productView(ribbon, 'satin-02', 12)).toMatchObject({
    cents: 2700,
    total: 32400,
  });
  expect(productView(ribbon, 'satin-02', 36)).toMatchObject({
    cents: 2500,
    total: 90000,
  });
});

test('los destacados excluyen familias inactivas y opciones agotadas', () => {
  const inactive = { ...paper, id: 'inactivo', isActive: false };
  const unseen = {
    ...paper,
    id: 'sin-stock',
    variants: [],
    stockStatus: 'out_of_stock',
  } as const;
  const remaining = {
    ...paper,
    variants: [
      { ...paper.variants[0]!, stockStatus: 'out_of_stock' as const },
      paper.variants[1]!,
    ],
  };
  expect(
    availableTiles([inactive, paper], '').map(({ product }) => product.id),
  ).toEqual([paper.id]);
  expect(
    featuredTiles([inactive, unseen, remaining]).map(
      ({ variant }) => variant?.id,
    ),
  ).toEqual(['azul']);
  expect(featuredTiles(fallbackCatalog.products!)).toHaveLength(6);
});

test('el snapshot público valida las imágenes y respeta el presupuesto', () => {
  expect(
    new TextEncoder().encode(JSON.stringify(fallbackCatalog)).length,
  ).toBeLessThan(maximumCatalogBytes);
  expect(readCatalog(fallbackCatalog)).toEqual(fallbackCatalog);
  expect(() =>
    readCatalog({
      ...publicCatalog,
      products: [{ ...paper, imageUrl: 'https://externo.invalid/foto.webp' }],
    }),
  ).toThrow('Ficha');
  expect(() =>
    readCatalog({
      ...publicCatalog,
      home: { hero: '/media/catalog/../foto.webp' },
    }),
  ).toThrow('portada');
  expect(() =>
    readCatalog({
      ...publicCatalog,
      products: [
        { ...paper, variants: [{ ...paper.variants[0]!, isActive: false }] },
      ],
    }),
  ).toThrow('Ficha');
});

test('el hero editable se limita al mismo dominio y los textos conservan el contenido', () => {
  const updated = projectCatalog({
    ...sample.input,
    settings: {
      ...sample.input.settings,
      texts: {
        'home.title': 'Materiales nuevos',
        'home.heroImage': 'products/hero/v1.webp',
        'catalog.searchHint': 'Busca por SKU',
      },
    },
  });
  expect(updated.home).toEqual({
    title: 'Materiales nuevos',
    hero: '/media/catalog/products/hero/v1.webp',
    catalogHint: 'Busca por SKU',
  });
});

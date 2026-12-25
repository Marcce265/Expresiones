import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/dart/search.json';
import {
  catalogSearchDefaults,
  expandCatalogTiles,
  familyDisplayName,
  filterFamilyTiles,
  normalizeSearchText,
  searchProducts,
  stemSearchToken,
  tokenizeSearchQuery,
  variantDisplayName,
  type CatalogTile,
  type SearchProduct,
} from '../../src/lib/domain/search';

const catalog = fixture.catalog as SearchProduct[];

function tileIds(tiles: CatalogTile[]): (string | null)[][] {
  return tiles.map(({ product, variant }) => [product.id, variant?.id ?? null]);
}

function getProduct(id: string): SearchProduct {
  const product = catalog.find((entry) => entry.id === id);
  if (!product) throw new Error(`El fixture no contiene el producto ${id}.`);
  return product;
}

describe('paridad de la búsqueda con Flutter', () => {
  it.each(fixture.normalizations)(
    'normaliza y tokeniza «$input»',
    ({ input, normalized, tokens }) => {
      expect(normalizeSearchText(input)).toBe(normalized);
      expect(tokenizeSearchQuery(input)).toEqual(tokens);
    },
  );

  it.each(fixture.stems)('reduce el token «$token»', ({ token, expected }) => {
    expect(stemSearchToken(token)).toBe(expected);
  });

  // Única diferencia a propósito con Flutter (24/12/2026): el nombre de una familia lleva a su catálogo,
  // no a sus variantes sueltas. Antes el nombre del archivo de las fotos impedía agruparla.
  const grouped = ({ query, expandFamilyMatches }: { query: string; expandFamilyMatches: boolean }): boolean =>
    query === 'limpiapipas' && !expandFamilyMatches;

  it('el nombre de una familia encuentra la familia', () => {
    expect(fixture.searches.filter(grouped)).toHaveLength(1);
    expect(tileIds(searchProducts(catalog, 'limpiapipas'))).toEqual([['limpiapipas-premium-8mm', null]]);
  });

  it.each(fixture.searches.filter((item) => !grouped(item)))(
    'ordena «$query» con expansión $expandFamilyMatches',
    ({ query, expandFamilyMatches, expected }) => {
      expect(
        tileIds(searchProducts(catalog, query, { expandFamilyMatches })),
      ).toEqual(expected);
    },
  );

  it.each(fixture.familyFilters)(
    'filtra «$query» dentro de las tarjetas dadas',
    ({ query, expected }) => {
      const family = getProduct('limpiapipas-premium-8mm');
      const noVariants = getProduct('qa-luces-almacen');
      expect(
        tileIds(
          filterFamilyTiles(expandCatalogTiles([family, noVariants]), query),
        ),
      ).toEqual(expected);
    },
  );

  it.each(fixture.familyNames)(
    'muestra el nombre público de $id',
    ({ id, expected }) => {
      expect(familyDisplayName(getProduct(id))).toBe(expected);
    },
  );

  it.each(fixture.variantNames)(
    'muestra el nombre público de $variant.id',
    ({ variant, expected }) => {
      expect(
        variantDisplayName(variant as Parameters<typeof variantDisplayName>[0]),
      ).toBe(expected);
    },
  );

  it('conserva los parámetros de paginación y espera de escritura', () => {
    expect(catalogSearchDefaults).toEqual(fixture.defaults);
  });

  it('agrupa coincidencias generales al llamar sin opciones', () => {
    const result = searchProducts(
      [getProduct('cinta-satinada-100m')],
      'cintas',
    );
    expect(tileIds(result)).toEqual([['cinta-satinada-100m', null]]);
  });
});

describe('propiedades de la normalización de búsqueda', () => {
  it('produce texto ASCII acotado, sin espacios redundantes ni tokens vacíos', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', maxLength: 400 }), (input) => {
        const normalized = normalizeSearchText(input);
        expect(normalized).toMatch(/^(?:[a-z0-9]+(?: [a-z0-9]+)*)?$/);
        // A Unicode uppercase letter can expand into two units when folded.
        expect(normalized.length).toBeLessThanOrEqual(480);
        expect(normalizeSearchText(normalized)).toBe(
          normalized.slice(0, 240).trimEnd(),
        );
        for (const token of tokenizeSearchQuery(input))
          expect(token).toMatch(/^[a-z0-9]+$/);
      }),
      { seed: 20261201, numRuns: 500 },
    );
  });

  it('da los mismos tokens con tildes, diéresis, eñe y mayúsculas', () => {
    const words = fc.constantFrom(
      ['cautin', 'CAUTÍN'],
      ['pasion', 'PASIÓN'],
      ['munecos', 'MUÑECOS'],
      ['pinguino', 'PINGÜINO'],
      ['cafe', 'CAFÉ'],
      ['azucar', 'AZÚCAR'],
    );
    fc.assert(
      fc.property(fc.array(words, { minLength: 1, maxLength: 25 }), (query) => {
        const plain = query.map(([word]) => word).join(' ');
        const accented = query.map(([, word]) => word).join(' ');
        expect(tokenizeSearchQuery(accented)).toEqual(
          tokenizeSearchQuery(plain),
        );
      }),
      { seed: 20261202, numRuns: 250 },
    );
  });
});

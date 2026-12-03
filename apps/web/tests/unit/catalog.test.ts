import { describe, expect, it } from 'vitest';
import fixture from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import { parseStorefrontSnapshot } from '../../src/lib/domain/catalog';
import {
  catalogImagePair,
  catalogImageResolver,
} from '../../src/lib/domain/image-path';
import { toCents, type PriceTier } from '../../src/lib/domain/pricing';
import { searchProducts } from '../../src/lib/domain/search';

const origins = {
  mediaOrigin: 'https://media.example.invalid',
  supabaseOrigin: 'https://origin.example.invalid',
};
const resolveImage = catalogImageResolver(origins);
const raw = fixture.input;
const parse = (input: unknown) => parseStorefrontSnapshot(input, origins);
const first = raw.families[0]!;
const option = raw.variants[0]!;
const section = raw.categories[0]!;
const formatTiers = (tiers: readonly PriceTier[]) =>
  tiers.map((tier) => ({
    minQuantity: tier.minQuantity,
    unitPrice: tier.unitPriceCents / 100,
    ...(tier.label ? { label: tier.label } : {}),
  }));

describe('snapshot v1 de Supabase', () => {
  it('conserva los valores de dominio de SupabaseCatalogMapper', () => {
    const result = parse(raw);
    expect(result.version).toBe(raw.contentVersion);
    expect(result.categories).toEqual(raw.categories);
    expect(result.capacity.source).toBe('public');
    expect(result.settings.texts).toEqual({});
    expect(
      result.products.map((product) => ({
        ...product,
        basePrice: product.basePriceCents / 100,
        priceTiers: formatTiers(product.priceTiers),
        variants: product.variants.map((variant) => ({
          ...variant,
          priceTiers: formatTiers(variant.priceTiers),
        })),
      })),
    ).toMatchObject(fixture.expected);
    const paper = result.productsById.get('papel-qa');
    expect(paper?.prepDays).toBe(2);
    expect(paper?.categorySlug).toBe('materials');
    expect(paper?.variants[0]?.priceOverrideCents).toBeNull();
    expect(
      searchProducts(result.products, 'niño').map((tile) => tile.product.id),
    ).toContain('papel-qa');
  });

  it.each([
    ['MODULE', 'korean_paper', 'materials', 'korean_paper'],
    ['module', 'papel_coreano', 'materials', 'korean_paper'],
    ['CATALOGGROUP', 'crown qa', 'materials', 'crowns'],
    ['catalogGroup', 'Coronas', 'materials', 'crowns'],
    ['catalogGroup', 'Varios', 'korean-paper', 'korean_paper'],
    ['catalogGroup', 'Varios', 'coronas', 'crowns'],
    ['catalogGroup', 'Varios', 'materials', 'materials'],
  ])('resuelve %s=%s en %s', (key, value, slug, category) => {
    const result = parse({
      ...raw,
      categories: [{ ...section, slug }],
      families: [
        { ...first, attributes: { [key]: value } },
        ...raw.families.slice(1),
      ],
    });
    expect(result.productsById.get(first.slug)?.category).toBe(category);
  });

  it('respeta los demás tipos de catálogo, precios decimales, y orden de variantes', () => {
    const result = parse({
      ...raw,
      families: [
        {
          ...first,
          kind: 'bouquet',
          sort_order: 2,
          sku: ' aaa ',
          attributes: {},
        },
        { ...raw.families[1], kind: 'gift', sort_order: 1 },
      ],
      variants: [
        { ...option, sku: '  ', base_price: '12.01', sort_order: 1 },
        { ...raw.variants[1], name: option.name, sort_order: 1 },
      ],
      variantPriceTiers: [
        ...raw.variantPriceTiers,
        { ...raw.variantPriceTiers[0], min_qty: 12 },
      ],
      settings: {
        ...raw.settings,
        internal: 'privado',
        pickupLocation: { latitude: -12.0, longitude: -75.1 },
        checkoutFields: [{ id: 'qa', label: 'Etiqueta' }],
      },
    });
    expect(result.products.map((product) => product.category)).toEqual([
      'personalized_gifts',
      'bouquets',
    ]);
    const mapped = result.productsById.get(first.slug);
    expect(mapped?.sku).toBe('AAA');
    expect(mapped?.variants[0]).toMatchObject({
      sku: null,
      priceOverrideCents: toCents('12.01'),
    });
    expect(
      mapped?.variants[0]?.priceTiers.map((tier) => tier.minQuantity),
    ).toEqual([12, 25]);
    expect(result.settings).not.toHaveProperty('internal');
    expect(result.settings.checkoutFields[0]).toMatchObject({
      enabled: true,
      required: false,
      multiline: false,
    });
  });

  it.each([
    { schemaVersion: 2 },
    { contentVersion: -1 },
    { families: [{ ...first, base_price: '4.333' }] },
    { families: [{ ...first, base_price: -2 }] },
    { families: [{ ...first, slug: '../unsafe' }] },
    { families: [{ ...first, stock_count: -1 }] },
    { families: [{ ...first, attributes: { module: { private: true } } }] },
    { categories: [section, section] },
    { families: [first, { ...first, id: section.id }] },
    { families: [{ ...first, category_id: section.id.replace(/1$/u, '9') }] },
    { variants: [{ ...option, family_id: section.id }] },
    { variants: [option, { ...option, id: section.id }] },
    {
      familyPriceTiers: [{ ...raw.familyPriceTiers[0], family_id: section.id }],
    },
    {
      variantPriceTiers: [
        { ...raw.variantPriceTiers[0], variant_id: section.id },
      ],
    },
    { settings: { ...raw.settings, pickupLocation: { latitude: 95 } } },
  ])('rechaza un snapshot corrupto (%j)', (override) => {
    expect(() => parse({ ...raw, ...override })).toThrow();
  });
});

describe('imágenes públicas del catálogo', () => {
  it.each([
    [
      'storage://catalog/demo/azul.webp',
      'https://media.example.invalid/catalog/demo/azul.webp',
    ],
    [
      ' /catalog/demo/azul.webp ',
      'https://media.example.invalid/catalog/demo/azul.webp',
    ],
    [
      'demo/Peña azul.webp',
      'https://media.example.invalid/catalog/demo/Pe%C3%B1a%20azul.webp',
    ],
    [
      'demo/Pe%C3%B1a%20azul.webp',
      'https://media.example.invalid/catalog/demo/Pe%C3%B1a%20azul.webp',
    ],
    [
      'https://origin.example.invalid/storage/v1/object/public/catalog/demo/azul.webp',
      'https://media.example.invalid/catalog/demo/azul.webp',
    ],
    [
      'https://media.example.invalid/catalog/demo/azul.webp',
      'https://media.example.invalid/catalog/demo/azul.webp',
    ],
    [
      '/assets/images/module_covers/uno.jpg',
      '/assets/images/module_covers/uno.webp',
    ],
    ['assets/images/demo/uno.jpg', '/assets/images/demo/uno.jpg'],
  ])('resuelve %s', (rawPath, expected) =>
    expect(resolveImage(rawPath)).toBe(expected),
  );

  it.each([
    null,
    '',
    ' ',
    '//otro.invalid/a.webp',
    'https://otro.invalid/foo.webp',
    'http://origin.example.invalid/storage/v1/object/public/catalog/x.webp',
    'https://origin.example.invalid.other/storage/v1/object/public/catalog/a.webp',
    'data:image/png;base64,xyz',
    'foto.webp?a=1',
    'foto.webp#chap',
    'a\\b.webp',
    'a/../b.webp',
    'a/%2e%2e/b.webp',
    'a/%2Fb.webp',
    'a/%00b.webp',
    'a/%ZZ.webp',
    'a/%252E%252E.webp',
    'a//b.webp',
  ])('descarta %s', (rawPath) => expect(resolveImage(rawPath)).toBeNull());

  it('resuelve equivalencias del origen y recupera derivados válidos', () => {
    const cdn = `${origins.mediaOrigin}/catalog/`;
    expect(
      catalogImagePair(
        resolveImage,
        'storage://catalog/a.webp',
        't.webp',
        'catalog/a.webp',
      ),
    ).toEqual({
      imageUrl: `${cdn}a.webp`,
      thumbnailUrl: `${cdn}t.webp`,
    });
    expect(catalogImagePair(resolveImage, 'a.webp', 't.webp', null)).toEqual({
      imageUrl: `${cdn}a.webp`,
      thumbnailUrl: `${cdn}t.webp`,
    });
    expect(catalogImagePair(resolveImage, null, 't.webp', null)).toEqual({
      imageUrl: `${cdn}t.webp`,
      thumbnailUrl: `${cdn}t.webp`,
    });
    expect(catalogImagePair(resolveImage, null, null, null)).toEqual({
      imageUrl: null,
      thumbnailUrl: null,
    });
    expect(
      catalogImagePair(
        resolveImage,
        'a.webp',
        null,
        'https://otro.invalid/a.webp',
      ),
    ).toEqual({
      imageUrl: `${cdn}a.webp`,
      thumbnailUrl: `${cdn}a.webp`,
    });
  });

  it('exige solo un origen HTTPS para el CDN', () => {
    for (const mediaOrigin of [
      'http://media.example.invalid',
      'https://media.example.invalid/folder',
      'invalid',
      '',
    ]) {
      expect(() => catalogImageResolver({ mediaOrigin })).toThrow();
    }
    const resolve = catalogImageResolver({ mediaOrigin: origins.mediaOrigin });
    expect(
      resolve(
        'https://origin.example.invalid/storage/v1/object/public/catalog/a.webp',
      ),
    ).toBeNull();
  });
});

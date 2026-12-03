import { z } from 'zod';
import { normalizeCapacitySnapshot } from './capacity';
import {
  catalogImagePair,
  catalogImageResolver,
  type CatalogImageOrigins,
} from './image-path';
import {
  toCents,
  type PriceTier,
  type PricingProduct,
  type PricingVariant,
} from './pricing';
import type { SearchCategory, SearchProduct, SearchVariant } from './search';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const categorySlug = z.string().regex(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/u);
const reference = z.uuid();
const kind = z.enum(['material', 'bouquet', 'gift']);
const unsigned = z.int().nonnegative();
const text = z.string();
const nullable = text.nullable();
const decimal = z.union([z.number(), z.string()]).transform((value, ctx) => {
  try {
    return toCents(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Precio inválido.' });
    return z.NEVER;
  }
});
const attributes = z.record(z.string(), z.string()).default({});
const category = z.object({
  id: reference,
  slug: categorySlug,
  kind,
  name: text,
  description: text,
  sort_order: unsigned,
});
const item = z.object({
  id: reference,
  slug,
  name: text.trim().min(1),
  sku: nullable,
  price_is_reference: z.boolean(),
  stock_count: unsigned.nullable(),
  stock_status: z.enum([
    'in_stock',
    'low_stock',
    'out_of_stock',
    'made_to_order',
    'check_availability',
  ]),
  sort_order: unsigned,
  attributes,
});
const family = item.extend({
  category_id: reference,
  kind,
  description: text,
  sale_unit: text,
  base_price: decimal,
  starting_at: z.boolean(),
  prep_days: unsigned,
  production_points: unsigned,
  tags: z.array(text),
  cover_path: nullable,
  cover_thumb_path: nullable,
  cover_detail_path: nullable,
  featured: z.boolean(),
});
const variant = item.extend({
  family_id: reference,
  color_hex: z
    .string()
    .regex(/^#[\da-f]{6}$/iu)
    .nullable(),
  base_price: decimal.nullable(),
  prep_days: unsigned.nullable(),
  production_points: unsigned.nullable(),
  image_path: nullable,
  thumb_path: nullable,
  detail_path: nullable,
});
const tier = z.object({
  min_qty: z.int().positive(),
  unit_price: decimal,
  label: nullable,
});
const settings = z.object({
  whatsappNumber: text.optional(),
  pickupLocation: z.object({
    name: text.optional(),
    address: text.optional(),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
  }),
  texts: z.record(z.string(), text),
  checkoutFields: z.array(
    z.object({
      id: text,
      label: text,
      icon: text.optional(),
      hint: text.optional(),
      required: z.boolean().default(false),
      enabled: z.boolean().default(true),
      multiline: z.boolean().default(false),
      scope: z.enum(['both', 'pickup', 'shalom']).default('both'),
      inputType: z.enum(['any', 'lettersOnly', 'numbersOnly']).default('any'),
    }),
  ),
});

const snapshot = z.object({
  schemaVersion: z.literal(1),
  contentVersion: unsigned,
  categories: z.array(category),
  families: z.array(family),
  variants: z.array(variant),
  familyPriceTiers: z.array(tier.extend({ family_id: reference })),
  variantPriceTiers: z.array(tier.extend({ variant_id: reference })),
  settings,
  capacity: z.record(z.string(), z.unknown()),
});

interface CatalogVariant
  extends PricingVariant, Pick<SearchVariant, 'attributes'> {
  sku: string | null;
  isActive: boolean;
  prepDays: number | null;
  colorHex: string | null;
  priceIsEstimate: boolean;
  imageUrl: string | null;
  thumbnailUrl: string | null;
}

export interface CatalogProduct
  extends PricingProduct, Omit<SearchProduct, keyof PricingProduct> {
  sku: string | null;
  readonly variants: readonly CatalogVariant[];
  categorySlug: string;
  prepDays: number;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  isFeatured: boolean;
  startingAt: boolean;
  priceIsEstimate: boolean;
}

type RawCategory = z.output<typeof category>;
type RawFamily = z.output<typeof family>;

function appCategory(product: RawFamily, row: RawCategory): SearchCategory {
  const { module, MODULE, catalogGroup, CATALOGGROUP } = product.attributes;
  const group = (
    module ??
    MODULE ??
    catalogGroup ??
    CATALOGGROUP ??
    ''
  ).toLowerCase();
  if (
    group.includes('papel_coreano') ||
    group.includes('korean_paper') ||
    group === 'papel coreano'
  )
    return 'korean_paper';
  if (group.includes('corona') || group.includes('crown')) return 'crowns';
  if (
    ['papel-coreano', 'papel_coreano', 'korean-paper', 'korean_paper'].includes(
      row.slug,
    )
  )
    return 'korean_paper';
  if (['crowns', 'coronas'].includes(row.slug)) return 'crowns';
  return {
    material: 'materials',
    bouquet: 'bouquets',
    gift: 'personalized_gifts',
  }[product.kind] as SearchCategory;
}

function uniqueIndex<T extends { id: string }>(
  rows: readonly T[],
): Map<string, T> {
  const index = new Map(rows.map((row) => [row.id, row]));
  if (index.size !== rows.length)
    throw new TypeError('El catálogo contiene IDs duplicados.');
  return index;
}

function linked<T, O>(
  rows: readonly T[],
  key: (row: T) => string,
  target: ReadonlyMap<string, unknown>,
  map: (row: T) => O,
): Map<string, O[]> {
  const result = new Map<string, O[]>();
  for (const row of rows) {
    const id = key(row);
    if (!target.has(id))
      throw new TypeError('El catálogo contiene una referencia inexistente.');
    const values = result.get(id);
    if (values) values.push(map(row));
    else result.set(id, [map(row)]);
  }
  return result;
}

function mapTier(row: z.output<typeof tier>): PriceTier {
  return {
    minQuantity: row.min_qty,
    unitPriceCents: row.unit_price,
    label: row.label?.trim().toUpperCase() || null,
  };
}

function compareName(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

export function parseStorefrontSnapshot(
  input: unknown,
  origins: CatalogImageOrigins,
) {
  const data = snapshot.parse(input);
  const resolveImage = catalogImageResolver(origins);
  const categories = uniqueIndex(data.categories);
  const families = uniqueIndex(data.families);
  const variants = uniqueIndex(data.variants);
  if (
    new Set(data.families.map((row) => row.slug)).size !== data.families.length
  ) {
    throw new TypeError('El catálogo contiene familias duplicadas.');
  }
  const familyTiers = linked(
    data.familyPriceTiers,
    (row) => row.family_id,
    families,
    mapTier,
  );
  const variantTiers = linked(
    data.variantPriceTiers,
    (row) => row.variant_id,
    variants,
    mapTier,
  );
  const byFamily = linked(
    data.variants,
    (row) => row.family_id,
    families,
    (row) => row,
  );
  const products = data.families
    .map((row): CatalogProduct => {
      const section = categories.get(row.category_id);
      if (!section)
        throw new TypeError('El catálogo contiene una categoría inexistente.');
      const options = [...(byFamily.get(row.id) ?? [])];
      if (
        new Set(options.map((option) => option.slug)).size !== options.length
      ) {
        throw new TypeError('El catálogo contiene variantes duplicadas.');
      }
      return {
        id: row.slug,
        name: row.name.toUpperCase(),
        description: row.description.trim().toUpperCase(),
        category: appCategory(row, section),
        categorySlug: section.slug,
        sku: row.sku?.trim().toUpperCase() || null,
        unitLabel: row.sale_unit.trim().toUpperCase(),
        basePriceCents: row.base_price,
        startingAt: row.starting_at,
        priceIsEstimate: row.price_is_reference,
        prepDays: row.prep_days,
        productionPoints: row.production_points,
        stock: row.stock_count,
        stockStatus: row.stock_status,
        tags: row.tags.map((tag) => tag.trim().toUpperCase()),
        attributes: Object.fromEntries(
          Object.entries(row.attributes).map(([key, value]) => [
            key,
            value.toUpperCase(),
          ]),
        ),
        isActive: true,
        isFeatured: row.featured,
        sortOrder: row.sort_order,
        priceTiers: (familyTiers.get(row.id) ?? []).sort(
          (a, b) => a.minQuantity - b.minQuantity,
        ),
        ...catalogImagePair(
          resolveImage,
          row.cover_path,
          row.cover_thumb_path,
          row.cover_detail_path,
        ),
        variants: options
          .sort(
            (a, b) =>
              a.sort_order - b.sort_order || compareName(a.name, b.name),
          )
          .map((option) => ({
            id: option.slug,
            name: option.name.toUpperCase(),
            sku: option.sku?.trim().toUpperCase() || null,
            colorHex: option.color_hex,
            priceOverrideCents: option.base_price,
            priceIsEstimate: option.price_is_reference,
            prepDays: option.prep_days,
            productionPoints: option.production_points,
            stock: option.stock_count,
            stockStatus: option.stock_status,
            attributes: option.attributes,
            isActive: true,
            priceTiers: (variantTiers.get(option.id) ?? []).sort(
              (a, b) => a.minQuantity - b.minQuantity,
            ),
            ...catalogImagePair(
              resolveImage,
              option.image_path,
              option.thumb_path,
              option.detail_path,
            ),
          })),
      };
    })
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        compareName(a.name.toLowerCase(), b.name.toLowerCase()),
    );
  return {
    version: data.contentVersion,
    categories: data.categories,
    products,
    productsById: new Map(products.map((product) => [product.id, product])),
    settings: data.settings,
    capacity: normalizeCapacitySnapshot(data.capacity, 'public'),
  };
}

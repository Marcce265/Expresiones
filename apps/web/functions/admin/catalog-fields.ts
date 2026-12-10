import { z } from 'zod';

export const categories = ['materials', 'korean_paper', 'crowns'];
export const states = {
  in_stock: 'Disponible',
  low_stock: 'Pocas unidades',
  out_of_stock: 'Agotado',
  made_to_order: 'A pedido',
  check_availability: 'Consultar disponibilidad',
} as const;
const text = (limit: number) => z.string().trim().max(limit);
export const slug = text(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const required = (limit: number) => text(limit).min(1);
const money = z.number().min(0).max(1_000_000_000);
const count = (max: number) => z.number().int().min(0).max(max);
const attrs = z.record(z.string(), z.json());
const status = z.enum(
  Object.keys(states) as [keyof typeof states, ...(keyof typeof states)[]],
);
const tierSchema = z.object({
  minQuantity: count(100_000_000).min(1),
  unitPrice: money,
  label: text(100).nullable(),
});
const baseFields = {
  id: slug,
  name: required(160),
  sku: text(100).nullable(),
  stock: count(100_000_000).nullable(),
  stockStatus: status,
  isActive: z.boolean(),
  priceIsEstimate: z.boolean(),
  attributes: attrs,
  priceTiers: z.array(tierSchema),
  image: z.string().nullish(),
};
const variantSchema = z.object({
  ...baseFields,
  reference: z.uuid().nullable(),
  colorHex: z
    .string()
    .regex(/^#[0-9a-f]{6}$/iu)
    .nullable(),
  priceOverride: money.nullable(),
  leadDays: count(365).nullable(),
  productionPoints: count(1_000_000).nullable(),
});
export const familySchema = z.object({
  ...baseFields,
  category: required(160),
  description: z.string().max(3000),
  unitLabel: required(40),
  basePrice: money,
  startingAt: z.boolean(),
  isFeatured: z.boolean(),
  leadDays: count(365),
  productionPoints: count(1_000_000),
  tags: z.array(text(100)),
  variants: z.array(variantSchema),
});
export type Family = z.output<typeof familySchema>;
type Tier = z.output<typeof tierSchema>;

export const snapshotSchema = z.object({
  version: count(Number.MAX_SAFE_INTEGER),
  categories: z.array(
    z.object({ id: z.string(), name: z.string(), active: z.boolean() }),
  ),
  items: z.array(
    z.object({
      id: slug,
      category: z.string(),
      name: z.string(),
      sku: z.string().nullable(),
      description: z.string(),
      merged: z.boolean(),
      active: z.boolean(),
      price: money,
      unitLabel: z.string().optional(),
      image: z.string().nullish(),
      stockStatus: status,
      variants: z.array(
        z.object({ name: z.string(), sku: z.string().nullable() }),
      ),
    }),
  ),
  editor: familySchema.nullable(),
});
export type Snapshot = z.output<typeof snapshotSchema>;

type Scalars = Record<string, string>;
export type Draft = {
  values: Scalars;
  tiers: Scalars[];
  variants: { values: Scalars; tiers: Scalars[] }[];
};
const baseKeys = [
  'id',
  'name',
  'sku',
  'stock',
  'stockStatus',
  'isActive',
  'priceIsEstimate',
  'attributes',
  'leadDays',
  'productionPoints',
] as const;
const variantKeys = [
  ...baseKeys,
  'reference',
  'colorHex',
  'priceOverride',
] as const;
const familyKeys = [
  ...baseKeys,
  'category',
  'description',
  'unitLabel',
  'basePrice',
  'startingAt',
  'isFeatured',
  'tags',
] as const;
const tierKeys = ['minQuantity', 'unitPrice', 'label'] as const;

function valuesOf(source: Record<string, unknown>, keys: readonly string[]) {
  return Object.fromEntries(
    keys.map((key) => [key, String(source[key] ?? '')]),
  );
}
export function blankVariant(): Draft['variants'][number] {
  return {
    values: {
      isActive: 'true',
      stockStatus: 'check_availability',
      attributes: '{}',
    },
    tiers: [],
  };
}

function rows(tiers: Tier[]) {
  return tiers.map((tier) => valuesOf(tier, tierKeys));
}

export function initialDraft(editor: Family | null, category: string): Draft {
  return editor
    ? {
        values: {
          ...valuesOf(editor, familyKeys),
          tags: editor.tags.join('\n'),
          attributes: JSON.stringify(editor.attributes, null, 2),
        },
        tiers: rows(editor.priceTiers),
        variants: editor.variants.map((variant) => ({
          values: {
            ...valuesOf(variant, variantKeys),
            attributes: JSON.stringify(variant.attributes, null, 2),
          },
          tiers: rows(variant.priceTiers),
        })),
      }
    : {
        values: {
          category,
          unitLabel: 'unidad',
          stockStatus: 'check_availability',
          isActive: 'true',
          attributes: '{}',
          leadDays: '0',
          productionPoints: '0',
        },
        tiers: [],
        variants: [],
      };
}

export function readDraft(form: URLSearchParams): Draft {
  const fields = (prefix: string, keys: readonly string[]) =>
    Object.fromEntries(keys.map((key) => [key, form.get(prefix + key) ?? '']));
  let total = 0;
  const length = (prefix: string) => {
    const n = Number(form.get(prefix + 'count'));
    if (!Number.isSafeInteger(n) || n < 0 || n > 1000)
      throw new Error('El formulario supera el límite de filas.');
    total += n;
    if (total > 10000)
      throw new Error('El formulario supera el límite de filas.');
    return n;
  };
  const tiers = (prefix: string) =>
    Array.from({ length: length(prefix) }, (_, i) =>
      fields(prefix + i + '.', tierKeys),
    );
  return {
    values: fields('f.', familyKeys),
    tiers: tiers('t.'),
    variants: Array.from({ length: length('v.') }, (_, i) => ({
      values: fields('v.' + i + '.', variantKeys),
      tiers: tiers('v.' + i + '.t.'),
    })),
  };
}

function numeric(value = '', decimal = false) {
  const clean = value.trim();
  if (!clean) return null;
  const format = decimal ? /^\d+(?:[.,]\d{1,2})?$/u : /^\d+$/u;
  return format.test(clean) ? Number(clean.replace(',', '.')) : NaN;
}

function object(value = '') {
  try {
    return JSON.parse(value || '{}') as unknown;
  } catch {
    return undefined;
  }
}

function tiersOf(rows: Scalars[]) {
  return rows.map((row) => ({
    minQuantity: numeric(row['minQuantity']),
    unitPrice: numeric(row['unitPrice'], true),
    label: row['label'] || null,
  }));
}

function parsed(values: Scalars, tiers: Scalars[]) {
  return {
    ...values,
    sku: values['sku']?.trim() || null,
    stock: numeric(values['stock']),
    leadDays: numeric(values['leadDays']),
    productionPoints: numeric(values['productionPoints']),
    isActive: values['isActive'] === 'true',
    priceIsEstimate: values['priceIsEstimate'] === 'true',
    attributes: object(values['attributes']),
    priceTiers: tiersOf(tiers),
  };
}

const labels: Record<string, string> = {
  id: 'Identificador',
  stock: 'Stock',
  name: 'Nombre',
  sku: 'SKU',
  category: 'Módulo',
  basePrice: 'Precio base',
  priceOverride: 'Precio de variante',
  unitPrice: 'Precio por unidad',
  minQuantity: 'Cantidad mínima',
  attributes: 'Atributos',
  colorHex: 'Color',
  description: 'Descripción',
  unitLabel: 'Unidad',
  leadDays: 'Anticipación',
  productionPoints: 'Puntos de preparación',
  tags: 'Etiquetas',
  label: 'Nombre del tramo',
  stockStatus: 'Disponibilidad',
};

export function validateDraft(
  draft: Draft,
): { family: Family } | { message: string } {
  const f = draft.values;
  const result = familySchema.safeParse({
    ...parsed(f, draft.tiers),
    basePrice: numeric(f['basePrice'], true),
    startingAt: f['startingAt'] === 'true',
    isFeatured: f['isFeatured'] === 'true',
    tags: (f['tags'] ?? '')
      .split('\n')
      .map((tag) => tag.trim())
      .filter(Boolean),
    variants: draft.variants.map((variant) => ({
      ...parsed(variant.values, variant.tiers),
      reference: variant.values['reference'] || null,
      colorHex: variant.values['colorHex'] || null,
      priceOverride: numeric(variant.values['priceOverride'], true),
    })),
  });
  if (!result.success) {
    const path = result.error.issues[0]?.path ?? [];
    const label = labels[String(path.at(-1))] ?? 'Datos del producto';
    const variant =
      path[0] === 'variants' ? ' · Variante ' + (Number(path[1]) + 1) : '';
    return { message: 'Revisa el campo «' + label + '»' + variant + '.' };
  }
  const duplicateTiers = (tiers: Tier[]) =>
    new Set(tiers.map((tier) => tier.minQuantity)).size !== tiers.length;
  const variantIds = new Set<string>();
  const variantSkus = new Set<string>();
  for (const variant of result.data.variants) {
    const sku = variant.sku?.toLowerCase();
    if (variantIds.has(variant.id) || (sku && variantSkus.has(sku)))
      return {
        message: 'Cada variante necesita un identificador y SKU distintos.',
      };
    variantIds.add(variant.id);
    if (sku) variantSkus.add(sku);
    if (duplicateTiers(variant.priceTiers))
      return {
        message:
          'Cada tramo de una variante debe tener una cantidad mínima distinta.',
      };
  }
  if (duplicateTiers(result.data.priceTiers))
    return {
      message:
        'Cada tramo del producto debe tener una cantidad mínima distinta.',
    };
  return { family: result.data };
}

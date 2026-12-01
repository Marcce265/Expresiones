import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptFile = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(scriptFile), '..');
export const publicSeedFile = path.join(root, 'scripts/catalog_seed_publico.json');
export const publicCatalogFields = {
  categories: 'id,slug,name,kind,description,active,sort_order',
  families: 'id,slug,name,category_id,kind,description,sku,sale_unit,base_price,starting_at,price_is_reference,stock_count,stock_status,prep_days,production_points,tags,cover_path,cover_thumb_path,cover_detail_path,active,featured,sort_order',
  variants: 'id,family_id,slug,name,sku,color_hex,base_price,price_is_reference,stock_count,stock_status,prep_days,production_points,image_path,thumb_path,detail_path,active,sort_order',
  familyTiers: 'id,family_id,min_qty,unit_price,label',
  variantTiers: 'id,variant_id,min_qty,unit_price,label',
};

function pickRow(row, key) {
  return Object.fromEntries(publicCatalogFields[key].split(',').map((field) => {
    assert(Object.hasOwn(row, field), `${key}: falta ${field}`);
    return [field, row[field]];
  }));
}

function idsFor(rows, label) {
  assert(Array.isArray(rows), `${label}: se esperaba una lista`);
  const ids = new Set(rows.map(({ id }) => id));
  assert(ids.size === rows.length && rows.every(({ id }) => typeof id === 'string' && id.length > 0), `${label}: IDs inválidos o repetidos`);
  return ids;
}

function checkPrice(value, label, nullable = false) {
  assert((nullable && value === null) || (Number.isFinite(value) && value >= 0), `${label}: precio inválido`);
}

export async function preparePublicSeed(snapshot) {
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.storefront, 'https://expresiones.pages.dev');
  assert(Number.isSafeInteger(snapshot.version) && snapshot.version > 0, 'Versión de catálogo inválida');
  const groups = ['categories', 'families', 'variants', 'familyTiers', 'variantTiers'];
  const ids = Object.fromEntries(groups.map((key) => [key, idsFor(snapshot[key], key)]));
  assert(ids.families.size && ids.variants.size, 'El catálogo público está vacío');
  const summary = Object.fromEntries(groups.map((key) => [key, ids[key].size]));
  assert.deepEqual(snapshot.summary, summary, 'El resumen no coincide con las filas');

  const assets = new Set();
  const storage = new Set();
  function normalizeImage(value) {
    if (value === null) return value;
    assert(typeof value === 'string' && value.length > 0, 'Ruta de imagen inválida');
    assert(!value.split('/').some((segment) => segment === '..' || segment === '.'), 'Ruta de imagen con segmentos inseguros');
    const cover = /^assets\/images\/module_covers\/[a-z0-9_-]+\.(jpg|webp)$/.test(value);
    if (cover) {
      const webp = value.replace(/\.jpg$/, '.webp');
      assets.add(webp);
      return webp;
    }
    assert(/^(images|products)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(webp|jpe?g|png)$/i.test(value), `Referencia externa o local no admitida: ${value}`);
    storage.add(value);
    return value;
  }

  const families = snapshot.families.map((family) => {
    assert(family.active === true && ids.categories.has(family.category_id), 'Familia no pública o sin categoría');
    checkPrice(family.base_price, family.slug);
    return { ...pickRow(family, 'families'), cover_path: normalizeImage(family.cover_path), cover_thumb_path: normalizeImage(family.cover_thumb_path), cover_detail_path: normalizeImage(family.cover_detail_path) };
  });
  const variants = snapshot.variants.map((variant) => {
    assert(variant.active === true && ids.families.has(variant.family_id), 'Variante no pública o sin familia');
    checkPrice(variant.base_price, variant.slug, true);
    return { ...pickRow(variant, 'variants'), image_path: normalizeImage(variant.image_path), thumb_path: normalizeImage(variant.thumb_path), detail_path: normalizeImage(variant.detail_path) };
  });
  for (const [group, parentIds, owner] of [['familyTiers', ids.families, 'family_id'], ['variantTiers', ids.variants, 'variant_id']]) {
    const quantities = new Set();
    for (const tier of snapshot[group]) {
      assert(parentIds.has(tier[owner]) && Number.isSafeInteger(tier.min_qty) && tier.min_qty > 0, 'Tramo sin producto o con cantidad inválida');
      const key = `${tier[owner]}:${tier.min_qty}`;
      assert(!quantities.has(key), 'Tramo de precio duplicado');
      quantities.add(key);
      checkPrice(tier.unit_price, tier.id);
    }
  }
  assert(snapshot.categories.every(({ active }) => active === true), 'Categoría no pública');
  for (const asset of assets) {
    const info = await stat(path.join(root, asset));
    assert(info.isFile(), `Falta el WebP local: ${asset}`);
  }
  const { schemaVersion, storefront, version } = snapshot;
  const categories = snapshot.categories.map((row) => pickRow(row, 'categories'));
  const familyTiers = snapshot.familyTiers.map((row) => pickRow(row, 'familyTiers'));
  const variantTiers = snapshot.variantTiers.map((row) => pickRow(row, 'variantTiers'));
  return {
    seed: { schemaVersion, storefront, version, summary, categories, families, variants, familyTiers, variantTiers },
    images: { localWebP: assets.size, storagePaths: storage.size },
  };
}

export async function checkPublicSeed() {
  const input = JSON.parse(await readFile(publicSeedFile, 'utf8'));
  const result = await preparePublicSeed(input);
  assert.deepEqual(input, result.seed, 'La semilla pública contiene rutas sin normalizar o metadatos extra');
  return result;
}

async function main() {
  const [operation, sourceFile] = process.argv.slice(2);
  if (!operation) {
    const { seed, images } = await checkPublicSeed();
    console.log(JSON.stringify({ version: seed.version, ...seed.summary, ...images }));
    return;
  }
  assert(sourceFile && ['--compare', '--write'].includes(operation), 'Uso: node scripts/catalog_seed_publico.mjs [--compare|--write exportacion.json]');
  const { seed, images } = await preparePublicSeed(JSON.parse(await readFile(sourceFile, 'utf8')));
  if (operation === '--write') {
    await writeFile(publicSeedFile, `${JSON.stringify(seed, null, 2)}\n`, { flag: 'wx' });
  } else {
    assert.deepEqual(seed, (await checkPublicSeed()).seed, 'El catálogo exportado y la semilla son distintos');
  }
  console.log(JSON.stringify({ version: seed.version, ...seed.summary, ...images }));
}

if (scriptFile === path.resolve(process.argv[1] ?? '')) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { checkPublicSeed, preparePublicSeed, publicSeedFile } from '../catalog_seed_publico.mjs';

const fixture = JSON.parse(await readFile(publicSeedFile, 'utf8'));

test('verifica la semilla versionada, los derivados y los WebP locales', async () => {
  const { seed, images } = await checkPublicSeed();
  assert.deepEqual(seed, fixture);
  assert.equal(images.localWebP, 26);
  assert.equal(images.storagePaths, 364);
});

test('traduce el alias JPG y excluye columnas privadas del snapshot', async () => {
  const edited = structuredClone(fixture);
  const family = edited.families.find(({ cover_path }) => cover_path.startsWith('assets/'));
  const original = family.cover_path;
  family.cover_path = original.replace(/\.webp$/, '.jpg');
  family.created_by = 'fixture-no-publico';
  const { seed } = await preparePublicSeed(edited);
  const sanitized = seed.families.find(({ id }) => id === family.id);
  assert.equal(sanitized.cover_path, original);
  assert.equal(Object.hasOwn(sanitized, 'created_by'), false);
});

test('rechaza imágenes inseguras y variantes sin familia', async () => {
  const withBadImage = structuredClone(fixture);
  withBadImage.variants[0].image_path = 'products/../retirada.webp';
  await assert.rejects(preparePublicSeed(withBadImage), /segmentos inseguros/);
  const withBadVariant = structuredClone(fixture);
  withBadVariant.variants[0].family_id = 'fixture-sin-padre';
  await assert.rejects(preparePublicSeed(withBadVariant), /sin familia/);
});

test('el importador rechaza escribir la semilla pública o enviar el legado a un host remoto', () => {
  const seed = new URL('../seed_supabase.mjs', import.meta.url);
  const run = (...args) => spawnSync(process.execPath, [seed.pathname, ...args], {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture-local', ALLOW_SUPABASE_SEED: 'fixture.invalid' },
  });
  const current = run('--apply');
  assert.equal(current.status, 1);
  assert.match(current.stderr, /solo lectura/);
  const historical = run('--legacy-local', '--apply');
  assert.equal(historical.status, 1);
  assert.match(historical.stderr, /solo acepta Supabase local/);
});

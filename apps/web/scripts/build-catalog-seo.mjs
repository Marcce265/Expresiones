import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const key = process.env.CATALOG_STAGING_PUBLISHABLE_KEY;
assert.equal(process.env.APP_STAGE, 'staging');
assert.ok(
  key?.startsWith('sb_publishable_'),
  'Falta la clave pública de staging.',
);
const response = await fetch(
  'https://clvxfpvkufuixfraqwil.supabase.co/rest/v1/rpc/get_public_storefront_snapshot_v1',
  {
    headers: { apikey: key, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  },
);
assert.equal(
  response.status,
  200,
  'No se pudo leer el catálogo público de staging.',
);
const bytes = new Uint8Array(await response.arrayBuffer());
assert.ok(bytes.byteLength <= 256 * 1024, 'El snapshot excede el presupuesto.');

const area = await mkdtemp(join(tmpdir(), 'expresiones-seo-'));
try {
  const filename = join(area, 'snapshot.json');
  await writeFile(filename, bytes, { mode: 0o600 });
  const { status } = spawnSync('pnpm', ['build'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: {
      ...process.env,
      CATALOG_STAGING_PUBLISHABLE_KEY: '',
      CATALOG_SNAPSHOT_FILE: filename,
    },
    stdio: 'inherit',
  });
  assert.equal(status, 0, 'Falló la generación agrupada de fichas.');
} finally {
  await rm(area, { recursive: true, force: true });
}

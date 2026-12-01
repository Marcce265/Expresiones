import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkPublicSeed } from '../catalog_seed_publico.mjs';
import {
  catalogImagePaths,
  inspectMetadata,
  inspectObjectFiles,
  inspectPublicHead,
  parsePublicOrigin,
} from './fase2-storage-manifest.mjs';

const image = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAdQ0BZXov+BiOh/AAA=', 'base64');
const representative = { bucket: 'catalog', name: 'products/test.webp', size: image.length, mimeType: 'image/webp' };
const bucket = { id: 'catalog', public: true, sizeLimit: 8388608, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] };

test('reconcilia todas las rutas del seed y cuenta los objetos sin referencia', async () => {
  const { seed, images } = await checkPublicSeed();
  const paths = catalogImagePaths(seed);
  assert.equal(paths.objects.length, images.storagePaths);
  assert.equal(paths.assets.length, images.localWebP);
  assert(paths.references > paths.objects.length + paths.assets.length);
  assert(paths.objects.every((name) => !name.startsWith('assets/')));
  const metadata = {
    buckets: [bucket],
    objects: [
      representative,
      { ...representative, name: 'products/wrong.webp', mimeType: 'image/png' },
      { ...representative, name: 'products/unreferenced.webp' },
      { ...representative, name: 'products/other-bucket.webp', bucket: 'customer-avatars' },
    ],
  };
  const { catalog } = inspectMetadata(metadata, [
    representative.name, 'products/wrong.webp', 'products/other-bucket.webp',
  ]);
  assert.equal(catalog.matches, 2);
  assert.equal(catalog.missing, 1);
  assert.equal(catalog.invalidMetadata, 1);
  assert.equal(catalog.unreferencedObjects, 1);
  assert.equal(catalog.complete, false);
  assert.equal(inspectMetadata({ buckets: [bucket], objects: [representative] }, [representative.name]).catalog.complete, true);
});

test('compara los bytes del export y detecta cambios que conservan el tamaño', async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), 'expresiones-fase2-blobs-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const source = path.join(fixture, 'source');
  const restored = path.join(fixture, 'restored');
  const relative = path.join(representative.bucket, representative.name);
  for (const folder of [source, restored]) {
    await mkdir(path.join(folder, path.dirname(relative)), { recursive: true });
  }
  await writeFile(path.join(source, relative), image);
  await writeFile(path.join(restored, relative), await readFile(path.join(source, relative)));
  const baseline = await inspectObjectFiles(source, [representative]);
  assert.equal(baseline.complete, true);
  assert.equal(baseline.bytes, image.length);
  assert.deepEqual(baseline, await inspectObjectFiles(restored, [representative]));
  const corrupted = Buffer.from(image);
  corrupted[30] ^= 1;
  await writeFile(path.join(restored, relative), corrupted);
  const changed = await inspectObjectFiles(restored, [representative]);
  assert.equal(changed.sizeMismatch, 0);
  assert.notEqual(changed.sha256, baseline.sha256);
  await writeFile(path.join(restored, relative), Buffer.alloc(1));
  assert.equal((await inspectObjectFiles(restored, [representative])).sizeMismatch, 1);
  await writeFile(path.join(restored, 'extra.webp'), image);
  await rm(path.join(restored, relative));
  const withoutObject = await inspectObjectFiles(restored, [representative]);
  assert.equal(withoutObject.complete, false);
  assert.equal(withoutObject.extras, 1);
  assert.equal(withoutObject.missing, 1);
});

test('HEAD consulta cada objeto público una vez, sin credenciales, cuerpo ni redirecciones', async (t) => {
  const { seed } = await checkPublicSeed();
  const paths = catalogImagePaths(seed).objects;
  const requested = [];
  let active = 0;
  let maxActive = 0;
  const server = createServer((req, res) => {
    requested.push({ url: req.url, method: req.method, headers: req.headers });
    active += 1;
    maxActive = Math.max(maxActive, active);
    setTimeout(() => {
      active -= 1;
      const pathname = req.url;
      if (pathname.endsWith('/missing.webp')) {
        res.writeHead(404).end();
      } else if (pathname.endsWith('/redirect.webp')) {
        res.writeHead(302, { Location: '/must-not-follow' }).end();
      } else {
        const type = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }[path.extname(pathname)];
        res.writeHead(200, {
          'Content-Length': pathname.endsWith('/empty.webp') ? 0 : image.length,
          'Content-Type': type,
        }).end();
      }
    }, 2);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const origin = parsePublicOrigin('http://127.0.0.1:' + server.address().port);
  const report = await inspectPublicHead(origin, paths);
  assert.equal(report.complete, true);
  assert.deepEqual(report.counts, { ok: paths.length });
  const prefix = '/storage/v1/object/public/catalog/';
  assert.deepEqual(requested.map(({ url }) => url).sort(), paths.map((name) => prefix + name).sort());
  assert(requested.every(({ method, headers }) => method === 'HEAD' && !headers.authorization && !headers.cookie && !headers.apikey));
  assert(maxActive <= 4);
  const negatives = await inspectPublicHead(origin, [
    'products/missing.webp', 'products/redirect.webp', 'products/empty.webp',
  ]);
  assert.equal(negatives.complete, false);
  assert.deepEqual(negatives.counts, { 404: 1, fetchError: 1, invalidMetadata: 1 });
  assert(!requested.some(({ url }) => url === '/must-not-follow'));
});

test('rechaza orígenes con credenciales, rutas, parámetros o HTTP remoto', () => {
  for (const origin of [
    'https://user:password@example.invalid',
    'https://example.invalid/storage',
    'https://example.invalid/?apikey=example',
    'https://example.invalid/#fragment',
    'http://example.invalid',
  ]) {
    assert.throws(() => parsePublicOrigin(origin));
  }
  assert.equal(parsePublicOrigin('https://public.example.invalid/'), 'https://public.example.invalid');
});

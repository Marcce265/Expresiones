import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { checkPublicSeed, publicSeedFile } from '../catalog_seed_publico.mjs';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const catalogBucket = 'catalog';
const imageLimit = 8 * 1024 * 1024;
const imageMimes = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const storageQuery = `
  begin isolation level repeatable read read only;
  select jsonb_build_object(
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'public', public, 'sizeLimit', file_size_limit,
        'mimeTypes', (
          select jsonb_agg(mime order by mime collate "C")
          from unnest(allowed_mime_types) as mime
        )
      ) order by id collate "C")
      from storage.buckets
    ), '[]'::jsonb),
    'objects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'bucket', bucket_id, 'name', name, 'size', metadata->'size',
        'mimeType', metadata->>'mimetype', 'etag', metadata->>'eTag'
      ) order by bucket_id collate "C", name collate "C")
      from storage.objects
    ), '[]'::jsonb)
  );
  rollback;
`;

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function digest(rows) {
  return sha256(JSON.stringify(rows));
}

async function readStorage(dbName, dbPort) {
  assert(/^[a-z_][a-z0-9_]{0,62}$/.test(dbName), 'Nombre de BD local inválido.');
  assert(/^\d{1,5}$/.test(dbPort) && Number(dbPort) > 0 && Number(dbPort) <= 65535, 'Puerto local inválido.');
  try {
    const { stdout } = await promisify(execFile)('psql', [
      '-XqAtw', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', dbPort,
      '-U', 'postgres', '-d', dbName, '-c', storageQuery,
    ], {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        PGPASSWORD: process.env.PGPASSWORD,
        PGCONNECT_TIMEOUT: '5',
        PGCLIENTENCODING: 'UTF8',
      },
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch {
    throw new Error('Falló la lectura SQL local de Storage. Verifica PostgreSQL y PGPASSWORD.');
  }
}

export function catalogImagePaths(seed) {
  const references = [
    ...seed.families.flatMap((row) => [row.cover_path, row.cover_thumb_path, row.cover_detail_path]),
    ...seed.variants.flatMap((row) => [row.image_path, row.thumb_path, row.detail_path]),
  ].filter((value) => value !== null);
  const uniquePaths = [...new Set(references)].sort();
  return {
    references: references.length,
    assets: uniquePaths.filter((name) => name.startsWith('assets/')),
    objects: uniquePaths.filter((name) => !name.startsWith('assets/')),
  };
}

function validImageMetadata(name, size, mimeType) {
  return typeof mimeType === 'string' && Number.isSafeInteger(size) && size > 0 && size <= imageLimit
    && mimeType === imageMimes[path.extname(name).toLowerCase()];
}

async function inspectWebpAssets(assets) {
  const manifest = [];
  for (const name of assets) {
    const bytes = await readFile(path.join(repoRoot, name));
    assert(bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF'
      && bytes.toString('ascii', 8, 12) === 'WEBP'
      && bytes.readUInt32LE(4) + 8 === bytes.length, 'Un asset local no tiene cabecera WebP válida.');
    manifest.push([name, bytes.length, sha256(bytes)]);
  }
  return { files: manifest.length, sha256: digest(manifest) };
}

export function inspectMetadata({ buckets, objects }, expected) {
  const catalog = buckets.find(({ id }) => id === catalogBucket);
  const catalogObjects = new Map(objects.filter(({ bucket }) => bucket === catalogBucket)
    .map((object) => [object.name, object]));
  const missing = expected.filter((name) => !catalogObjects.has(name));
  const invalid = expected.filter((name) => {
    const object = catalogObjects.get(name);
    return object && !validImageMetadata(name, object.size, object.mimeType);
  });
  const matches = expected.length - missing.length;
  const catalogPolicyMatches = catalog?.public === true && catalog.sizeLimit === imageLimit
    && JSON.stringify([...(catalog.mimeTypes ?? [])].sort()) === JSON.stringify(['image/jpeg', 'image/png', 'image/webp']);
  return {
    buckets: buckets.map((bucket) => {
      const rows = objects.filter((object) => object.bucket === bucket.id);
      const sized = rows.filter(({ size }) => Number.isSafeInteger(size) && size > 0);
      return {
        id: bucket.id,
        public: bucket.public,
        sizeLimit: bucket.sizeLimit,
        mimeTypes: bucket.mimeTypes,
        objects: rows.length,
        objectsWithoutSize: rows.length - sized.length,
        bytes: sized.reduce((size, row) => size + row.size, 0),
      };
    }),
    objects: objects.length,
    sha256: digest({ buckets, objects }),
    catalog: {
      catalogPolicyMatches,
      expected: expected.length,
      matches,
      missing: missing.length,
      missingSha256: digest(missing),
      invalidMetadata: invalid.length,
      unreferencedObjects: catalogObjects.size - matches,
      complete: catalogPolicyMatches && missing.length === 0 && invalid.length === 0,
    },
  };
}

export async function inspectObjectFiles(root, objects) {
  const files = new Map();
  async function list(directory, relative) {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      const objectPath = relative + entry.name;
      if (entry.isDirectory()) {
        await list(fullPath, objectPath + '/');
      } else {
        assert(entry.isFile(), 'El directorio de blobs contiene entradas que no son archivos regulares.');
        files.set(objectPath, fullPath);
      }
    }
  }
  await list(root, '');

  const manifest = [];
  let missing = 0;
  let sizeMismatch = 0;
  let bytes = 0;
  for (const { bucket, name, size } of objects) {
    const objectPath = bucket + '/' + name;
    const file = files.get(objectPath);
    if (!file) {
      missing += 1;
      continue;
    }
    files.delete(objectPath);
    const hash = createHash('sha256');
    let length = 0;
    for await (const chunk of createReadStream(file)) {
      length += chunk.length;
      hash.update(chunk);
    }
    if (!Number.isSafeInteger(size) || size !== length || length === 0) sizeMismatch += 1;
    bytes += length;
    manifest.push([objectPath, length, hash.digest('hex')]);
  }
  return {
    files: manifest.length,
    bytes,
    missing,
    sizeMismatch,
    extras: files.size,
    sha256: digest(manifest),
    complete: missing === 0 && sizeMismatch === 0 && files.size === 0,
  };
}

export function parsePublicOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Se requiere el origen público de Storage como URL.');
  }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  assert((url.protocol === 'https:' || (isLoopback && url.protocol === 'http:'))
    && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
  'Usa únicamente el origen HTTPS público de Storage o HTTP local, sin credenciales ni rutas.');
  return url.origin;
}

export async function inspectPublicHead(origin, paths) {
  const results = Array(paths.length);
  // Una cola de cuatro solicitudes evita cargar el origen con ráfagas.
  let next = 0;
  const deadline = AbortSignal.timeout(120_000);
  async function check() {
    while (next < paths.length) {
      const index = next++;
      const name = paths[index];
      const encodedName = name.split('/').map(encodeURIComponent).join('/');
      try {
        const result = await fetch(origin + '/storage/v1/object/public/catalog/' + encodedName, {
          method: 'HEAD',
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([deadline, AbortSignal.timeout(8000)]),
        });
        const mimeType = result.headers.get('content-type')?.split(';')[0].trim();
        const size = Number(result.headers.get('content-length'));
        const status = result.status !== 200
          ? String(result.status)
          : validImageMetadata(name, size, mimeType) ? 'ok' : 'invalidMetadata';
        results[index] = [name, status, size, mimeType ?? null, result.headers.get('etag')];
      } catch {
        results[index] = [name, 'fetchError'];
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, check));
  const counts = {};
  for (const [, status] of results) counts[status] = (counts[status] ?? 0) + 1;
  return { checked: results.length, counts, sha256: digest(results), complete: counts.ok === paths.length };
}

async function main() {
  const { values } = parseArgs({ options: {
    'db-name': { type: 'string' },
    'db-port': { type: 'string' },
    'object-files': { type: 'string' },
    'public-origin': { type: 'string' },
    'allow-missing': { type: 'boolean' },
  } });
  const publicOrigin = values['public-origin'];
  assert(publicOrigin === undefined || !['db-name', 'db-port', 'object-files', 'allow-missing']
    .some((option) => values[option] !== undefined), 'Ejecuta HEAD público y censo SQL en comandos separados.');
  const { seed } = await checkPublicSeed();
  const paths = catalogImagePaths(seed);
  const report = {
    schemaVersion: 1,
    seed: {
      version: seed.version,
      sha256: sha256(await readFile(publicSeedFile)),
      explicitImageReferences: paths.references,
      uniqueObjectPaths: paths.objects.length,
      uniqueObjectPathsSha256: digest(paths.objects),
      webpAssets: await inspectWebpAssets(paths.assets),
    },
  };
  if (publicOrigin !== undefined) {
    report.publicHead = await inspectPublicHead(parsePublicOrigin(publicOrigin), paths.objects);
    if (!report.publicHead.complete) process.exitCode = 1;
  } else {
    const metadata = await readStorage(values['db-name'] ?? 'postgres', values['db-port'] ?? '54322');
    report.metadata = inspectMetadata(metadata, paths.objects);
    const catalog = report.metadata.catalog;
    if (!catalog.complete && !(values['allow-missing'] && catalog.catalogPolicyMatches && catalog.invalidMetadata === 0)) {
      process.exitCode = 1;
    }
    if (values['object-files']) {
      report.objectFiles = await inspectObjectFiles(values['object-files'], metadata.objects);
      if (!report.objectFiles.complete) process.exitCode = 1;
    }
  }
  console.log(JSON.stringify(report, null, 2));
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? '')) {
  main().catch((error) => {
    console.error(error.code === 'ENOENT' ? 'Falta un archivo o directorio local del manifiesto.' : error.message);
    process.exitCode = 1;
  });
}

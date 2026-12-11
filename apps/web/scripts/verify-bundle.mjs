import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = (
  await readdir(dist, { recursive: true, withFileTypes: true })
).filter((entry) => entry.isFile());
assert.ok(files.length > 0, 'No hay archivos en dist.');

let javascriptBytes = 0;
let imageJavascriptBytes = 0;
let encoderBytes = 0;
let fontBytes = 0;
const assetManifest = JSON.parse(
  await readFile(new URL('./storefront-assets.json', import.meta.url), 'utf8'),
);
for (const { file, sha256 } of assetManifest) {
  const stem = file.slice(0, file.lastIndexOf('.'));
  const extension = file.slice(file.lastIndexOf('.'));
  const asset = files.find(
    (entry) =>
      entry.name.startsWith(stem + '.') && entry.name.endsWith(extension),
  );
  assert.ok(asset, 'Falta el recurso original: ' + file);
  const bytes = await readFile(join(asset.parentPath, asset.name));
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    sha256,
    'Se modificó la calidad del recurso original: ' + file,
  );
}
const catalogBytes = brotliCompressSync(
  await readFile(join(dist, 'catalog-fallback.json')),
).byteLength;
assert.ok(catalogBytes <= 75_000, 'El catálogo supera 75 KB Brotli.');
const imagingFiles = new Set();
for (const file of files) {
  const path = join(file.parentPath, file.name);
  const name = relative(dist, path);
  const bytes = await readFile(path);
  const content = bytes.toString('utf8');
  if (name.endsWith('.woff2')) fontBytes += bytes.byteLength;

  const imaging =
    /^admin\/imaging\/(?:[\w-]+\.mjs|webp_enc(?:_simd)?\.wasm|LICENSE\.txt)$/u.test(
      name,
    );
  assert.ok(
    imaging || !/\.(?:dart\.js|map|wasm|mjs)$|canvaskit/iu.test(name),
    `Archivo inesperado: ${name}`,
  );
  assert.ok(
    !/sb_secret_[a-zA-Z0-9_-]+|\.supabase\.co\b/.test(content),
    `Configuración sensible en ${name}`,
  );
  for (const [, payload] of content.matchAll(
    /\beyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g,
  )) {
    const decoded = Buffer.from(payload, 'base64url').toString('utf8');
    assert.ok(
      !/"role"\s*:\s*"service_role"/.test(decoded),
      `JWT privilegiado en ${name}`,
    );
  }
  if (imaging) {
    imagingFiles.add(name);
    if (name.endsWith('.mjs'))
      imageJavascriptBytes += gzipSync(bytes).byteLength;
    if (name.endsWith('.wasm')) {
      assert.equal(bytes.readUInt32BE(0), 0x0061736d);
      encoderBytes += bytes.byteLength;
    }
  }
  if (/\.(?:js|mjs|css)$/u.test(name))
    assert.doesNotMatch(
      content,
      /sourceMappingURL\s*=/u,
      `Referencia a source map en ${name}`,
    );
  if (name.endsWith('.js')) javascriptBytes += gzipSync(bytes).byteLength;
  if (!imaging && /\.(?:html|js)$/u.test(name))
    assert.doesNotMatch(content, /admin\/imaging\/|webp_enc(?:_simd)?\.wasm/u);
}
assert.ok(fontBytes <= 120_000, 'Las fuentes WOFF2 superan 120 KB.');
assert.ok(
  javascriptBytes <= 50 * 1024,
  'El JavaScript supera el presupuesto de 50 KiB gzip.',
);

for (const name of [
  'controller.mjs',
  'panel.mjs',
  'editors.mjs',
  'codec.mjs',
  'webp_enc.wasm',
  'webp_enc_simd.wasm',
  'LICENSE.txt',
])
  assert.ok(
    imagingFiles.has('admin/imaging/' + name),
    'Falta el artefacto de imágenes: ' + name,
  );
assert.ok(
  imageJavascriptBytes <= 24 * 1024,
  'El editor de imágenes supera 24 KiB gzip.',
);
assert.ok(
  encoderBytes <= 900 * 1024,
  'El codificador de imágenes supera 900 KiB.',
);

for (const page of ['index.html', 'admin/index.html', '404.html']) {
  const html = await readFile(join(dist, page), 'utf8');
  assert.match(
    html,
    /http-equiv="content-security-policy" content="[^"]*default-src 'self'/i,
    `Falta la CSP en ${page}.`,
  );
  assert.ok(!html.includes('dart.js'), `Runtime Flutter en ${page}.`);
}
const headers = await readFile(join(dist, '_headers'), 'utf8');
assert.match(headers, /Strict-Transport-Security: max-age=31536000/u);
assert.match(headers, /X-Frame-Options: DENY/u);
assert.match(
  headers,
  /Content-Security-Policy(?:-Report-Only)?: default-src 'self';/u,
);
assert.doesNotMatch(headers, /'unsafe-eval'|'unsafe-inline'/u);
const routeConfig = JSON.parse(
  await readFile(join(dist, '_routes.json'), 'utf8'),
);
for (const route of [
  '/api/catalog',
  '/api/coordination',
  '/api/admin/session',
  '/api/admin/dashboard',
  '/api/admin/catalog',
  '/api/admin/images',
  '/api/admin/settings',
  '/admin/imaging/*',
  '/api/quote-file',
  '/api/consent',
  '/media/catalog/*',
  '/producto/*',
  '/sitemap.xml',
  '/plantilla-interna/*',
]) {
  assert.ok(
    routeConfig.include.includes(route),
    `Falta la ruta de Pages Functions ${route}.`,
  );
}
const admin = await readFile(join(dist, 'admin/index.html'), 'utf8');
const adminChunk = /\/[^" ]*AdminAccess[^" ]*\.js/u.exec(admin)?.[0];
assert.ok(adminChunk, 'No se encontró el chunk administrativo.');
for (const file of files.filter(({ name }) => name.endsWith('.html'))) {
  const path = join(file.parentPath, file.name);
  if (relative(dist, path).startsWith('admin/')) continue;
  const html = await readFile(path, 'utf8');
  assert.ok(
    !html.includes(adminChunk),
    `Chunk administrativo en ${relative(dist, path)}.`,
  );
}
console.log(
  `Catálogo Brotli: ${catalogBytes} B (objetivo 40 KB). Fuentes WOFF2: ${fontBytes} B.`,
);
console.log(
  `Artefacto verificado: ${files.length} archivos, ${javascriptBytes} B de JavaScript gzip. Editor aislado: ${imageJavascriptBytes} B JS gzip y ${encoderBytes} B WASM.`,
);

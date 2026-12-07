import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const dist = new URL('../dist/', import.meta.url);
const source = new URL('../public/_headers', import.meta.url);
const mode = process.env.APP_CSP_REPORT_ONLY === '1';
assert.ok(
  !mode || process.env.APP_STAGE === 'preview',
  'Report-Only se reserva para preview.',
);
const variants = new Map([
  ['admin/index.html', '/admin/'],
  ['coordinar/index.html', '/coordinar/'],
  ['revisar/index.html', '/revisar/'],
]);
const compiled = new Map();
const files = await readdir(dist, { recursive: true, withFileTypes: true });
for (const file of files.filter(
  (entry) => entry.isFile() && entry.name.endsWith('.html'),
)) {
  const path = join(file.parentPath, file.name);
  const name = relative(dist.pathname, path);
  const html = await readFile(path, 'utf8');
  const meta =
    /<meta http-equiv="content-security-policy" content="([^"]+)"/iu.exec(
      html,
    )?.[1];
  assert.ok(meta, 'CSP de Astro ausente en ' + name);
  assert.doesNotMatch(meta, /'unsafe-inline'|'unsafe-eval'|\*|,[ ]/u);
  assert.match(meta, /(?:^|;)base-uri 'self';/u);
  assert.match(meta, /(?:^|;)object-src 'none';/u);
  compiled.set(name, meta);
}
const root = compiled.get('index.html');
assert.ok(root);
for (const [path, policy] of compiled)
  assert.ok(
    variants.has(path) || policy === root,
    'CSP con perfil desconocido: ' + path,
  );

function header(meta) {
  assert.ok(meta);
  return (
    meta.trim() +
    " frame-ancestors 'none';" +
    (meta.includes('frame-src ') ? '' : " frame-src 'none';")
  );
}

const original = await readFile(source, 'utf8');
const rules = new Map(
  original
    .trimEnd()
    .split(/\n[ \t]*\n/u)
    .map((block) => {
      const [route, ...values] = block.split('\n');
      return [route, values];
    }),
);
const enforced = 'Content-Security-Policy';
const field = mode ? enforced + '-Report-Only' : enforced;
function append(route, ...headers) {
  rules.set(route, [
    ...(rules.get(route) ?? []),
    ...headers.map((value) => '  ' + value),
  ]);
}
if (mode) append('/*', enforced + ": frame-ancestors 'none'");
append('/*', field + ': ' + header(root));
for (const [file, route] of variants)
  append(route, '! ' + field, field + ': ' + header(compiled.get(file)));
const result =
  Array.from(rules, ([route, values]) => [route, ...values].join('\n')).join(
    '\n\n',
  ) + '\n';
assert.ok(result.split('\n').every((line) => line.length <= 2000));
await writeFile(new URL('_headers', dist), result);
console.log(
  'Cabeceras CSP de ' +
    compiled.size +
    ' páginas en modo ' +
    (mode ? 'Report-Only' : 'bloqueante') +
    '.',
);

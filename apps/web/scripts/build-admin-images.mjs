import { build } from 'esbuild';
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const outdir = 'dist/admin/imaging';
await build({
  entryPoints: {
    controller: 'src/admin/imaging/controller.ts',
    panel: 'src/admin/imaging/panel.ts',
    editors: 'src/admin/imaging/editors.ts',
    codec: 'src/admin/imaging/codec.ts',
  },
  bundle: true,
  splitting: true,
  minify: true,
  platform: 'browser',
  target: 'es2022',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  outdir,
  legalComments: 'none',
});
const source = resolve('node_modules/@jsquash/webp');
for (const name of ['webp_enc.wasm', 'webp_enc_simd.wasm'])
  await copyFile(resolve(source, 'codec/enc', name), resolve(outdir, name));
await copyFile(resolve(source, 'LICENSE'), resolve(outdir, 'LICENSE.txt'));

const assets = await readdir('dist/_astro');
let css = await readFile('src/styles/admin-panel.css', 'utf8');
for (const [token, name] of Object.entries({
  __ADMIN_SANS__: 'montserrat-regular',
  __ADMIN_SEMIBOLD__: 'montserrat-semibold',
  __ADMIN_SERIF__: 'lora-medium',
  __ADMIN_ITALIC__: 'lora-italic',
})) {
  const asset = assets.find(
    (entry) => entry.startsWith(name + '.') && entry.endsWith('.woff2'),
  );
  if (!asset) throw new Error('No se encontró la fuente del panel: ' + name);
  css = css.replaceAll(token, '/_astro/' + asset);
}
await writeFile('dist/admin/panel.css', css);
await copyFile(
  'src/assets/storefront/hero-760.webp',
  'dist/admin/panel-hero.webp',
);

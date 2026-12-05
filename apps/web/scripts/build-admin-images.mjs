import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const outdir = 'dist/admin/imaging';
await build({
  entryPoints: {
    controller: 'src/admin/imaging/controller.ts',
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

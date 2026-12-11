import { serveAdminAssets } from './admin-assets';
import AxeBuilder from '@axe-core/playwright';
import decodeWebp, { init as initWebp } from '@jsquash/webp/decode.js';
import { expect, test } from '@playwright/test';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { onRequestGet, onRequestPost } from '../../functions/api/admin/images';
import { inspectImage } from '../../src/lib/imaging/inspect';

const mockSupabase = 'https://clvxfpvkufuixfraqwil.supabase.co';
const imageRoute = '/api/admin/images';
const imagingPath = '/admin/imaging/';
const examples = new URL('../fixtures/imaging/', import.meta.url);
const assets = new URL('../../dist/admin/imaging/', import.meta.url);

async function harness() {
  const previous = globalThis.fetch;
  const stored = new Map<string, Uint8Array<ArrayBuffer>>();
  let version = 1;
  let detail: string | null = null;
  let thumbnail: string | null = null;
  globalThis.fetch = async (input, init) => {
    const uri = new URL(String(input));
    if (uri.origin !== mockSupabase) return previous(input, init);
    if (uri.pathname === '/auth/v1/user')
      return Response.json({
        email: 'admin@example.invalid',
        factors: [
          {
            id: '123e4567-e89b-42d3-a456-426614174000',
            factor_type: 'totp',
            status: 'verified',
          },
        ],
      });
    if (uri.pathname.endsWith('/can_admin_write')) return Response.json(true);
    if (uri.pathname.endsWith('/admin_get_catalog_image_v1'))
      return Response.json({
        version,
        family: 'cinta',
        variant: null,
        name: 'Cinta',
        detail,
        thumbnail,
      });
    if (uri.pathname.endsWith('/admin_catalog_image_batch_v1'))
      return Response.json(true);
    if (uri.pathname.endsWith('/admin_set_catalog_images_v1')) {
      const request = JSON.parse(String(init?.body));
      if (request.expected_version !== version)
        return Response.json({ code: '40001' }, { status: 409 });
      detail = 'admin-images/v1/' + request.batch_id + '/detail.webp';
      thumbnail = 'admin-images/v1/' + request.batch_id + '/thumb.webp';
      return Response.json(++version);
    }
    if (
      uri.pathname.startsWith('/storage/v1/object/catalog/') &&
      init?.body instanceof Blob
    ) {
      expect(init.body.type).toBe('image/webp');
      const headers = new Headers(init.headers);
      expect(headers.get('x-upsert')).toBe('false');
      expect(headers.get('cache-control')).toBe('max-age=31536000');
      stored.set(
        uri.pathname.slice('/storage/v1/object/catalog/'.length),
        new Uint8Array(await init.body.arrayBuffer()),
      );
      return Response.json({}, { status: 201 });
    }
    throw new Error('Ruta de prueba inesperada.');
  };
  const jwt =
    'fixture.' +
    Buffer.from(
      JSON.stringify({
        aal: 'aal2',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url') +
    '.fixture';
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url!, 'http://' + incoming.headers.host);
      if (await serveAdminAssets(url.pathname, outgoing)) return;
      if (url.pathname.startsWith(imagingPath)) {
        const resource = url.pathname.slice(imagingPath.length);
        if (!/^[\w-]+\.(?:mjs|wasm)$/u.test(resource)) {
          outgoing.writeHead(404).end();
          return;
        }
        const bytes = await readFile(new URL(resource, assets));
        outgoing
          .writeHead(200, {
            'Content-Type': resource.endsWith('.wasm')
              ? 'application/wasm'
              : 'text/javascript',
          })
          .end(bytes);
        return;
      }
      if (url.pathname.startsWith('/media/catalog/')) {
        const bytes = stored.get(url.pathname.slice('/media/catalog/'.length));
        if (!bytes) {
          outgoing.writeHead(404).end();
          return;
        }
        outgoing.writeHead(200, { 'Content-Type': 'image/webp' }).end(bytes);
        return;
      }
      if (url.pathname !== imageRoute) {
        outgoing.writeHead(404).end();
        return;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers))
        if (typeof value === 'string') headers.set(name, value);
      headers.set('cookie', 'exp-admin=' + jwt);
      const method = incoming.method ?? 'GET';
      const opts = {
        method,
        headers,
        ...(method === 'POST'
          ? {
              body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>,
              duplex: 'half',
            }
          : {}),
      };
      const result = await (method === 'POST' ? onRequestPost : onRequestGet)({
        request: new Request(url, opts),
        env: {
          CATALOG_SUPABASE_URL: mockSupabase,
          CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
          CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
        },
        waitUntil() {},
      });
      outgoing
        .writeHead(result.status, Object.fromEntries(result.headers))
        .end(await result.text());
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Falta la instancia local de imágenes.');
  return {
    origin: 'http://127.0.0.1:' + address.port,
    images: () => ({
      detail: stored.get(detail!),
      thumbnail: stored.get(thumbnail!),
    }),
    close: () => {
      server.close();
      globalThis.fetch = previous;
    },
  };
}

test('PNG conserva transparencia, los derivados son WebP y el encoder no carga antes de necesitarlo @e2e', async ({
  page,
}) => {
  const server = await harness();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  try {
    await page.goto(server.origin + imageRoute + '?family=cinta');
    expect(requests.some((url) => url.endsWith('.wasm'))).toBe(false);
    const native = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const canvas = document.createElement('canvas');
          canvas.toBlob(
            (blob) => resolve(blob?.type === 'image/webp'),
            'image/webp',
          );
        }),
    );
    await page
      .getByLabel('Seleccionar imagen')
      .setInputFiles(new URL('transparencia.png', examples).pathname);
    await page.getByRole('button', { name: 'Guardar imagen' }).click();
    await expect(page.getByRole('alert')).toHaveText('Imagen guardada.');
    expect(requests.some((url) => url.endsWith('.wasm'))).toBe(!native);
    const files = server.images();
    expect(inspectImage(files.detail!, 'image/webp')).toEqual({
      width: 640,
      height: 320,
    });
    expect(inspectImage(files.thumbnail!, 'image/webp')).toEqual({
      width: 480,
      height: 240,
    });
    await expect(
      page.getByRole('img', { name: 'Imagen guardada de Cinta' }),
    ).toHaveJSProperty('naturalWidth', 640);
    // Check the saved bytes independently of the browser's preview canvas.
    const decoder = new URL(
      './codec/dec/webp_dec.wasm',
      import.meta.resolve('@jsquash/webp/decode.js'),
    );
    await initWebp({ wasmBinary: await readFile(decoder) });
    for (const bytes of [files.detail!, files.thumbnail!]) {
      const { data, width, height } = await decodeWebp(bytes.buffer);
      const center =
        (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
      expect([data[3], data[center + 3]]).toEqual([0, 255]);
    }
    await page
      .getByLabel('Seleccionar imagen')
      .setInputFiles(new URL('derivado.webp', examples).pathname);
    const upload = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().includes(imageRoute),
    );
    await page.getByRole('button', { name: 'Guardar imagen' }).click();
    expect((await upload).status()).toBe(200);
    expect(inspectImage(server.images().thumbnail!, 'image/webp')).toEqual({
      width: 256,
      height: 128,
    });
  } finally {
    server.close();
  }
});

test('una foto grande conserva proporción, color y transparencia al reducirse @e2e', async ({
  page,
}) => {
  const server = await harness();
  try {
    await page.goto(server.origin + imageRoute + '?family=cinta');
    const source = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 4000;
      canvas.height = 2000;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#ef2020';
      context.fillRect(1000, 500, 2000, 1000);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((value) => resolve(value!), 'image/png'),
      );
      return [...new Uint8Array(await blob.arrayBuffer())];
    });
    await page.getByLabel('Seleccionar imagen').setInputFiles({
      name: 'foto-grande.png',
      mimeType: 'image/png',
      buffer: Buffer.from(source),
    });
    await page.getByRole('button', { name: 'Guardar imagen' }).click();
    await expect(page.getByRole('alert')).toHaveText('Imagen guardada.');
    const files = server.images();
    const decoder = new URL(
      './codec/dec/webp_dec.wasm',
      import.meta.resolve('@jsquash/webp/decode.js'),
    );
    await initWebp({ wasmBinary: await readFile(decoder) });
    for (const [bytes, expectedWidth] of [
      [files.detail!, 1200],
      [files.thumbnail!, 480],
    ] as const) {
      const { data, width, height } = await decodeWebp(bytes.buffer);
      expect({ width, height }).toEqual({
        width: expectedWidth,
        height: expectedWidth / 2,
      });
      const center =
        (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
      expect([data[3], data[center + 3]]).toEqual([0, 255]);
      expect(data[center]).toBeGreaterThan(200);
      expect(data[center + 1]).toBeLessThan(80);
    }
  } finally {
    server.close();
  }
});

test('corrige EXIF y usa WASM si toBlob devuelve PNG en vez de WebP @e2e', async ({
  page,
}) => {
  const server = await harness();
  try {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        return original.call(
          this,
          callback,
          type === 'image/webp' ? 'image/png' : type,
          quality,
        );
      };
    });
    const wasm = page.waitForResponse((response) =>
      response.url().endsWith('.wasm'),
    );
    await page.goto(server.origin + imageRoute + '?family=cinta');
    await page
      .getByLabel('Seleccionar imagen')
      .setInputFiles(new URL('orientacion.jpg', examples).pathname);
    await page.getByRole('button', { name: 'Guardar imagen' }).click();
    expect((await wasm).status()).toBe(200);
    await expect(page.getByRole('alert')).toHaveText('Imagen guardada.');
    const files = server.images();
    expect(inspectImage(files.detail!, 'image/webp')).toEqual({
      width: 400,
      height: 800,
    });
    expect(inspectImage(files.thumbnail!, 'image/webp')).toEqual({
      width: 240,
      height: 480,
    });
  } finally {
    server.close();
  }
});

test('subida y mantenimiento pasan axe @a11y', async ({ page }) => {
  const server = await harness();
  try {
    for (const query of ['?family=cinta', '']) {
      await page.goto(server.origin + imageRoute + query);
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
  } finally {
    server.close();
  }
});

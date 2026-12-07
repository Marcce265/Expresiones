import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import {
  detailEdge,
  fitImage,
  inspectImage,
  maxImageBytes,
  thumbnailEdge,
} from '../../src/lib/imaging/inspect';
import {
  objectPattern,
  pruneImages,
  readImagePair,
  replaceImages,
} from '../../functions/admin/image-upload';
import { onRequestGet, onRequestPost } from '../../functions/api/admin/images';
import type { CatalogContext } from '../../functions/catalog-runtime';
import { authorizeAdmin } from '../../functions/api/admin/session';
import { onRequestGet as asset } from '../../functions/admin/imaging/[[asset]]';

vi.mock('../../functions/api/admin/session');

const examples = new URL('../fixtures/imaging/', import.meta.url);
const image = (name: string) =>
  new Uint8Array(readFileSync(new URL(name, examples)));
const webp = image('derivado.webp');
const png = image('transparencia.png');
const jpg = image('orientacion.jpg');
const demo = 'https://expresiones-astro-staging.pages.dev';
const endpoint = '/api/admin/images';
const current = {
  version: 42,
  family: 'cinta',
  variant: null,
  name: 'Cinta <rosa>',
  detail: 'legacy/rosa.webp',
  thumbnail: 'legacy/rosa-thumb.webp',
};

function pair(thumb = webp, detail = webp) {
  const bytes = new Uint8Array(4 + thumb.length + detail.length);
  new DataView(bytes.buffer).setUint32(0, thumb.length);
  bytes.set(thumb, 4);
  bytes.set(detail, 4 + thumb.length);
  return bytes;
}

function request(
  body?: BodyInit,
  headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
  },
  url = demo + endpoint,
) {
  return new Request(
    url,
    body ? { method: 'POST', body, headers } : { headers },
  );
}

function change(bytes: Uint8Array, operation: (view: DataView) => void) {
  const copy = Uint8Array.from(bytes);
  operation(new DataView(copy.buffer));
  return copy;
}

test('lee dimensiones de PNG, JPEG con EXIF y WebP', () => {
  expect(inspectImage(png, 'image/png')).toEqual({ width: 640, height: 320 });
  expect(inspectImage(jpg, 'image/jpeg')).toEqual({ width: 800, height: 400 });
  expect(inspectImage(webp, 'image/webp')).toEqual({ width: 256, height: 128 });
  expect(fitImage({ width: 480, height: 240 }, detailEdge)).toEqual({
    width: 480,
    height: 240,
  });
  expect(fitImage({ width: 1000, height: 1 }, thumbnailEdge)).toEqual({
    width: 480,
    height: 1,
  });
});
test('rechaza MIME falso, HTML, ejecutables renombrados, truncados y archivos inválidos', () => {
  for (const [file, mime] of [
    [new Uint8Array(), 'image/webp'],
    [new Uint8Array(maxImageBytes + 1), 'image/png'],
    [png, 'image/jpeg'],
    [jpg, 'image/png'],
    [webp, 'image/svg+xml'],
    [
      new TextEncoder().encode('<html><title>Fake</title></html>'),
      'image/webp',
    ],
    [new Uint8Array([77, 90, 0, 0, 0, 0, 0, 0]), 'image/jpeg'],
    [png.slice(0, -8), 'image/png'],
    [jpg.slice(0, -3), 'image/jpeg'],
    [webp.slice(0, -1), 'image/webp'],
    [change(png, (data) => data.setUint32(16, 0)), 'image/png'],
    [change(png, (data) => data.setUint32(16, 8001)), 'image/png'],
    [
      change(png, (data) => {
        data.setUint32(16, 7000);
        data.setUint32(20, 7000);
      }),
      'image/png',
    ],
    [webp, 'image/x-webp'],
  ] as const)
    expect(() => inspectImage(file, mime)).toThrow();
  expect(() => inspectImage(png, 'image/png', 480)).toThrow(/dimensiones/u);
});

test('el POST exige los dos WebP completos con tamaño y proporciones autorizadas', async () => {
  const bytes = pair();
  const upload = await readImagePair(request(bytes));
  expect(upload.detail.type).toBe('image/webp');
  expect(upload.thumbnail.size).toBe(webp.length);
  await expect(
    readImagePair(request(bytes, { 'Content-Type': 'text/html' })),
  ).rejects.toMatchObject({ status: 415 });
  await expect(readImagePair(request())).rejects.toMatchObject({ status: 415 });
  await expect(
    readImagePair(
      request(bytes, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.length + 1),
      }),
    ),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    readImagePair(
      request(bytes, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.length - 1),
      }),
    ),
  ).rejects.toMatchObject({ status: 413 });
  await expect(
    readImagePair(
      request(bytes, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(2 * maxImageBytes + 5),
      }),
    ),
  ).rejects.toMatchObject({ status: 413 });
  await expect(
    readImagePair(request(pair(new Uint8Array(), webp))),
  ).rejects.toMatchObject({ status: 413 });
  await expect(readImagePair(request(pair(webp, png)))).rejects.toMatchObject({
    status: 422,
  });
});

const target = { family: 'cinta', version: 42 };

function transactions(
  options: {
    uploads?: number[];
    commit?: number;
    alreadyCommitted?: boolean;
    lost?: boolean;
  } = {},
) {
  let paths: string[] = [];
  const codes = [...(options.uploads ?? [])];
  const upload = vi.fn(async (path: string) => {
    paths.push(path);
    return new Response(null, { status: codes.shift() ?? 201 });
  });
  const remove = vi.fn(async () => Response.json([]));
  const rpc = vi.fn(async (name: string, body: Record<string, unknown>) => {
    if (name === 'admin_catalog_image_batch_v1')
      return Response.json(
        body['operation'] === 'start' || !options.alreadyCommitted,
      );
    if (name === 'admin_set_catalog_images_v1') {
      if (options.lost) throw new Error('respuesta perdida');
      return options.commit !== undefined
        ? Response.json(
            { code: options.commit === 409 ? '40001' : 'error' },
            { status: options.commit },
          )
        : Response.json(43);
    }
    return Response.json({ detail: paths[0], thumbnail: paths[1] });
  });
  const diff = () => {
    paths = [];
  };
  return { rpc, storage: { upload, remove }, diff };
}

test('sube derivados con nombres inmutables y guarda referencias una vez', async () => {
  const mock = transactions();
  const images = await readImagePair(request(pair()));
  const first = await replaceImages(mock.rpc, mock.storage, target, images);
  expect(first.detail).toMatch(objectPattern);
  expect(first.thumbnail).toMatch(objectPattern);
  expect(first.detail.replace('detail', 'thumb')).toBe(first.thumbnail);
  expect(mock.storage.upload).toHaveBeenCalledWith(first.detail, images.detail);
  expect(mock.rpc).toHaveBeenCalledWith(
    'admin_set_catalog_images_v1',
    expect.objectContaining({ expected_version: 42, variant_slug: null }),
  );
  expect(mock.storage.remove).not.toHaveBeenCalled();
  mock.diff();
  const retry = await replaceImages(
    mock.rpc,
    mock.storage,
    { ...target, variant: 'rosa' },
    images,
  );
  expect(retry.detail).not.toBe(first.detail);
  expect(mock.rpc).toHaveBeenCalledWith(
    'admin_set_catalog_images_v1',
    expect.objectContaining({ variant_slug: 'rosa' }),
  );
});

test.each([
  [{ uploads: [201, 500] }, 502],
  [{ uploads: [507] }, 507],
  [{ commit: 422 }, 502],
  [{ commit: 409 }, 409],
] as const)(
  'compensa fallos de Storage o BD mientras conserva las fotos anteriores',
  async (options, status) => {
    const mock = transactions(
      'uploads' in options ? { uploads: [...options.uploads] } : options,
    );
    const images = await readImagePair(request(pair()));
    await expect(
      replaceImages(mock.rpc, mock.storage, target, images),
    ).rejects.toMatchObject({ status });
    const removed =
      (mock.storage.remove.mock.calls as unknown as [string[]][])[0]?.[0] ?? [];
    expect(removed).toHaveLength(2);
    expect(removed.every((item) => objectPattern.test(item))).toBe(true);
    expect(mock.rpc).toHaveBeenCalledWith(
      'admin_catalog_image_batch_v1',
      expect.objectContaining({ operation: 'cancel' }),
    );
  },
);

test('una respuesta perdida tras commit conserva la pareja confirmada', async () => {
  const mock = transactions({ alreadyCommitted: true, lost: true });
  const images = await readImagePair(request(pair()));
  expect(
    await replaceImages(mock.rpc, mock.storage, target, images),
  ).toMatchObject({ detail: expect.stringMatching(objectPattern) });
  expect(mock.storage.remove).not.toHaveBeenCalled();
});

test('limpieza solo admite parejas administradas y conserva los archivos con referencia', async () => {
  const mock = transactions();
  const item =
    'admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/detail.webp';
  expect(await pruneImages(async () => Response.json([]), mock.storage)).toBe(
    0,
  );
  await expect(
    pruneImages(async () => Response.json(['legacy/cover.webp']), mock.storage),
  ).rejects.toMatchObject({ status: 503 });
  await expect(
    pruneImages(async () => new Response(null, { status: 503 }), mock.storage),
  ).rejects.toMatchObject({ status: 503 });
  expect(mock.storage.remove).not.toHaveBeenCalled();
  mock.storage.remove.mockImplementationOnce(async () =>
    Response.json([{ name: item }]),
  );
  expect(
    await pruneImages(async () => Response.json([item]), mock.storage),
  ).toBe(1);
});

function route(
  query = '',
  body?: BodyInit,
  type = 'application/octet-stream',
  origin = demo,
  env: CatalogContext['env'] = {},
) {
  const ctx = {
    request: request(
      body,
      { 'Content-Type': type, Origin: origin },
      demo + endpoint + query,
    ),
    env,
    waitUntil() {},
  };
  return body ? onRequestPost(ctx) : onRequestGet(ctx);
}

test('la vista solo habilita la carga de la imagen al pasar AAL2', async () => {
  vi.mocked(authorizeAdmin).mockResolvedValueOnce({ status: 403, cookies: [] });
  expect((await route('?family=cinta')).status).toBe(403);
  expect(
    (
      await route(
        '?family=cinta&version=42',
        pair(),
        'application/octet-stream',
        'https://externo.invalid',
      )
    ).status,
  ).toBe(403);
  const mock = transactions();
  vi.mocked(authorizeAdmin).mockResolvedValue({
    cookies: [],
    storage: mock.storage,
    rpc: async (name, body) =>
      name === 'admin_get_catalog_image_v1'
        ? Response.json(current)
        : mock.rpc(name, body),
  });
  const response = await route('?family=cinta');
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Security-Policy')).toContain(
    "'wasm-unsafe-eval'",
  );
  expect(await response.text()).toContain('/media/catalog/legacy/rosa.webp');
  expect((await route('?family=..')).status).toBe(400);
  expect((await route('?family=cinta', pair())).status).toBe(400);
  expect((await route('?family=cinta&version=42', pair())).status).toBe(200);
  expect(
    (
      await route(
        '?operation=clean',
        'confirm=no',
        'application/x-www-form-urlencoded',
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await route(
        '?operation=clean',
        'confirm=limpiar',
        'application/x-www-form-urlencoded',
      )
    ).status,
  ).toBe(503);
  expect((await route()).status).toBe(200);
  expect(
    (
      await asset({
        request: new Request(
          'https://preview.expresiones-astro-staging.pages.dev/admin/imaging/webp_enc.wasm',
        ),
        next: async () => new Response(null),
      })
    ).status,
  ).toBe(403);
});

test('comprueba segmentos internos antes de decodificar formatos truncados o animados', () => {
  const index = (data: Uint8Array, tag: string) =>
    Buffer.from(data).indexOf(tag, 'latin1');
  const chunk = (tag: string) => Buffer.from(tag, 'latin1').readUInt32BE();
  const pngData = index(png, 'IDAT');
  expect(pngData).toBeGreaterThan(0);
  for (const invalid of [
    change(png, (view) => view.setUint32(pngData - 4, png.length)),
    change(png, (view) => view.setUint32(pngData, chunk('acTL'))),
    change(png, (view) => view.setUint32(pngData, chunk('tEXt'))),
  ])
    expect(() => inspectImage(invalid, 'image/png')).toThrow(/dañado/u);

  const frame = index(jpg, '\xff\xc0');
  const scan = index(jpg, '\xff\xda');
  expect(frame).toBeGreaterThan(0);
  expect(scan).toBeGreaterThan(frame);
  for (const invalid of [
    change(jpg, (view) => view.setUint8(2, 0)),
    change(jpg, (view) => view.setUint16(4, 1)),
    change(jpg, (view) => view.setUint16(frame + 2, 4)),
    change(jpg, (view) => view.setUint16(scan + 2, 2)),
    change(jpg, (view) => {
      for (let i = 2; i < view.byteLength - 1; i++) view.setUint8(i, 0xff);
    }),
  ])
    expect(() => inspectImage(invalid, 'image/jpeg')).toThrow(/dañado/u);

  const lossy = index(webp, 'VP8 ');
  const extended = index(webp, 'VP8X');
  expect(lossy).toBeGreaterThan(0);
  expect(extended).toBeGreaterThan(0);
  for (const invalid of [
    change(webp, (view) => view.setUint32(lossy + 4, 10000000, true)),
    change(webp, (view) => view.setUint32(lossy, chunk('ANIM'))),
    change(webp, (view) => view.setUint8(extended + 8, 2)),
    change(webp, (view) => view.setUint16(extended + 12, 1, true)),
    change(webp, (view) => view.setUint8(lossy + 8, 1)),
  ])
    expect(() => inspectImage(invalid, 'image/webp')).toThrow(/dañado/u);
});

test('acepta WebP lossless y rechaza cabeceras y proporciones incompatibles', async () => {
  const lossless = image('sin-perdida.webp');
  expect(inspectImage(lossless, 'image/webp')).toEqual({
    width: 16,
    height: 16,
  });
  const at = Buffer.from(lossless).indexOf('VP8L');
  expect(at).toBeGreaterThan(0);
  for (const invalid of [
    change(lossless, (view) => view.setUint8(at + 8, 0)),
    change(lossless, (view) => view.setUint8(at + 12, 255)),
    change(lossless, (view) => view.setUint32(at + 4, 5, true)),
  ])
    expect(() => inspectImage(invalid, 'image/webp')).toThrow(/dañado/u);
  await expect(readImagePair(request(pair(lossless, webp)))).rejects.toThrow(
    'proporciones distintas',
  );
});

test('fallo de reserva, confirmación y limpieza responden sin borrar archivos en uso', async () => {
  const mock = transactions();
  const payload = await readImagePair(request(pair()));
  const no = vi.fn(async () => Response.json(false));
  await expect(
    replaceImages(no, mock.storage, target, payload),
  ).rejects.toMatchObject({ status: 503 });
  expect(mock.storage.upload).not.toHaveBeenCalled();
  const uncertain = transactions({ alreadyCommitted: true, lost: true });
  uncertain.rpc
    .mockImplementationOnce(async () => Response.json(true))
    .mockRejectedValueOnce(new Error('interrupción'))
    .mockResolvedValueOnce(Response.json(false))
    .mockResolvedValueOnce(new Response(null, { status: 500 }));
  await expect(
    replaceImages(uncertain.rpc, uncertain.storage, target, payload),
  ).rejects.toThrow('interrupción');
  expect(uncertain.storage.remove).not.toHaveBeenCalled();
  const full = transactions({ uploads: [507], alreadyCommitted: true });
  await expect(
    replaceImages(full.rpc, full.storage, target, payload),
  ).rejects.toMatchObject({ status: 507 });
  const path =
    'admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/detail.webp';
  mock.storage.remove
    .mockResolvedValueOnce(Response.json([], { status: 502 }))
    .mockResolvedValueOnce(Response.json({}));
  await expect(
    pruneImages(async () => Response.json([path]), mock.storage),
  ).rejects.toMatchObject({ status: 502 });
  await expect(
    pruneImages(async () => Response.json([path]), mock.storage),
  ).rejects.toMatchObject({ status: 502 });
});

test('muestra imagen de variante y ejecuta solo la limpieza confirmada', async () => {
  const mock = transactions();
  const old = {
    ...current,
    variant: 'marfil',
    detail: 'assets/images/example.webp',
  };
  const reply = vi.fn(async () => Response.json(old));
  vi.mocked(authorizeAdmin).mockResolvedValue({
    cookies: [],
    rpc: reply,
    storage: mock.storage,
  });
  const result = await route('?family=cinta&variant=marfil&saved=1');
  const markup = await result.text();
  expect(markup).toContain('Imagen guardada.');
  expect(markup).toContain('/assets/images/example.webp');
  expect(markup).toContain('Imagen de variante');
  reply.mockResolvedValueOnce(
    Response.json({ ...old, detail: 'https://externo.invalid/example.webp' }),
  );
  expect(await (await route('?family=cinta')).text()).toContain(
    'aún no tiene imagen',
  );
  reply.mockResolvedValueOnce(Response.json(null));
  expect((await route('?family=cinta')).status).toBe(404);
  reply.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await route('?family=cinta')).status).toBe(503);
  reply.mockRejectedValueOnce(new Error('offline'));
  expect((await route('?family=cinta')).status).toBe(503);
  expect((await route('?operation=clean', 'no', 'text/plain')).status).toBe(
    400,
  );
  expect(
    (
      await route(
        '?operation=clean',
        'a'.repeat(257),
        'application/x-www-form-urlencoded',
      )
    ).status,
  ).toBe(400);
  const path =
    'admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/thumb.webp';
  for (const count of [0, 1, 2]) {
    reply.mockResolvedValueOnce(Response.json(count ? [path] : []));
    if (count)
      mock.storage.remove.mockResolvedValueOnce(
        Response.json(Array.from({ length: count }, () => ({ name: path }))),
      );
    const clean = await route(
      '?operation=clean',
      'confirm=limpiar',
      'application/x-www-form-urlencoded',
    );
    expect(clean.status).toBe(200);
    expect(await clean.text()).toContain(
      count === 1 ? 'Se retiró 1 archivo.' : `Se retiraron ${count} archivos.`,
    );
  }
  vi.mocked(authorizeAdmin).mockResolvedValueOnce({ cookies: [], status: 503 });
  expect((await route('?family=cinta')).status).toBe(503);
  const allowed = new Request(demo + '/admin/imaging/controller.mjs');
  expect(
    await (
      await asset({
        request: allowed,
        next: async () => new Response('prueba'),
      })
    ).text(),
  ).toBe('prueba');
});

test('pausa nuevas cargas a petición del operador y permite la limpieza', async () => {
  const mock = transactions();
  const rpc = vi.fn(async () => Response.json([]));
  vi.mocked(authorizeAdmin).mockResolvedValue({
    rpc,
    storage: mock.storage,
    cookies: [],
  });
  const paused = { CATALOG_PAUSE_UPLOADS: '1' };
  const response = await route(
    '?family=cinta&version=42',
    pair(),
    'application/octet-stream',
    demo,
    paused,
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    message:
      'Las subidas están pausadas para proteger el espacio del catálogo.',
  });
  expect(rpc).not.toHaveBeenCalled();
  expect(mock.storage.upload).not.toHaveBeenCalled();
  const cleanup = await route(
    '?operation=clean',
    'confirm=limpiar',
    'application/x-www-form-urlencoded',
    demo,
    paused,
  );
  expect(cleanup.status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('admin_prune_catalog_images_v1', {});
});

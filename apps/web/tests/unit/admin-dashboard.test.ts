import { readFile } from 'node:fs/promises';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  onRequestGet,
  onRequestPost,
} from '../../functions/api/admin/dashboard';

const { authorize } = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock('../../functions/api/admin/session', () => ({
  authorizeAdmin: authorize,
}));
const url = 'https://example.invalid/api/admin/dashboard';
const copy = {
  description: 'Tablero',
  eyebrow: 'Portada',
  title: 'Título',
  subtitle: 'Materiales',
};
const snapshot = {
  version: 18,
  productCount: 34,
  email: 'fixture@example.invalid',
  cover: { ...copy, image: 'fotos/la portada.webp' },
};
const rpc = vi.fn();
const upload = vi.fn();
const remove = vi.fn();
const webp = await readFile(
  new URL('../fixtures/imaging/derivado.webp', import.meta.url),
);
const image = () => new Blob([new Uint8Array(webp)], { type: 'image/webp' });

function request(body?: FormData, requestOrigin = new URL(url).origin) {
  return {
    request: new Request(url, {
      method: body ? 'POST' : 'GET',
      ...(body ? { body } : {}),
      headers: { Origin: requestOrigin },
    }),
    env: {},
    waitUntil() {},
  };
}

function pageRequest(query = 'view=panel', headers: HeadersInit = {}) {
  return {
    ...request(),
    request: new Request(url + '?' + query, { headers }),
  };
}

function form(file?: Blob) {
  const data = new FormData();
  data.set('version', '17');
  for (const [key, value] of Object.entries(copy)) data.set(key, value);
  if (file) data.set('image', file, 'fixture.webp');
  return data;
}

beforeEach(() => {
  authorize.mockReset().mockResolvedValue({
    rpc,
    cookies: ['local=renewed'],
    storage: { upload, remove },
  });
  rpc
    .mockReset()
    .mockImplementation(async (name) =>
      Response.json(name === 'admin_get_dashboard_v1' ? snapshot : true),
    );
  upload.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  remove.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
});

it('exige sesión y origen local y excluye el tablero de la caché', async () => {
  authorize.mockResolvedValueOnce({ status: 403, cookies: [] });
  expect((await onRequestGet(request())).status).toBe(403);
  expect(
    (await onRequestPost(request(form(), 'https://other.invalid'))).status,
  ).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
  const response = await onRequestGet(request());
  expect(response.headers.get('Cache-Control')).toBe('no-store, private');
  expect(response.headers.get('Set-Cookie')).toBe('local=renewed');
  expect(await response.json()).toMatchObject({
    cover: { image: '/media/catalog/fotos/la%20portada.webp' },
  });
});

it('publica texto sin modificar ni subir la imagen y rechaza imágenes que no sean WebP', async () => {
  expect(
    (
      await onRequestPost(
        request(form(new Blob(['png'], { type: 'image/png' }))),
      )
    ).status,
  ).toBe(415);
  expect(
    (
      await onRequestPost(
        request(form(new Blob(['webp inválido'], { type: 'image/webp' }))),
      )
    ).status,
  ).toBe(422);
  expect((await onRequestPost(request(form()))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('admin_save_cover_v1', {
    expected_version: 17,
    copy,
    batch_id: null,
  });
  expect(upload).not.toHaveBeenCalled();
});

it('publica un WebP inmutable y revierte una subida si la revisión ya cambió', async () => {
  rpc.mockImplementationOnce(async () => Response.json(true));
  rpc.mockImplementationOnce(async () =>
    Response.json({ code: '40001' }, { status: 409 }),
  );
  const response = await onRequestPost(request(form(image())));
  expect(response.status).toBe(409);
  const path = upload.mock.calls[0]?.[0];
  expect(path).toMatch(/^admin-images\/v1\/\d{13}-[0-9a-f-]+\/detail\.webp$/u);
  expect(upload.mock.calls[0]?.[1]).toMatchObject({
    type: 'image/webp',
    size: webp.length,
  });
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    'admin_catalog_image_batch_v1',
    'admin_save_cover_v1',
    'admin_catalog_image_batch_v1',
  ]);
  expect(remove).toHaveBeenCalledWith([path]);
});

it('recupera una confirmación ambigua sin retirar la imagen publicada', async () => {
  rpc.mockImplementation(async (name, { operation } = {}) => {
    if (name === 'admin_catalog_image_batch_v1')
      return Response.json(operation === 'start');
    if (name === 'admin_save_cover_v1') throw new Error('respuesta perdida');
    return Response.json({
      ...snapshot,
      cover: { ...snapshot.cover, image: upload.mock.calls[0]?.[0] },
    });
  });
  const response = await onRequestPost(request(form(image())));
  expect(response.status).toBe(200);
  expect(remove).not.toHaveBeenCalled();
  expect(await response.json()).toMatchObject({
    cover: { image: '/media/catalog/' + upload.mock.calls[0]?.[0] },
  });
});

it('protege el HTML, muestra el resultado y escapa la portada y la cuenta', async () => {
  authorize.mockResolvedValueOnce({ status: 401, cookies: ['local=expired'] });
  const redirect = await onRequestGet(pageRequest());
  expect(redirect.status).toBe(303);
  expect(redirect.headers.get('Location')).toBe('/admin/');
  expect(redirect.headers.get('Set-Cookie')).toBe('local=expired');
  expect(
    (
      await onRequestGet(
        pageRequest('view=panel', { 'sec-fetch-site': 'cross-site' }),
      )
    ).status,
  ).toBe(403);
  rpc.mockResolvedValueOnce(
    Response.json({
      ...snapshot,
      productCount: 1,
      cover: {
        title: '<img src=external>',
        image: 'assets/images/catalog_hero.jpg',
      },
    }),
  );
  const response = await onRequestGet(
    pageRequest('view=panel&saved=1&edit=cover'),
  );
  const html = await response.text();
  expect(response.headers.get('Content-Security-Policy')).toContain(
    "frame-ancestors 'none'",
  );
  expect(html).toContain('1 producto.');
  expect(html).toContain('Portada actualizada.');
  expect(html).toContain('data-show');
  expect(html).toContain('/admin/panel-hero.webp');
  expect(html).toContain('&lt;img src=external&gt;');
  expect(html).not.toContain('<img src=external>');
  const plain = await (await onRequestGet(pageRequest())).text();
  expect(plain).toContain('/media/catalog/fotos/la%20portada.webp');
  expect(plain).toContain('34 productos.');
});

it('informa una interrupción temporal sin entregar un documento incompleto', async () => {
  authorize.mockResolvedValueOnce({ status: 503, cookies: [] });
  const unavailable = await onRequestGet(request());
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({
    message: 'No se pudo conectar con el panel. Inténtalo otra vez.',
  });
  rpc.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await onRequestGet(request())).status).toBe(503);
});

it('valida el cuerpo, la revisión y la pausa de subidas antes de escribir', async () => {
  const { request: raw, ...context } = request(form());
  const headers = new Headers(raw.headers);
  headers.set('Content-Length', String(9 * 1024 * 1024));
  expect(
    (
      await onRequestPost({
        ...context,
        request: new Request(raw, { headers }),
      })
    ).status,
  ).toBe(413);
  const rawPost = (type: string, body: string) =>
    new Request(url, {
      method: 'POST',
      headers: { Origin: new URL(url).origin, 'Content-Type': type },
      body,
    });
  expect(
    (
      await onRequestPost({
        ...context,
        request: rawPost('application/json', '{}'),
      })
    ).status,
  ).toBe(415);
  expect(
    (
      await onRequestPost({
        ...context,
        request: rawPost('multipart/form-data; boundary=test', 'invalid'),
      })
    ).status,
  ).toBe(400);
  for (const value of ['', 'NaN', '0', '99999999999999999999999']) {
    const invalid = form();
    invalid.set('version', value);
    expect((await onRequestPost(request(invalid))).status).toBe(422);
  }
  const missing = form();
  missing.delete('version');
  expect((await onRequestPost(request(missing))).status).toBe(422);
  const blank = form();
  blank.set('title', ' ');
  expect((await onRequestPost(request(blank))).status).toBe(422);
  const empty = form(new Blob([], { type: 'image/webp' }));
  expect((await onRequestPost(request(empty))).status).toBe(413);
  const oversize = form(
    new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/webp' }),
  );
  expect((await onRequestPost(request(oversize))).status).toBe(413);
  expect(
    (
      await onRequestPost({
        ...request(form(image())),
        env: { CATALOG_PAUSE_UPLOADS: '1' },
      })
    ).status,
  ).toBe(503);
  expect(rpc).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});

it.each([
  ['42501', 403],
  ['22023', 422],
  ['otro', 502],
])('traduce un rechazo %s al estado %s', async (code, status) => {
  rpc.mockResolvedValueOnce(Response.json({ code }, { status: 400 }));
  expect((await onRequestPost(request(form()))).status).toBe(status);
});

it.each([
  [413, 507],
  [507, 507],
  [503, 502],
])('cancela una reserva al recibir %s de Storage', async (upstream, status) => {
  upload.mockResolvedValueOnce(new Response(null, { status: upstream }));
  expect((await onRequestPost(request(form(image())))).status).toBe(status);
  expect(remove).toHaveBeenCalledOnce();
});

it('rechaza una reserva no confirmada y publica cambios cuando se confirma el lote', async () => {
  rpc.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await onRequestPost(request(form(image())))).status).toBe(503);
  rpc.mockResolvedValueOnce(Response.json(false));
  expect((await onRequestPost(request(form(image())))).status).toBe(503);
  expect(upload).not.toHaveBeenCalled();
  expect((await onRequestPost(request(form(image())))).status).toBe(200);
  expect(upload).toHaveBeenCalledOnce();
  expect(remove).not.toHaveBeenCalled();
});

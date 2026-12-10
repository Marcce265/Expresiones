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

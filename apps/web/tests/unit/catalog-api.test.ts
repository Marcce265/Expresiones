import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTimeout as delay } from 'node:timers/promises';
import fixture from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import { onRequestGet } from '../../functions/api/catalog';
import { onRequestGet as image } from '../../functions/media/catalog/[[object]]';
import { readBoundedJson, readCatalog } from '../../src/lib/catalog/document';
import { projectCatalog } from '../../src/lib/catalog/project';
import {
  fallbackAssetPaths,
  fallbackCatalog,
  readFallbackAsset,
} from '../../src/lib/catalog/build-snapshot';

const valid = {
  CATALOG_SUPABASE_URL: 'https://clvxfpvkufuixfraqwil.supabase.co',
  CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
};
let tasks: Promise<unknown>[];
let cache: Map<string, Response>;
let count = 0;
let site: string;
let upstreamFetch: ReturnType<typeof vi.fn<typeof fetch>>;

function context(path = '/api/catalog', headers = {}, env = valid) {
  return {
    request: new Request(site + path, { headers }),
    env,
    waitUntil: (promise: Promise<unknown>) => tasks.push(promise),
  };
}

beforeEach(() => {
  site = `https://preview-${++count}.example.invalid`;
  cache = new Map();
  tasks = [];
  vi.stubGlobal('caches', {
    default: {
      match: async (key: Request) => cache.get(key.url)?.clone(),
      put: async (key: Request, response: Response) => {
        cache.set(key.url, response);
      },
    },
  });
  upstreamFetch = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json(fixture.input));
  vi.stubGlobal('fetch', upstreamFetch);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('API de catálogo pública', () => {
  it('agrupa la caché fría y obtiene 304 sin consultar Supabase ni enviar un cuerpo', async () => {
    const first = onRequestGet(context());
    const next = onRequestGet(context('/api/catalog?cachebust=1'));
    const responses = await Promise.all([first, next]);
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
    expect(upstreamFetch).toHaveBeenCalledWith(
      valid.CATALOG_SUPABASE_URL +
        '/rest/v1/rpc/get_public_storefront_snapshot_v1',
      expect.objectContaining({
        redirect: 'manual',
        headers: expect.objectContaining({
          apikey: valid.CATALOG_PUBLISHABLE_KEY,
        }),
      }),
    );
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.headers.get('ETag')).toBe('"catalog-v2-7"');
      expect(
        readCatalog(await response.json()).items.map((card) => card.id),
      ).toContain('papel-qa');
    }
    const hit = await onRequestGet(
      context('/api/catalog', {
        'If-None-Match': ' "other", W/"catalog-v2-7"',
      }),
    );
    expect(hit.status).toBe(304);
    expect(hit.headers.get('X-Catalog-Cache')).toBe('hit');
    expect(await hit.text()).toBe('');
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
  });

  it('sirve la copia expirada mientras revalida y cambia el ETag al cambiar la versión', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const initial = await onRequestGet(context());
    expect(initial.headers.get('X-Catalog-Fresh-For-Ms')).toBe('50000');
    clock.mockReturnValue(now + 49_000);
    const expiring = await onRequestGet(
      context('/api/catalog', { 'If-None-Match': '"catalog-v2-7"' }),
    );
    expect(expiring.status).toBe(304);
    expect(expiring.headers.get('X-Catalog-Fresh-For-Ms')).toBe('1000');
    clock.mockReturnValue(now + 50_000);
    upstreamFetch.mockImplementation(async () =>
      Response.json({ ...fixture.input, contentVersion: 8 }),
    );
    const stale = await onRequestGet(
      context('/api/catalog', { 'If-None-Match': '"catalog-v2-7"' }),
    );
    expect(stale.status).toBe(304);
    expect(stale.headers.get('X-Catalog-Cache')).toBe('stale');
    expect(stale.headers.get('X-Catalog-Fresh-For-Ms')).toBe('0');
    await Promise.all(tasks);
    const refreshed = await onRequestGet(
      context('/api/catalog', { 'If-None-Match': '"catalog-v2-7"' }),
    );
    expect(refreshed.status).toBe(200);
    expect(refreshed.headers.get('ETag')).toBe('"catalog-v2-8"');
  });

  it.each([429, 500])(
    'conserva la última copia si Supabase devuelve %s y evita reintentos inmediatos',
    async (status) => {
      await onRequestGet(context());
      const now = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
      upstreamFetch.mockResolvedValueOnce(new Response(null, { status }));
      for (let i = 0; i < 2; i++) {
        const response = await onRequestGet(context());
        expect(response.headers.get('X-Catalog-Cache')).toBe('stale');
        expect(readCatalog(await response.json()).version).toBe(7);
        await Promise.all(tasks);
      }
      expect(upstreamFetch).toHaveBeenCalledTimes(2);
    },
  );

  it('devuelve 503 en caché fría, rechaza orígenes ajenos y no guarda JSON inválido', async () => {
    const rejected = await onRequestGet(
      context(
        '/api/catalog',
        {},
        { ...valid, CATALOG_SUPABASE_URL: 'https://incorrecto.invalid' },
      ),
    );
    expect(rejected.status).toBe(503);
    expect(upstreamFetch).not.toHaveBeenCalled();
    upstreamFetch.mockResolvedValueOnce(Response.json({ version: 1 }));
    expect((await onRequestGet(context())).status).toBe(503);
    expect(cache.size).toBe(0);
  });

  it('declara un timeout de origen y no publica una respuesta cancelada', async () => {
    upstreamFetch.mockImplementation(async (_input, init) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException('tiempo agotado', 'TimeoutError');
    });
    expect((await onRequestGet(context())).status).toBe(503);
    expect(cache.size).toBe(0);
  });

  it.each([2000, 5000])(
    'limita Supabase a 2,5 s con un origen de %s ms y agrupa 50 lecturas',
    async (latency) => {
      const ready = await onRequestGet(context());
      expect(ready.status).toBe(200);
      await ready.arrayBuffer();
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 51_000);
      upstreamFetch.mockImplementation(async (_input, init) => {
        await delay(latency, undefined, { signal: init?.signal ?? undefined });
        return Response.json({ ...fixture.input, contentVersion: 8 });
      });
      const results = await Promise.all(
        Array.from({ length: 50 }, () => onRequestGet(context())),
      );
      expect(
        results.every(
          (result) =>
            result.status === 200 &&
            result.headers.get('X-Catalog-Cache') === 'stale',
        ),
      ).toBe(true);
      await Promise.all(results.map((result) => result.arrayBuffer()));
      await Promise.all(tasks);
      expect(upstreamFetch).toHaveBeenCalledTimes(2);
      const current = await onRequestGet(context());
      expect(readCatalog(await current.json()).version).toBe(
        latency === 2000 ? 8 : 7,
      );
    },
    8000,
  );

  it('sirve el catálogo local aun sin Cache API y rechaza una clave privilegiada', async () => {
    vi.stubGlobal('caches', undefined);
    expect(
      (
        await onRequestGet(
          context(
            '/api/catalog',
            {},
            { ...valid, CATALOG_PUBLISHABLE_KEY: 'sb_secret_fixture' },
          ),
        )
      ).status,
    ).toBe(503);
    expect(upstreamFetch).not.toHaveBeenCalled();
    const response = await onRequestGet(
      context(
        '/api/catalog',
        {},
        {
          CATALOG_SUPABASE_URL: 'http://127.0.0.1:54321',
          CATALOG_PUBLISHABLE_KEY: 'eyTestAnon',
        },
      ),
    );
    expect(response.status).toBe(200);
    expect(readCatalog(await response.json()).version).toBe(7);
  });

  it('rechaza redirecciones del origen en el catálogo y las imágenes', async () => {
    upstreamFetch.mockImplementation(async (_input, init) => {
      expect(init?.redirect).toBe('manual');
      return Response.redirect('https://otro-origen.invalid/', 302);
    });
    expect((await onRequestGet(context())).status).toBe(503);
    expect((await image(context('/media/catalog/redirect.webp'))).status).toBe(
      502,
    );
    expect(cache.size).toBe(0);
    expect(upstreamFetch).toHaveBeenCalledTimes(2);
  });
});

describe('Proyección y media', () => {
  it('genera un respaldo íntegro a partir de la semilla pública y lee los WebP locales', () => {
    expect(fallbackCatalog.version).toBe(0);
    expect(fallbackCatalog.items.length).toBeGreaterThan(30);
    for (const asset of fallbackAssetPaths()) {
      expect(
        Buffer.from(readFallbackAsset(asset)).subarray(8, 12).toString('ascii'),
      ).toBe('WEBP');
    }
    const input = structuredClone(fixture.input);
    input.families[0]!.cover_path = 'https://unrelated.invalid/image.webp';
    input.families[0]!.cover_detail_path =
      'https://unrelated.invalid/detail.webp';
    input.families[0]!.cover_thumb_path =
      'https://unrelated.invalid/thumb.webp';
    expect(
      projectCatalog({ ...input, variants: [], variantPriceTiers: [] }).items[1]
        ?.detail,
    ).toBeNull();
  });
  it('selecciona fotos del mismo dominio y precios calculados en céntimos', () => {
    const catalog = projectCatalog(fixture.input, valid.CATALOG_SUPABASE_URL);
    expect(catalog.items[1]).toMatchObject({
      id: 'papel-qa',
      priceCents: 430,
      category: 'korean_paper',
      detail: '/media/catalog/demo/amarillo.webp',
    });
    expect(catalog.items[0]?.detail).toBe(
      '/assets/images/module_covers/demo.webp',
    );
    expect(JSON.stringify(catalog)).not.toContain('supabase.co');
  });

  it('limita la lectura por streaming aunque falte Content-Length', async () => {
    const bad = new Response(
      new TextEncoder().encode('{"texto":"123456789"}'),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );
    await expect(readBoundedJson(bad, 12)).rejects.toThrow('presupuesto');
    await expect(
      readBoundedJson(new Response('<html></html>')),
    ).rejects.toThrow('inválida');
  });

  it('transmite los mismos bytes de WebP y la caché evita repetir la descarga', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    upstreamFetch.mockResolvedValue(
      new Response(bytes, {
        headers: { 'Content-Type': 'image/webp', 'Content-Length': '4' },
      }),
    );
    const first = await image(
      context('/media/catalog/products/20261203-demo.webp'),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toContain('immutable');
    expect(await first.bytes()).toEqual(bytes);
    await Promise.all(tasks);
    const hit = await image(
      context('/media/catalog/products/20261203-demo.webp?v=1'),
    );
    expect(await hit.bytes()).toEqual(bytes);
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
  });

  it('rechaza rutas inválidas, archivos de otro tipo y respuestas de origen inesperadas', async () => {
    expect((await image(context('/media/catalog/a%2Fb.webp'))).status).toBe(
      404,
    );
    expect((await image(context('/media/catalog/file.svg'))).status).toBe(404);
    expect(upstreamFetch).not.toHaveBeenCalled();
    upstreamFetch.mockResolvedValueOnce(
      new Response('no encontrado', { status: 404 }),
    );
    expect((await image(context('/media/catalog/none.webp'))).status).toBe(404);
    upstreamFetch.mockResolvedValueOnce(
      new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
    );
    expect((await image(context('/media/catalog/bad.webp'))).status).toBe(502);
  });
});

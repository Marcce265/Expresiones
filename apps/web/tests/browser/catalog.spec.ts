import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { expect, test } from './fixture';

const item = {
  id: 'cinta-qa',
  label: 'CINTA DE PRUEBA',
  caption: 'CINTAS DE MUESTRA',
  unit: 'ROLLO',
  priceCents: 950,
  category: 'materials',
  terms: 'prueba cinta qa',
  thumbnail: null,
  detail: null,
};
const envelope = { version: 34, items: [item] };
const etag = '"catalog-v2-34"';

const conditionalTest = test.extend<{
  catalogRequests: (string | undefined)[];
}>({
  serveCatalog: true,
  // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructured fixture argument.
  catalogRequests: async ({}, use) => {
    await use([]);
  },
  baseURL: async ({ baseURL, catalogRequests }, use) => {
    if (baseURL !== 'http://127.0.0.1:4173')
      throw new Error('La prueba de caché requiere el servidor local.');
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? '/', baseURL).pathname;
      if (path === '/api/catalog') {
        const previous = request.headers['if-none-match'];
        catalogRequests.push(previous);
        const updated = catalogRequests.length >= 3;
        const tag = updated ? '"catalog-v2-35"' : etag;
        const document = updated
          ? { version: 35, items: [{ ...item, priceCents: 1100 }] }
          : envelope;
        response.setHeader('ETag', tag);
        response.setHeader('Cache-Control', 'no-store');
        if (previous === tag) response.writeHead(304).end();
        else
          response
            .writeHead(200, { 'Content-Type': 'application/json' })
            .end(JSON.stringify(document));
        return;
      }
      get(baseURL + path, (upstream) => {
        response.writeHead(upstream.statusCode ?? 502, upstream.headers);
        upstream.pipe(response);
      }).on('error', () => response.writeHead(502).end());
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('Falta el servidor de caché.');
      await use('http://127.0.0.1:' + address.port);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  },
});

test('conserva el marco si una imagen es lenta o corrupta y evita Realtime @e2e', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('websocket', (socket) => urls.push(socket.url()));
  let complete: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const thumbnail = '/media/catalog/qa.webp';
  await page.route('**/api/catalog', (route) =>
    route.fulfill({
      json: { version: 34, items: [{ ...item, thumbnail }] },
    }),
  );
  await page.route('**/media/catalog/qa.webp', async (route) => {
    await wait;
    await route.fulfill({ contentType: 'image/webp', body: 'WebP inválido' });
  });
  await page.goto('/');
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  const product = page.getByRole('article').filter({ hasText: item.label });
  const frame = product.locator('.product-media');
  await frame.scrollIntoViewIfNeeded();
  await expect(frame.locator('.skeleton')).toBeVisible();
  const size = await frame.boundingBox();
  complete?.();
  await expect(frame.locator('img')).toHaveCount(0);
  await expect(frame.locator('.skeleton')).toHaveCount(0);
  expect(await frame.boundingBox()).toEqual(size);
  expect(urls).toEqual([]);
});

conditionalTest(
  'una sola solicitud fría, copia local tras 304 y revalidación por versión @e2e',
  async ({ page, catalogRequests: requests }) => {
    await page.goto('/');
    await page.locator('.product-grid').scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
    });
    expect(requests).toEqual([undefined]);
    await page.waitForFunction(async () => {
      return await new Promise<boolean>((resolve) => {
        const request = indexedDB.open('expresiones-catalogo', 1);
        request.onsuccess = () => {
          const db = request.result;
          const result = db
            .transaction('snapshots')
            .objectStore('snapshots')
            .get('publico');
          result.onsuccess = () => {
            db.close();
            resolve(Boolean(result.result));
          };
        };
      });
    });
    const notModified = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/catalog') && response.status() === 304,
    );
    await page.reload();
    await page.locator('.product-grid').scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
    await notModified;
    expect(requests).toEqual([undefined, etag]);
    await page.clock.setFixedTime(new Date('2026-01-15T12:01:01-05:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByText('S/ 11.00')).toBeVisible();
    expect(requests).toEqual([undefined, etag, etag]);
  },
);

test('sin red conserva el catálogo de IndexedDB y los datos del carrito @e2e', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('flutter.expresiones.quote.v1'))
      localStorage.setItem('flutter.expresiones.quote.v1', 'fixture');
  });
  let available = true;
  await page.route('**/api/catalog', async (route) => {
    if (available)
      await route.fulfill({ json: envelope, headers: { ETag: etag } });
    else await route.abort('internetdisconnected');
  });
  await page.goto('/');
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
  await page.waitForFunction(async () => {
    return await new Promise<boolean>((resolve) => {
      const request = indexedDB.open('expresiones-catalogo', 1);
      request.onsuccess = () => {
        const db = request.result;
        const result = db
          .transaction('snapshots')
          .objectStore('snapshots')
          .get('publico');
        result.onsuccess = () => {
          db.close();
          resolve(Boolean(result.result));
        };
      };
    });
  });
  available = false;
  await page.reload();
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
  await context.setOffline(true);
  expect(
    await page.evaluate(() =>
      localStorage.getItem('flutter.expresiones.quote.v1'),
    ),
  ).toBe('fixture');
  await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
});

test('recurre al snapshot estático con una respuesta inválida e IndexedDB bloqueada @e2e', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('QA', 'SecurityError');
      },
    });
  });
  await page.route('**/api/catalog', (route) =>
    route.fulfill({ json: { version: 1, items: [{ invalid: true }] } }),
  );
  await page.route('**/catalog-fallback.json', (route) =>
    route.fulfill({
      json: {
        version: 0,
        items: [{ ...item, label: 'CINTA DE RESPALDO' }],
      },
    }),
  );
  await page.goto('/');
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  await expect(
    page.getByRole('heading', { name: 'CINTA DE RESPALDO' }),
  ).toBeVisible();
  await expect(page.getByText('S/ 9.50')).toBeVisible();
});

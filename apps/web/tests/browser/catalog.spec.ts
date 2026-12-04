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

test('una sola solicitud fría, copia local tras 304 y revalidación por versión @e2e', async ({
  page,
}) => {
  const requests: (string | undefined)[] = [];
  await page.route('**/api/catalog', async (route) => {
    const previous = route.request().headers()['if-none-match'];
    requests.push(previous);
    if (requests.length === 3) {
      await route.fulfill({
        json: { version: 35, items: [{ ...item, priceCents: 1100 }] },
        headers: { ETag: '"catalog-v2-35"' },
      });
    } else {
      await route.fulfill(
        previous
          ? { status: 304 }
          : { json: envelope, headers: { ETag: etag } },
      );
    }
  });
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
  await page.reload();
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: item.label })).toBeVisible();
  expect(requests).toEqual([undefined, etag]);
  await page.clock.setFixedTime(new Date('2026-01-15T12:01:01-05:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('S/ 11.00')).toBeVisible();
  expect(requests).toEqual([undefined, etag, etag]);
});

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

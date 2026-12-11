import { serveAdminAssets } from './admin-assets';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { onRequestGet, onRequestPost } from '../../functions/api/admin/catalog';
import type { Family, Snapshot } from '../../functions/admin/catalog-fields';

const path = '/api/admin/catalog';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1')
      await route.continue();
    else await route.abort();
  });
});
const categories = [
  { id: 'materials', name: 'Materiales', active: true },
  { id: 'korean_paper', name: 'Papel Coreano', active: true },
  { id: 'crowns', name: 'Coronas', active: true },
];

async function fixture() {
  let version = 10;
  const products = new Map<string, Family>();
  const mock = 'https://clvxfpvkufuixfraqwil.supabase.co';
  const globals = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== mock) return globals(input, init);
    if (url.pathname === '/auth/v1/user')
      return Response.json({
        email: 'test@example.invalid',
        factors: [
          {
            id: '123e4567-e89b-42d3-a456-426614174000',
            factor_type: 'totp',
            status: 'verified',
          },
        ],
      });
    if (url.pathname.endsWith('/can_admin_write')) return Response.json(true);
    const body = JSON.parse(String(init?.body));
    if (url.pathname.endsWith('/admin_get_catalog_v1')) {
      const items = [...products.values()].map((f) => ({
        id: f.id,
        name: f.name,
        category: f.category,
        description: f.description,
        sku: f.sku,
        price: f.basePrice,
        unitLabel: f.unitLabel,
        image: 'fixture.webp',
        stockStatus: f.stockStatus,
        active: f.isActive,
        merged: false,
        variants: f.variants.map(({ name, sku }) => ({ name, sku })),
      }));
      const existing = products.get(body.family_slug);
      const snapshot: Snapshot = {
        version,
        categories,
        items,
        editor: existing
          ? {
              ...existing,
              image: 'fixture.webp',
              variants: existing.variants.map((variant, i) => ({
                ...variant,
                reference:
                  variant.reference ??
                  (i === 0
                    ? '123e4567-e89b-42d3-a456-426614174000'
                    : '123e4567-e89b-42d3-a456-426614174001'),
                image: 'fixture.webp',
              })),
            }
          : null,
      };
      return Response.json(snapshot);
    }
    if (body.expected_version !== version)
      return Response.json({ code: '40001' }, { status: 409 });
    if (url.pathname.endsWith('/admin_edit_catalog_v1')) {
      const saved: Family = body.payload;
      products.set(saved.id, saved);
      return Response.json([{ slug: saved.id, content_version: ++version }]);
    }
    if (url.pathname.endsWith('/admin_set_family_order_v1')) {
      const ordered = (body.family_slugs as string[]).map((slug) =>
        products.get(slug)!,
      );
      products.clear();
      for (const item of ordered) products.set(item.id, item);
      return Response.json(++version);
    }
    if (url.pathname.endsWith('/admin_change_catalog_state_v1')) {
      const saved = products.get(body.family_slug)!;
      products.set(saved.id, {
        ...saved,
        isActive: body.operation === 'restore',
      });
      return Response.json(++version);
    }
    throw new Error('Operación inesperada de prueba.');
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
      if (url.pathname === '/media/catalog/fixture.webp') {
        const image = await readFile(
          new URL('../fixtures/imaging/derivado.webp', import.meta.url),
        );
        outgoing.writeHead(200, { 'Content-Type': 'image/webp' }).end(image);
        return;
      }
      if (url.pathname !== path) {
        outgoing.writeHead(404).end();
        return;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers))
        if (typeof value === 'string') headers.set(name, value);
      headers.set('cookie', 'exp-admin=' + jwt);
      const method = incoming.method ?? 'GET';
      const request = new Request(url, {
        method,
        headers,
        ...(method === 'POST'
          ? {
              body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>,
              duplex: 'half',
            }
          : {}),
      });
      const handler = method === 'GET' ? onRequestGet : onRequestPost;
      const result = await handler({
        request,
        env: {
          CATALOG_SUPABASE_URL: mock,
          CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
          CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
        },
        waitUntil() {},
      });
      outgoing.writeHead(result.status, Object.fromEntries(result.headers));
      outgoing.end(await result.text());
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Falta el servidor local.');
  return {
    url: 'http://127.0.0.1:' + address.port + path,
    close: () => {
      server.close();
      globalThis.fetch = globals;
    },
    change: () => {
      version++;
    },
  };
}

test('admin crea, recarga, busca SKU de variante, oculta y restaura @e2e', async ({
  page,
}) => {
  const server = await fixture();
  try {
    await page.goto(server.url);
    await page.getByRole('link', { name: 'Nuevo producto' }).click();
    const base = page.getByRole('group', { name: 'Datos del producto' });
    await base.getByLabel('Nombre', { exact: true }).fill('Papel Márfil');
    await base.getByLabel('Identificador (slug)').fill('papel-marfil');
    await base.getByLabel('Precio base (S/)').fill('9,25');
    await page.getByRole('button', { name: 'Añadir variante' }).click();
    const variants = page.getByRole('region', { name: 'Variantes (1)' });
    await variants.getByLabel(/^Nombre/).fill('Liso');
    await variants.getByText('Más opciones de Variante nueva').click();
    await variants.getByLabel('Identificador (slug)').fill('liso');
    await variants.getByLabel('Código / SKU', { exact: true }).fill('ABC-202');
    await page.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.getByRole('alert')).toHaveText('Producto guardado.');
    const photo = page.getByRole('img', {
      name: 'Imagen guardada de Papel Márfil',
    });
    await expect(photo).toBeVisible();
    await expect(photo).toHaveAttribute('src', '/media/catalog/fixture.webp');
    await page.reload();
    await expect(base.getByLabel('Precio base (S/)')).toHaveValue('9.25');
    await expect(
      variants.getByLabel('Código / SKU', { exact: true }),
    ).toHaveValue('ABC-202');
    await page.getByRole('button', { name: 'Ocultar producto' }).click();
    await expect(page.getByRole('alert')).toHaveText('Producto oculto.');
    await page.getByRole('button', { name: 'Restaurar producto' }).click();
    await expect(page.getByRole('alert')).toHaveText('Producto restaurado.');
    await page.getByRole('link', { name: 'Volver al catálogo' }).click();
    await page.getByRole('searchbox').fill('abc-202');
    await page.getByRole('button', { name: 'Buscar productos' }).click();
    await expect(
      page.getByRole('link', { name: 'Editar Papel Márfil' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Editar Papel Márfil' }).locator('img'),
    ).toHaveAttribute('src', '/media/catalog/fixture.webp');
  } finally {
    server.close();
  }
});

test('reordena por flechas y por arrastre, mantiene el borrador y guarda el orden @e2e', async ({
  page,
}, info) => {
  const server = await fixture();
  try {
    await page.goto(server.url + '?view=new');
    const base = page.getByRole('group', { name: 'Datos del producto' });
    await base.getByLabel('Nombre', { exact: true }).fill('Cinta de prueba');
    await base.getByLabel('Identificador (slug)').fill('cinta-prueba');
    await base.getByLabel('Precio base (S/)').fill('10');
    for (const name of ['Marfil', 'Rosa']) {
      await page.getByRole('button', { name: 'Añadir variante' }).click();
      const card = page.getByRole('region', {
        name: 'Variante nueva',
        exact: true,
      });
      await card.getByLabel(/^Nombre/).fill(name);
      await card.getByText('Más opciones de Variante nueva').click();
      await card.getByLabel('Identificador (slug)').fill(name.toLowerCase());
      await card.getByText('Disponible', { exact: true }).click();
    }
    await page.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.getByRole('alert')).toHaveText('Producto guardado.');
    const cards = page.locator('[data-variant-card]');
    await expect(cards.first()).toHaveAttribute('aria-label', 'Marfil');
    await page.getByRole('button', { name: 'Subir Rosa' }).press('Enter');
    await expect(cards.first()).toHaveAttribute('aria-label', 'Rosa');
    await cards
      .first()
      .getByLabel('Código / SKU', { exact: true })
      .fill('ROSA-QA');
    const grip = cards.first().locator('[data-variant-grip]');
    if (info.project.use.hasTouch) {
      await grip.evaluate((source) => {
        const target = source
          .closest('[data-variant-card]')
          ?.nextElementSibling?.querySelector('[data-variant-grip]');
        if (!target) throw new Error('Falta la variante de destino.');
        const fire = (name: string, element: Element, stamp: number) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          const fingers = [{ clientX: x + width / 2, clientY: y + height / 2 }];
          const event = new Event(name, { bubbles: true, cancelable: true });
          Object.defineProperties(event, {
            timeStamp: { value: stamp },
            touches: { value: fingers },
            changedTouches: { value: fingers },
          });
          source.dispatchEvent(event);
        };
        fire('touchstart', source, 100);
        target.scrollIntoView({ block: 'center' });
        fire('touchmove', target, 500);
        fire('touchend', target, 510);
      });
    } else {
      await grip.dragTo(cards.nth(1).locator('[data-variant-grip]'));
    }
    await expect(cards.first()).toHaveAttribute('aria-label', 'Marfil');
    await expect(
      cards.nth(1).getByLabel('Código / SKU', { exact: true }),
    ).toHaveValue('ROSA-QA');
    await page.getByRole('button', { name: 'Ocultar Rosa' }).click();
    await expect(cards.nth(1).getByText('Oculta en la tienda')).toBeVisible();
    await page.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.getByRole('alert')).toHaveText('Producto guardado.');
    await page.reload();
    await expect(cards.first()).toHaveAttribute('aria-label', 'Marfil');
    await expect(cards.nth(1).getByText('Oculta en la tienda')).toBeVisible();
    await page
      .locator('[data-variant-grid]')
      .screenshot({ path: info.outputPath('variantes.png') });
  } finally {
    server.close();
  }
});

test('conserva el borrador ante cambios de otro administrador @e2e', async ({
  page,
}) => {
  const server = await fixture();
  try {
    await page.goto(server.url + '?view=new');
    await page.getByLabel('Nombre', { exact: true }).fill('Mi borrador');
    await page.getByLabel('Identificador (slug)').fill('borrador');
    await page.getByLabel('Precio base (S/)').fill('16');
    server.change();
    await page.getByRole('button', { name: 'Guardar producto' }).press('Enter');
    await expect(page.getByRole('alert')).toContainText('Otra sesión cambió');
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(
      'Mi borrador',
    );
    await expect(page.locator('form[data-dirty]')).toBeAttached();
  } finally {
    server.close();
  }
});

test('catálogo y editor administrativo pasan axe @a11y', async ({ page }) => {
  const server = await fixture();
  try {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.url);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.getByRole('link', { name: 'Nuevo producto' }).press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Nuevo producto' }),
    ).toBeVisible();
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    expect(await page.locator('body').evaluate((el) => el.scrollWidth)).toBe(
      320,
    );
  } finally {
    server.close();
  }
});

test('reordena productos con teclado y conserva el orden al recargar @e2e', async ({
  page,
}) => {
  const server = await fixture();
  try {
    for (const [id, name] of [
      ['a', 'Primero'],
      ['b', 'Segundo'],
      ['c', 'Tercero'],
    ]) {
      await page.goto(server.url + '?view=new');
      await page.getByLabel('Nombre', { exact: true }).fill(name!);
      await page.getByLabel('Identificador (slug)').fill(id!);
      await page.getByLabel('Precio base (S/)').fill('4');
      await page
        .getByRole('button', { name: 'Guardar producto' })
        .press('Enter');
      await expect(page.getByRole('alert')).toHaveText('Producto guardado.');
    }
    await page.goto(server.url + '?view=order');
    const rows = page.getByRole('rowheader');
    const move = async (product: string, direction: string, index: number) => {
      await page
        .getByRole('row')
        .filter({ hasText: product })
        .getByRole('button', { name: direction, exact: true })
        .press('Enter');
      await expect(page.getByRole('alert')).toHaveText('Orden guardado.');
      await expect(rows.nth(index)).toContainText(product);
    };
    await move('Tercero', 'Inicio', 0);
    await move('Tercero', 'Bajar', 1);
    await move('Tercero', 'Final', 2);
    await page.reload();
    await expect(rows.nth(2)).toContainText('Tercero');
  } finally {
    server.close();
  }
});

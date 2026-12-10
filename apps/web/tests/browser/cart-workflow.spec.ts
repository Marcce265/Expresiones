import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { CatalogDocument } from '../../src/lib/catalog/document';
import { CART_DRAFT_KEY } from '../../src/lib/cart/keys';
import { CART_STORAGE_KEY } from '../../src/lib/domain/cart';
import { expect, test } from './fixture';

const seed = JSON.parse(
  readFileSync(
    new URL('../../dist/catalog-fallback.json', import.meta.url),
    'utf8',
  ),
) as CatalogDocument;
const published = { ...seed, version: 35 };
const ribbon = '/producto/cinta-satinada-100m/';

test('carrito combina variantes por familia, persiste y funciona con teclado @e2e', async ({
  page,
  context,
}) => {
  await context.route('**/api/catalog', (route) =>
    route.fulfill({ json: published }),
  );
  await page.goto('/catalogo/?q=SAT-02');
  const quick = page
    .getByRole('button', { name: /añadir.*crema al carrito/i })
    .first();
  await quick.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-cart-badge]:visible')).toHaveText('1');

  await page.goto(ribbon + '?opcion=satin-01');
  await page.getByLabel('Cantidad', { exact: true }).fill('11');
  await page.getByRole('button', { name: 'Añadir al carrito' }).press('Enter');
  await expect(
    page.getByText('Añadido al carrito.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ir al carrito' }).press('Enter');
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 324.00');
  await expect(
    page.getByText('S/ 27.00 por unidad', { exact: false }),
  ).toHaveCount(2);
  await page.reload();
  await expect(page.locator('[data-cart-badge]:visible')).toHaveText('12');
  const quantity = page.getByRole('spinbutton', {
    name: /cantidad de.*blanco/i,
  });
  await quantity.fill('10');
  await quantity.press('Tab');
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 308.00');
  await page.getByRole('link', { name: 'Ver cotización' }).press('Enter');
  await expect(
    page.getByRole('link', { name: 'Coordinar entrega' }),
  ).toBeVisible();
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 308.00');
  await page.goBack();
  await expect(quantity).toHaveValue('10');
  await page.goForward();
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 308.00');

  const other = await context.newPage();
  await other.goto('/carrito/');
  await expect(other.locator('[data-cart-total]')).toHaveText('S/ 308.00');
  await other.getByRole('button', { name: /quitar.*crema/i }).press('Enter');
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 280.00');
  await expect(page.locator('[data-cart-badge]:visible')).toHaveText('10');
  await other.getByRole('button', { name: 'Vaciar carrito' }).press('Enter');
  const dialog = other.getByRole('dialog', { name: '¿Vaciar el carrito?' });
  await expect(
    dialog.getByRole('button', { name: 'Conservar productos' }),
  ).toBeFocused();
  await other.keyboard.press('Escape');
  await expect(other.locator('[data-cart-total]')).toHaveText('S/ 280.00');
  await other.getByRole('button', { name: 'Vaciar carrito' }).press('Enter');
  await dialog.getByRole('button', { name: 'Vaciar carrito' }).press('Enter');
  await expect(page.getByText('Tu carrito está vacío.')).toBeVisible();
  await expect(other.getByText('Tu cotización está vacía')).toBeVisible();
  await expect(page.locator('[data-cart-badge]:visible')).toHaveCount(0);
});

test('cambios remotos en sesión preservan el total y piden confirmación @e2e', async ({
  page,
}) => {
  let data = published;
  await page.route('**/api/catalog', (route) => route.fulfill({ json: data }));
  await page.goto(ribbon + '?opcion=satin-01');
  await page.getByRole('button', { name: 'Añadir al carrito' }).click();
  await expect(
    page.getByText('Añadido al carrito.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ir al carrito' }).click();
  await page.getByRole('link', { name: 'Ver cotización' }).click();
  await expect(
    page.getByRole('link', { name: 'Coordinar entrega' }),
  ).toBeVisible();
  data = {
    ...published,
    version: 36,
    products: published.products!.map((product) =>
      product.id !== 'cinta-satinada-100m'
        ? product
        : { ...product, basePriceCents: 3500 },
    ),
  };
  await page.clock.setFixedTime(new Date('2026-01-15T12:01:02-05:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(
    page.getByRole('heading', { name: 'Revisa los cambios del catálogo' }),
  ).toBeVisible();
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 29.00');
  await expect(page.getByText('S/ 29.00 → S/ 35.00 por unidad.')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Coordinar entrega' }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Aceptar precios y datos actuales' })
    .press('Enter');
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 35.00');
  await expect(
    page.getByRole('link', { name: 'Coordinar entrega' }),
  ).toBeVisible();
  data = {
    ...data,
    version: 37,
    products: data.products!.map((product) =>
      product.id !== 'cinta-satinada-100m'
        ? product
        : {
            ...product,
            variants: product.variants.filter(({ id }) => id !== 'satin-01'),
          },
    ),
  };
  await page.clock.setFixedTime(new Date('2026-01-15T12:02:05-05:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('· Ya no está disponible.')).toBeVisible();
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 35.00');
  await page
    .getByRole('button', { name: 'Quitar 1 línea no disponible y actualizar' })
    .press('Enter');
  await expect(page.getByText('Tu carrito está vacío.')).toBeVisible();
});

test('dos pestañas añaden en paralelo y recuperan el carrito con localStorage bloqueado @e2e', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Bloqueado', 'SecurityError');
      },
    });
  });
  await context.route('**/api/catalog', (route) =>
    route.fulfill({ json: published }),
  );
  const other = await context.newPage();
  await Promise.all([
    page.goto(ribbon + '?opcion=satin-01'),
    other.goto(ribbon + '?opcion=satin-02'),
  ]);
  await Promise.all([
    page.getByRole('button', { name: 'Añadir al carrito' }).click(),
    other.getByRole('button', { name: 'Añadir al carrito' }).click(),
  ]);
  for (const tab of [page, other]) {
    await expect(
      tab.getByText('Añadido al carrito.', { exact: true }),
    ).toBeVisible();
    await expect(tab.locator('[data-cart-badge]:visible')).toHaveText('2');
  }
  await other.close();
  const reopened = await context.newPage();
  await reopened.goto('/carrito/');
  await expect(reopened.locator('[data-cart-total]')).toHaveText('S/ 58.00');
  await expect(reopened.getByRole('spinbutton')).toHaveCount(2);
});

test('el JSON corrupto se recupera y el carrito operativo pasa axe @a11y', async ({
  page,
  context,
}) => {
  await page.addInitScript(
    ({ current, legacy }) => {
      if (!sessionStorage.getItem('seed-corrupt')) {
        localStorage.setItem(current, '{no válido');
        localStorage.setItem(legacy, '{no válido');
        sessionStorage.setItem('seed-corrupt', '1');
      }
    },
    { current: CART_DRAFT_KEY, legacy: CART_STORAGE_KEY },
  );
  await context.route('**/api/catalog', (route) =>
    route.fulfill({ json: published }),
  );
  await page.goto('/carrito/');
  await expect(page.getByText('Tu cotización está vacía')).toBeVisible();
  await page.goto(ribbon);
  await page.getByRole('button', { name: 'Añadir al carrito' }).click();
  await page.getByRole('link', { name: 'Ir al carrito' }).click();
  await expect(page.locator('[data-cart-total]')).toHaveText('S/ 29.00');
  await expect(
    page
      .getByRole('navigation', { name: 'Principal' })
      .getByRole('link', { name: 'Carrito', exact: true }),
  ).toHaveAccessibleDescription('1 unidad');
  const auditPage = await context.newPage();
  await auditPage.goto('/carrito/');
  await expect(auditPage.locator('[data-cart-total]')).toHaveText('S/ 29.00');
  const { violations } = await new AxeBuilder({ page: auditPage }).analyze();
  expect(
    violations.filter(
      ({ impact }) => impact === 'critical' || impact === 'serious',
    ),
  ).toEqual([]);
});

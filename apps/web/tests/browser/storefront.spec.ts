import { readFileSync } from 'node:fs';
import type { CatalogDocument } from '../../src/lib/catalog/document';
import { expect, test } from './fixture';

const seed = JSON.parse(
  readFileSync(
    new URL('../../dist/catalog-fallback.json', import.meta.url),
    'utf8',
  ),
) as CatalogDocument;
const ribbon = seed.products!.find(({ id }) => id === 'cinta-satinada-100m')!;
const demoPhoto = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#b9856d"/></svg>`;

test('catalogo busca por SKU, mantiene orden y pagina de 24 en 24 @e2e', async ({
  page,
}) => {
  await page.route('**/api/catalog', (route) => route.fulfill({ json: seed }));
  await page.goto('/catalogo/');
  const cards = page.locator('[data-catalog-grid] article');
  await expect(cards).toHaveCount(24);
  await page.getByRole('button', { name: 'Cargar más' }).click();
  await expect(cards).toHaveCount(48);
  const search = page.getByRole('searchbox');
  await search.fill('SAT-02');
  await search.press('Enter');
  await expect(cards.first().getByRole('link')).toHaveAttribute(
    'href',
    '/producto/cinta-satinada-100m/?opcion=satin-02',
  );
  await expect(page).toHaveURL(/\?q=SAT-02$/u);
  await page.reload();
  await expect(cards.first().getByRole('link')).toHaveAttribute(
    'href',
    '/producto/cinta-satinada-100m/?opcion=satin-02',
  );
  await search.fill('que no existe 0923782');
  await search.press('Enter');
  await expect(page.getByText('No encontramos resultados')).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('SAT-02');
  await expect(cards.first().getByRole('link')).toHaveAttribute(
    'href',
    '/producto/cinta-satinada-100m/?opcion=satin-02',
  );
});

test('Cotizar ahora añade la variante y abre el carrito @e2e', async ({
  page,
}) => {
  await page.goto('/producto/cinta-satinada-100m/?opcion=satin-01');
  await page.getByLabel('Cantidad').fill('12');
  await page.getByRole('button', { name: 'Cotizar ahora' }).click();
  await expect(page).toHaveURL(/\/carrito\/$/u);
  await expect(
    page.getByText('S/ 324.00', { exact: true }).first(),
  ).toBeVisible();
});

test('ficha respeta variante, cambia foto y escala los precios por cantidad @e2e', async ({
  page,
}) => {
  let showPhoto: (() => void) | undefined;
  const waitForPhoto = new Promise<void>((resolve) => {
    showPhoto = resolve;
  });
  await page.route('**/media/catalog/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === ribbon.variants[2]?.imageUrl) await waitForPhoto;
    if (path === ribbon.variants[3]?.imageUrl)
      return route.fulfill({ status: 404 });
    const width = path === ribbon.variants[0]?.imageUrl ? 640 : 480;
    const height = path === ribbon.variants[1]?.imageUrl ? 640 : 480;
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: demoPhoto(width, height),
    });
  });
  await page.goto('/producto/cinta-satinada-100m/?opcion=satin-02');
  const option = page.getByLabel('Variante');
  const photo = page.locator('[data-product-photo] img');
  await expect(option).toHaveValue('satin-02');
  await expect(photo).toHaveAttribute('src', ribbon.variants[1]!.imageUrl!);
  await expect(photo).toHaveCSS('object-fit', 'cover');
  await expect(
    page.getByText('S/ 29.00', { exact: true }).first(),
  ).toBeVisible();
  const quantity = page.getByLabel('Cantidad');
  await quantity.fill('12');
  await expect(page.locator('.current-price')).toContainText('S/ 27.00');
  await expect(page.locator('.current-price')).toContainText('S/ 324.00');
  await expect(
    page.getByRole('table', { name: 'Precios por volumen' }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await photo.evaluate((image: HTMLImageElement) => image.decode());
  const photoFrame = page.locator('[data-product-photo]');
  const measureFrame = () =>
    photoFrame.evaluate((element) => {
      const frame = element.getBoundingClientRect();
      const pageContent = element.closest('main')!.getBoundingClientRect();
      return {
        x: frame.x - pageContent.x,
        y: frame.y - pageContent.y,
        width: frame.width,
        height: frame.height,
        headingHeight: element
          .closest('.storefront-page')!
          .querySelector('h1')!
          .getBoundingClientRect().height,
        breadcrumbHeight: element
          .closest('.storefront-page')!
          .querySelector('.breadcrumbs')!
          .getBoundingClientRect().height,
      };
    });
  const frame = await measureFrame();
  await option.selectOption('satin-01');
  await expect(photo).toHaveAttribute('src', ribbon.variants[0]!.imageUrl!);
  await expect(page).toHaveURL(/opcion=satin-01$/u);
  await option.selectOption('satin-03');
  await expect(photo).toHaveAttribute('src', ribbon.variants[2]!.imageUrl!);
  await expect(photo).toBeHidden();
  showPhoto?.();
  await expect(photo).toBeVisible();
  await option.selectOption('satin-07');
  await expect(photo).toHaveCount(0);
  expect(await measureFrame()).toEqual(frame);
  await expect(
    page.getByRole('heading', { name: 'Productos relacionados' }),
  ).toBeVisible();
});

test('catálogo anuncia carga y caída sin borrar el HTML disponible @e2e', async ({
  page,
}) => {
  let release: (() => void) | undefined;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/catalog', async (route) => {
    await hold;
    return route.fulfill({ status: 500 });
  });
  await page.route('**/catalog-fallback.json', (route) =>
    route.fulfill({ json: seed }),
  );
  await page.goto('/catalogo/');
  const status = page.locator('[data-catalog-status]');
  await expect(status).toHaveText('Cargando catálogo…');
  await expect(page.locator('[data-catalog-grid] article')).toHaveCount(24);
  release?.();
  await expect(status).toContainText('El catálogo no pudo actualizarse');
  await expect(page.locator('[data-catalog-grid] article')).toHaveCount(24);
});

test('la portada integra un nuevo hero y texto sin perder la búsqueda por SKU @e2e', async ({
  page,
}) => {
  const url = '/media/catalog/qa-hero.webp';
  await page.route('**/api/catalog', (route) =>
    route.fulfill({
      json: {
        ...seed,
        version: 5,
        home: { title: 'Materiales de prueba', hero: url },
      },
    }),
  );
  await page.route('**/media/catalog/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: demoPhoto(800, 600) }),
  );
  await page.goto('/');
  await page.locator('.product-grid').scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Materiales de prueba',
  );
  await expect(page.locator('#home-heading em')).toHaveText('prueba');
  await expect(page.locator('.intro-photo img')).toHaveAttribute(
    'src',
    new RegExp(`${url}$`, 'u'),
  );
  const query = page.getByRole('searchbox');
  await query.fill('SAT-02');
  await query.press('Enter');
  const exact = page.getByRole('article').filter({ hasText: 'CREMA' }).first();
  await expect(exact).toBeVisible();
  await expect(exact.getByRole('link')).toHaveAttribute(
    'href',
    '/producto/cinta-satinada-100m/?opcion=satin-02',
  );
  await exact.getByRole('link').click();
  await expect(page).toHaveURL(/opcion=satin-02$/u);
});

test('inicio, catálogo y ficha preservan CLS y descargan solo recursos de tienda @visual', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let shifts = 0;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          hadRecentInput: boolean;
          value: number;
        };
        if (!shift.hadRecentInput) shifts += shift.value;
      }
      document.documentElement.dataset['layoutShifts'] = String(shifts);
    });
    observer.observe({ type: 'layout-shift', buffered: true });
  });
  const resources: string[] = [];
  page.on('request', (req) => resources.push(new URL(req.url()).pathname));
  for (const path of ['/', '/catalogo/', '/producto/cinta-satinada-100m/']) {
    await page.goto(path);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    expect(
      await page.evaluate(() =>
        Number(document.documentElement.dataset['layoutShifts'] ?? '0'),
      ),
    ).toBeLessThanOrEqual(0.05);
  }
  expect(
    resources.filter((path) =>
      /AdminAccess|\/admin\/|pdf|\.xlsx|\/maps\//iu.test(path),
    ),
  ).toEqual([]);
});

test('una ficha abierta recibe el nombre nuevo y deja de ofrecer un producto oculto @e2e', async ({
  page,
}) => {
  let visible = true;
  const refreshed = {
    ...ribbon,
    name: 'Cinta actualizada QA',
    description: 'Descripción modificada QA',
  };
  await page.route('**/api/catalog', (route) =>
    route.fulfill({
      headers: { 'X-Catalog-Fresh-For-Ms': '1000' },
      json: {
        version: visible ? 31 : 32,
        items: [],
        products: visible ? [refreshed] : [],
      },
    }),
  );
  await page.goto('/producto/cinta-satinada-100m/');
  await expect(page.locator('[data-product-family]')).toHaveText(
    'Cinta actualizada QA',
  );
  await expect(page.getByText('Descripción modificada QA')).toBeVisible();
  visible = false;
  await page.clock.setFixedTime(new Date('2026-01-15T12:00:02-05:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(
    page.getByRole('heading', { name: 'Producto no disponible' }),
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-product-details]')).toBeHidden();
});

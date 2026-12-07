import AxeBuilder from '@axe-core/playwright';
import { legalPages, mainPages, modules } from '../../src/lib/routes';
import { expect, test } from './fixture';

test('las rutas y los enlaces del sitio recargan y mantienen metadata única @e2e', async ({
  page,
  request,
  baseURL,
}) => {
  const response = await request.get('/sitemap.xml');
  expect(response.ok()).toBe(true);
  const contents = await response.text();
  const sitemap = [...contents.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
    (match) => new URL(match[1]!).pathname,
  );
  expect(new Set(sitemap).size).toBe(sitemap.length);
  expect(sitemap).toEqual(expect.arrayContaining(mainPages()));
  expect(sitemap).not.toContain('/admin/');
  const paths = [
    ...sitemap,
    '/admin/',
    '/carrito/',
    '/cotizacion/',
    '/coordinar/',
    '/revisar/',
  ];
  const titles = new Set<string>();
  const links = new Set<string>();
  const headers = await Promise.all(
    paths.map(async (path) => {
      const result = await request.get(path);
      expect(result.status(), path).toBe(200);
      return [path, await result.text()] as const;
    }),
  );
  for (const [path, html] of headers) {
    expect(html.match(/<h1\b/gu), path).toHaveLength(1);
    const title = /<title>([^<]+)<\/title>/u.exec(html)?.[1];
    expect(title, path).toBeTruthy();
    titles.add(title!);
    expect(html).toContain(
      `rel="canonical" href="https://expresiones-astro-staging.pages.dev${path}"`,
    );
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('property="og:title"');
    for (const [, link] of html.matchAll(/<a\s[^>]*href="(\/[^"#]*)/gu)) {
      if (link && !link.startsWith('//')) links.add(link);
    }
  }
  expect(titles.size).toBe(paths.length);
  const known = new Set(paths);
  for (const link of links)
    expect(known.has(new URL(link, baseURL).pathname), link).toBe(true);
  await page.goto('/catalogo/');
  await page
    .getByRole('navigation', { name: 'Módulos del catálogo' })
    .getByRole('link', { name: modules.materiales.name })
    .click();
  await expect(page).toHaveURL(/\/catalogo\/materiales\/$/u);
  await page.locator('.catalog-link').first().click();
  await expect(page).toHaveURL(/\/producto\/[\w-]+\/$/u);
  expect((await page.reload())?.status()).toBe(200);
  await page.goBack();
  await expect(page).toHaveURL(/\/catalogo\/materiales\/$/u);
  await page.goForward();
  await expect(page).toHaveURL(/\/producto\/[\w-]+\/$/u);
});

test.describe('ayuda y legales sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('se leen y navegan desde su HTML @e2e', async ({ page }) => {
    await page.goto('/ayuda/');
    await expect(
      page.getByRole('link', { name: 'Escribir a Expresiones por WhatsApp' }),
    ).toBeVisible();
    for (const [slug, label] of Object.entries(legalPages)) {
      const link = page
        .getByRole('main')
        .getByRole('link', { name: label, exact: true });
      await expect(link).toHaveAttribute('href', '/' + slug + '/');
      await link.press('Enter');
      await expect(page).toHaveURL(new RegExp('/' + slug + '/$', 'u'));
      await expect(
        page.getByRole('heading', { level: 1, name: label }),
      ).toBeVisible();
      await expect(page.getByRole('article')).toHaveText(/\S/u);
      expect((await page.reload())?.status()).toBe(200);
      await page
        .getByRole('navigation', { name: 'Ruta de navegación' })
        .getByRole('link', { name: 'Ayuda' })
        .press('Enter');
      await expect(page).toHaveURL(/\/ayuda\/$/u);
    }
  });
});

test('la tienda pública cotiza como visitante y retira cuenta, pago y QR de cliente @e2e', async ({
  page,
  request,
}) => {
  await page.goto('/cotizacion/');
  await expect(
    page.getByRole('heading', { name: 'Cotización', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Tu carrito está vacío.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver catálogo' })).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: /contraseña|correo administrativo/iu }),
  ).toHaveCount(0);
  for (const path of ['/cuenta/', '/pedidos/', '/pago/', '/recojo-qr/']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});

test('el catálogo, la ficha y los documentos pasan axe @a11y', async ({
  page,
}) => {
  for (const path of [
    '/catalogo/materiales/',
    '/producto/cinta-satinada-100m/',
    '/ayuda/',
    '/privacidad/',
  ]) {
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.filter(
        ({ impact }) => impact === 'serious' || impact === 'critical',
      ),
      path,
    ).toEqual([]);
  }
});

test('las rutas nuevas conservan el ancho y el orden del contenido @visual', async ({
  page,
}) => {
  const width = page.viewportSize()!.width;
  for (const path of [
    '/catalogo/papel-coreano/',
    '/producto/cinta-satinada-100m/',
    '/privacidad/',
  ]) {
    await page.goto(path);
    const title = page.getByRole('heading', { level: 1 });
    const crumbs = page.getByRole('navigation', { name: 'Ruta de navegación' });
    const [heading, navigation] = await Promise.all([
      title.boundingBox(),
      crumbs.boundingBox(),
    ]);
    expect(heading!.y).toBeGreaterThan(navigation!.y);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test } from './fixture';
import { pages } from './pages';

for (const { path, heading } of pages) {
  test(`${heading} sin incidencias serias ni críticas de axe @a11y`, async ({
    page,
  }, testInfo) => {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: heading, level: 1 }),
    ).toBeVisible();

    const report = await new AxeBuilder({ page }).analyze();
    const reportPath = testInfo.outputPath('axe.json');
    await mkdir(testInfo.outputDir, { recursive: true });
    await writeFile(reportPath, JSON.stringify(report.violations, null, 2));

    const blocking = report.violations.filter(
      ({ impact }) => impact === 'critical' || impact === 'serious',
    );
    expect(
      blocking.map(({ id, nodes }) => ({
        id,
        targets: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);
  });
}

test('la ficha cumple el tamaño mínimo de controles y enlaces relacionados @a11y', async ({
  page,
}) => {
  await page.goto('/producto/cinta-satinada-100m/');
  const { violations } = await new AxeBuilder({ page })
    .withRules(['target-size'])
    .analyze();
  expect(violations).toEqual([]);
});

test('el foco del catálogo se mantiene visible con barras fijas @a11y', async ({
  page,
}) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto('/catalogo/');
    const links = page.locator('main .catalog-link');
    await expect(links.first()).toBeVisible();
    for (const link of [links.first(), links.nth(12), links.nth(23)]) {
      await link.scrollIntoViewIfNeeded();
      await link.focus();
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => {
          const focus = document.activeElement;
          if (!focus || focus === document.body) return false;
          return [...focus.getClientRects()].some((rect) => {
            const left = Math.max(0, rect.left);
            const right = Math.min(innerWidth, rect.right);
            const top = Math.max(0, rect.top);
            const bottom = Math.min(innerHeight, rect.bottom);
            if (right <= left || bottom <= top) return false;
            const hit = document.elementFromPoint(
              (left + right) / 2,
              (top + bottom) / 2,
            );
            return focus.contains(hit);
          });
        }),
        'Foco visible a ' + width + ' px',
      ).toBe(true);
    }
  }
});

test('el flujo de cotización vuelve a fluir a 320 px sin perder títulos @a11y', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  for (const path of [
    '/catalogo/',
    '/producto/cinta-satinada-100m/',
    '/carrito/',
    '/cotizacion/',
    '/coordinar/',
    '/revisar/',
    '/admin/',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(320);
  }
});

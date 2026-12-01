import { expect, test } from './fixture';
import { pages } from './pages';

for (const { id, path, heading } of pages) {
  test(`${heading} cabe en pantalla y conserva su aspecto al recargar @visual`, async ({
    page,
  }, testInfo) => {
    await page.goto(path);
    const title = page.getByRole('heading', { level: 1, name: heading });
    await expect(title).toBeInViewport({ ratio: 1 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);

    const referencePath = testInfo.outputPath(`${id}-referencia.png`);
    const reloadPath = testInfo.outputPath(`${id}-recarga.png`);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const before = await page.screenshot({
      animations: 'disabled',
      caret: 'hide',
      path: referencePath,
    });

    await page.reload();
    await expect(title).toBeInViewport({ ratio: 1 });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const after = await page.screenshot({
      animations: 'disabled',
      caret: 'hide',
      path: reloadPath,
    });
    expect(
      after.equals(before),
      'La recarga debe conservar la captura de la página',
    ).toBe(true);
  });
}

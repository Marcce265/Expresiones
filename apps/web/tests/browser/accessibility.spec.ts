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

import { expect, test } from './fixtures';

const slow = { timeout: 25_000 };

for (const width of [390, 1366]) {
	test(`Shalom: avisa si la agencia es chica y ofrece otra cercana (${width}px)`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/producto/coronitas-decorativas');
		await page.getByTestId('add-to-cart').click(slow);
		await page.waitForTimeout(300);
		await page.goto('/coordinar');
		await page.getByTestId('delivery-shalom').click(slow);
		for (const name of ['Departamento', 'Provincia', 'Distrito']) {
			await page.getByRole('combobox', { name }).click();
			await page.getByRole('option', { name: 'Ica', exact: true }).click();
		}
		const results = page.getByTestId('agency-results');
		await expect(results.getByTestId('agency-limit').first()).toHaveText('Solo paquetes chicos, hasta 5 kg');
		await expect(page.getByTestId('agency-tight')).toHaveCount(0);

		await results.getByRole('radio').first().check({ force: true });
		const notice = page.getByTestId('agency-tight');
		await expect(notice).toContainText('recibe paquetes de hasta 5 kg y del tamaño de una caja de 30 × 24 × 20 cm');
		await page.getByTestId('agency-roomier').click();
		// Queda elegida la otra, con su distrito, y el aviso se retira.
		await expect(notice).toHaveCount(0);
		await expect(results.getByRole('radio', { checked: true })).toHaveCount(1);
		await expect(results.locator('label').filter({ has: page.locator('input:checked') }).getByTestId('agency-limit')).toHaveText(/^Recibe (hasta (75|200) kg|paquetes de cualquier tamaño)$/);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	});
}

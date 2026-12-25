import { expect, test } from './fixtures';

const slow = { timeout: 25_000 };

for (const width of [320, 360, 390, 1366]) {
	test(`Shalom: el límite va en una frase y nada se sale de la tarjeta (${width}px)`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/producto/coronitas-decorativas');
		await page.getByTestId('add-to-cart').click(slow);
		await page.waitForTimeout(300);
		await page.goto('/coordinar');
		await page.getByTestId('delivery-shalom').click(slow);
		for (const [name, option] of [['Departamento', 'Lima'], ['Provincia', 'Huaura'], ['Distrito', 'Huacho']] as const) {
			await page.getByRole('combobox', { name }).click();
			await page.getByRole('option', { name: option, exact: true }).click();
		}
		const small = page.getByTestId('agency-results').locator('label').filter({ hasText: 'Indacochea' });
		const large = page.getByTestId('agency-results').locator('label').filter({ hasText: 'San Martín' });
		await expect(small.getByTestId('agency-limit')).toHaveText('Recibe hasta 25 kg. Si pesa más, elige otra agencia cercana');
		await expect(large.getByTestId('agency-limit')).toHaveText('Recibe paquetes de cualquier tamaño');
		await small.click();
		const open = page.getByRole('button', { name: 'Ver mapa' });
		if (await open.count()) await open.click();
		await expect(page.getByTestId('shalom-map')).toHaveAttribute('data-base', 'streets', slow);
		// La tarjeta recorta lo que sobra, así que se mide pieza por pieza.
		const outside = await page.getByTestId('shalom-picker').evaluate((picker) => {
			const card = picker.parentElement!;
			const limit = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight) + 0.5;
			return [...picker.querySelectorAll('*')].filter((node) => !node.closest('.leaflet-container') && node.getBoundingClientRect().right > limit).map((node) => `${node.tagName} ${node.textContent?.trim().slice(0, 30)}`);
		});
		expect(outside).toEqual([]);
	});
}

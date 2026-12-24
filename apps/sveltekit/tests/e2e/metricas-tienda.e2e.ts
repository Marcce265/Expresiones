import { expect, test } from './fixtures';

const slow = { timeout: 15_000 };

test('métricas nuevas: categoría y búsqueda se cuentan una sola vez por sesión', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	const events: { event: string; key: string }[] = [];
	await page.route('**/rest/v1/rpc/record_*', async (route) => {
		const body = route.request().postDataJSON() as { p_event?: string; p_key?: string };
		if (body.p_event) events.push({ event: body.p_event, key: body.p_key ?? '' });
		await route.fulfill({ status: 204, body: '' });
	});

	await page.goto('/catalogo?categoria=korean_paper');
	await expect.poll(() => events.filter((e) => e.event === 'category_view')).toEqual([{ event: 'category_view', key: 'korean_paper' }]);
	// Volver a la misma categoría en la sesión no cuenta de nuevo; no se contó «materials» por defecto.
	await page.goto('/catalogo?categoria=korean_paper');
	await page.waitForTimeout(800);
	expect(events.filter((e) => e.event === 'category_view')).toHaveLength(1);

	await page.goto('/catalogo?categoria=materials');
	await expect.poll(() => events.filter((e) => e.event === 'category_view').map((e) => e.key)).toEqual(['korean_paper', 'materials']);

	// Búsqueda: al escribir cuenta solo tras la pausa, y una vez aunque se envíe después.
	await page.locator('[data-testid="open-search"]:visible').click();
	const box = page.getByRole('searchbox', { name: 'Buscar productos' });
	await expect(box).toBeVisible(slow);
	await box.pressSequentially('cinta', { delay: 40 });
	expect(events.filter((e) => e.event === 'search')).toEqual([]);
	await expect.poll(() => events.filter((e) => e.event === 'search'), { timeout: 5000 }).toEqual([{ event: 'search', key: 'cinta' }]);
	await box.press('Enter');
	await page.waitForTimeout(500);
	expect(events.filter((e) => e.event === 'search')).toHaveLength(1);

	// Los datos personales no se cuentan como búsqueda.
	await box.fill('a@correo.com');
	await box.press('Enter');
	await page.waitForTimeout(500);
	expect(events.filter((e) => e.event === 'search')).toHaveLength(1);
});

test('coordinar: cuenta el inicio de coordinación una vez por sesión', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	const events: string[] = [];
	await page.route('**/rest/v1/rpc/record_*', async (route) => {
		const body = route.request().postDataJSON() as { p_event?: string };
		if (body.p_event) events.push(body.p_event);
		await route.fulfill({ status: 204, body: '' });
	});
	await page.goto('/producto/coronitas-decorativas');
	await expect(page.getByTestId('buy-box')).toBeVisible(slow);
	await page.getByTestId('add-to-cart').click();
	await expect(page.getByTestId('cart-badge').filter({ visible: true })).toHaveText('1');
	await page.goto('/coordinar');
	await expect(page.getByTestId('coordination')).toHaveAttribute('data-clarity-mask', 'true', slow);
	await expect.poll(() => events.filter((e) => e === 'checkout_start')).toHaveLength(1);
	await page.reload();
	await expect(page.getByTestId('coordination')).toBeVisible(slow);
	await page.waitForTimeout(600);
	expect(events.filter((e) => e === 'checkout_start')).toHaveLength(1);
});

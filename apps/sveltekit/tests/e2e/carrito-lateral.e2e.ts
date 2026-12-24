import { expect, test, type Page } from './fixtures';

const slow = { timeout: 25_000 };
const viewports = [
	{ name: 'móvil', width: 390, height: 844, maxPanel: 460 },
	{ name: 'escritorio', width: 1366, height: 768, maxPanel: 480 }
];
const ADD = 'Añadir Coronita 3 cm dorada al carrito';

async function openCatalog(page: Page): Promise<void> {
	await page.goto('/catalogo?categoria=materials');
	await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
}
const cartButton = (page: Page) => page.locator('[data-cart-target]:visible');
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Tu carrito' });

for (const vp of viewports) {
	test.describe(`carrito lateral · ${vp.name} ${vp.width}px`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
		});

		test('el botón Carrito abre el panel a un lado, sin salir de la página', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			await expect(page.getByTestId('cart-flyer')).toHaveCount(0, { timeout: 3000 });

			await cartButton(page).click();
			await expect(drawer(page)).toBeVisible();
			await expect(page).toHaveURL(/\/catalogo/);
			await expect(drawer(page)).toHaveAttribute('aria-modal', 'true');
			// Espera a que termine de deslizar: flota a 12 px del borde derecho.
			await expect.poll(async () => Math.round((await drawer(page).boundingBox())!.x + (await drawer(page).boundingBox())!.width)).toBe(vp.width - 12);
			const box = (await drawer(page).boundingBox())!;
			expect(box.width).toBeLessThanOrEqual(vp.maxPanel + 1);
			expect(box.width).toBeLessThan(vp.width * 0.95);
			await expect(drawer(page).getByTestId('cart-line')).toHaveCount(1);
			await expect(drawer(page).getByTestId('cart-subtotal')).toHaveText('S/ 4.00');
			// El fondo no se desplaza.
			expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
			// El foco queda dentro del panel.
			expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
		});

		test('cierra con Esc, con el fondo y con la X, y devuelve el foco al botón', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			const trigger = cartButton(page);

			await trigger.focus();
			await trigger.click();
			await expect(drawer(page)).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(drawer(page)).toHaveCount(0);
			await expect(trigger).toBeFocused();
			expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');

			await trigger.click();
			await expect(drawer(page)).toBeVisible();
			await page.mouse.click(4, 200);
			await expect(drawer(page)).toHaveCount(0);

			await trigger.click();
			await drawer(page).getByTestId('cart-close').click();
			await expect(drawer(page)).toHaveCount(0);
		});

		test('cambia la cantidad, avisa del precio por mayor y sigue a Coordinar', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			await cartButton(page).click();
			const line = drawer(page).getByTestId('cart-line');
			await expect(line.getByTestId('bulk-hint')).toHaveText(/^Te faltan \d+ unidades para pagar S\/ \d+\.\d{2} cada una\.$/);

			await line.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await expect(drawer(page).getByTestId('cart-subtotal')).toHaveText('S/ 8.00');
			await line.getByRole('button', { name: 'Reducir cantidad' }).click();
			await expect(drawer(page).getByTestId('cart-subtotal')).toHaveText('S/ 4.00');

			await drawer(page).getByTestId('drawer-seguir').click();
			await expect(drawer(page)).toHaveCount(0);

			await cartButton(page).click();
			await drawer(page).getByTestId('drawer-coordinar').click();
			await expect(page).toHaveURL(/\/coordinar/, slow);
			await expect(drawer(page)).toHaveCount(0);
		});

		test('quitar la última línea muestra el vacío y /carrito sigue funcionando', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			await cartButton(page).click();
			await drawer(page).getByRole('button', { name: /^Quitar/ }).click();
			await expect(drawer(page).getByTestId('empty-state')).toContainText(/vac[ií][ao]/);
			await expect(drawer(page).getByTestId('drawer-coordinar')).toHaveCount(0);

			await page.goto('/carrito');
			await expect(page.getByTestId('empty-state')).toContainText(/vac[ií][ao]/, slow);
		});

		test('la página /carrito comparte las líneas y el aviso por mayor', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			await page.goto('/carrito');
			await expect(page.getByTestId('cart-line')).toHaveCount(1, slow);
			await expect(page.getByTestId('bulk-hint')).toBeVisible();
			await expect(page.getByTestId('cart-subtotal')).toHaveText('S/ 4.00');
		});

		test('la foto vuela al carrito y se elimina', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: ADD }).click();
			const flyer = page.getByTestId('cart-flyer');
			await expect(flyer).toBeAttached({ timeout: 1500 });
			// Nunca bloquea clics.
			await expect(flyer).toHaveCSS('pointer-events', 'none');
			await expect(flyer).toHaveCount(0, { timeout: 3000 });
			await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('1');
		});

		test('con animaciones reducidas la foto no vuela y el número cambia enseguida', async ({ page }) => {
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await openCatalog(page);
			await page.evaluate(() => {
				const seen = window as unknown as { flew: boolean };
				seen.flew = false;
				new MutationObserver(() => {
					if (document.querySelector('[data-testid="cart-flyer"]')) seen.flew = true;
				}).observe(document.body, { childList: true });
			});
			await page.getByRole('button', { name: ADD }).click();
			await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('1');
			expect(await page.evaluate(() => (window as unknown as { flew: boolean }).flew)).toBe(false);
		});
	});
}

test('con más de 99 unidades el número no tapa la palabra «Carrito»', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto('/producto/coronitas-decorativas');
	await page.getByTestId('tier-row').last().click({ timeout: 25_000 });
	await page.getByTestId('add-to-cart').click();
	const badge = page.locator('[data-testid="cart-badge"]:visible');
	await expect(badge).toHaveText('100');
	const [number, word] = await Promise.all([badge.boundingBox(), cartButton(page).getByText('Carrito', { exact: true }).boundingBox()]);
	expect(number!.x).toBeGreaterThanOrEqual(word!.x + word!.width - 6);
	expect(number!.x + number!.width).toBeLessThanOrEqual(1366);
});

test.describe('carrito lateral · táctil', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('deslizar el panel a la derecha lo cierra', async ({ page }) => {
		await openCatalog(page);
		await page.getByRole('button', { name: ADD }).tap();
		await cartButton(page).tap();
		await expect(drawer(page)).toBeVisible();
		await expect.poll(async () => Math.round((await drawer(page).boundingBox())!.x)).toBeLessThan(80);
		const client = await page.context().newCDPSession(page);
		const y = 300;
		await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y }] });
		for (let x = 200; x <= 380; x += 30) {
			await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
		}
		await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await expect(drawer(page)).toHaveCount(0, { timeout: 3000 });
	});
});

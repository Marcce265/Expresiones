import { expect, test, type Page } from './fixtures';

const slow = { timeout: 25_000 };

async function addToCart(page: Page): Promise<void> {
	await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
	await page.getByTestId('add-to-cart').click();
	await page.waitForTimeout(300);
}

for (const vp of [
	{ name: 'móvil', width: 390, height: 844 },
	{ name: 'escritorio', width: 1366, height: 768 }
]) {
	test.describe(`tienda UX · ${vp.name} ${vp.width}px`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
		});

		test('Coordinar: «Revisar mi cotización» con errores lleva al primer campo con error', async ({ page }) => {
			await addToCart(page);
			await page.goto('/coordinar');
			await expect(page.getByTestId('coordination')).toBeVisible(slow);
			await page.getByTestId('submit-coordination').click();
			const first = page.locator('[data-invalid]').first();
			await expect(first).toBeVisible();
			// Es el primero en orden visual: el campo de nombre, enfocado y a la vista con margen.
			await expect.poll(async () => page.evaluate(() => document.activeElement?.id), { timeout: 4000 }).toMatch(/^field-/);
			await expect
				.poll(async () => {
					const box = await first.boundingBox();
					return box !== null && box.y >= 90 && box.y + box.height <= vp.height - 100;
				}, { timeout: 4000 })
				.toBe(true);
		});

		test('Coordinar: si solo falta aceptar los términos, baja hasta las casillas', async ({ page }) => {
			await addToCart(page);
			await page.goto('/coordinar');
			await expect(page.getByTestId('coordination')).toBeVisible(slow);
			for (const [index, value] of ['Ana', 'Pérez', '999111222'].entries()) {
				await page.locator('[data-testid="contact-fields"] input').nth(index).fill(value);
			}
			const date = page.locator('[data-testid="delivery-calendar"] button[data-date]:not([disabled])').last();
			await date.scrollIntoViewIfNeeded();
			await date.click();
			await page.getByRole('radio', { name: /Gratis/ }).first().click();
			await page.evaluate(() => window.scrollTo(0, 0));
			await page.getByTestId('submit-coordination').scrollIntoViewIfNeeded();
			await page.getByTestId('submit-coordination').click();
			const box = page.getByTestId('consent-box');
			await expect(box).toHaveAttribute('data-invalid', '');
			await expect
				.poll(async () => {
					const rect = await box.boundingBox();
					return rect !== null && rect.y >= 0 && rect.y + rect.height <= vp.height;
				}, { timeout: 4000 })
				.toBe(true);
		});

		test('Aviso: arriba a la derecha en escritorio y arriba a todo el ancho en celular', async ({ page }) => {
			await page.goto('/catalogo?categoria=materials');
			await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
			await page.getByRole('button', { name: 'Añadir CORONITA 3CM DORADA al carrito' }).click();
			const notice = page.getByTestId('notice');
			await expect(notice).toContainText('agregado al carrito');
			await expect(notice.getByRole('button', { name: 'Ver carrito' })).toBeVisible();
			await expect(notice).toHaveAttribute('role', 'status');
			await expect.poll(async () => (await notice.boundingBox())?.y ?? -1, { timeout: 2000 }).toBeLessThan(40);
			const box = (await notice.boundingBox())!;
			if (vp.width >= 1024) {
				expect(box.x + box.width).toBeGreaterThan(vp.width - 24);
				expect(box.width).toBeLessThanOrEqual(381);
			} else {
				expect(box.x).toBeLessThanOrEqual(13);
				expect(box.width).toBeGreaterThan(vp.width - 30);
			}
			// Se cierra con la X.
			await notice.getByTestId('notice-close').click();
			await expect(page.getByTestId('notice')).toHaveCount(0);
		});

		test('Aviso: se va solo a los ~4 s y se pausa con el ratón encima', async ({ page }) => {
			await page.goto('/catalogo?categoria=materials');
			await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
			await page.getByRole('button', { name: 'Añadir CORONITA 3CM DORADA al carrito' }).click();
			const notice = page.getByTestId('notice');
			await expect(notice).toBeVisible();
			await notice.hover();
			await page.waitForTimeout(5000);
			await expect(notice).toBeVisible();
			await page.mouse.move(5, 600);
			await expect(notice).toHaveCount(0, { timeout: 6000 });
		});

		test('Ficha: «Precio por mayor» con escalones seleccionables sin desbordar', async ({ page }) => {
			await page.goto('/producto/coronitas-decorativas');
			const tiers = page.getByTestId('tiers');
			await expect(tiers).toContainText('Precio por mayor', slow);
			const rows = tiers.getByTestId('tier-row');
			const count = await rows.count();
			expect(count).toBeGreaterThan(0);
			const box = (await tiers.boundingBox())!;
			expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
			await rows.nth(0).click();
			await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'true');
			if (count > 1) {
				await rows.nth(count - 1).click();
				await expect(rows.nth(count - 1)).toHaveAttribute('aria-pressed', 'true');
				await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'false');
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		});
	});
}

test('Precarga: dura menos de 2,5 s en total y desaparece sola', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const started = Date.now();
	await page.goto('/?carga=1');
	await expect(page.getByTestId('store-loading')).toBeVisible();
	await expect(page.getByTestId('store-loading')).toHaveCount(0, { timeout: 4000 });
	const elapsed = Date.now() - started;
	// Incluye la carga de la página, por eso el margen sobre los 2,4 s del sello.
	expect(elapsed).toBeLessThan(3200);
});

test('Precarga: si la red tarda, la tienda se muestra igual en ≤ 2,4 s', async ({ page }) => {
	await page.route('**/rest/v1/**', (route) => new Promise((resolve) => setTimeout(() => resolve(route.continue()), 6000)));
	const t0 = Date.now();
	await page.goto('/?carga=1', { waitUntil: 'commit' });
	const loader = page.getByTestId('store-loading');
	await expect(loader).toBeVisible();
	await expect(loader).toHaveCount(0, { timeout: 4000 });
	// Con la red a 6 s, la tienda se ve a los ~2,4 s de iniciar el sello (más el arranque de la página).
	expect(Date.now() - t0).toBeLessThan(3300);
});

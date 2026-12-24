import { expect, test, type Page } from './fixtures';

const slow = { timeout: 25_000 };

async function addToCart(page: Page): Promise<void> {
	await page.goto('/producto/limpiapipas-premium-8mm?variante=verde-militar');
	await page.getByTestId('add-to-cart').click();
	await page.waitForTimeout(300);
}

/** Agregar bien no avisa (basta el número del carrito); pasarse del límite, sí. */
async function hitCartLimit(page: Page): Promise<void> {
	await page.goto('/producto/coronitas-decorativas');
	const box = page.getByTestId('buy-box');
	await expect(box).toBeVisible(slow);
	await box.getByRole('textbox', { name: 'Cantidad' }).fill('500');
	await page.keyboard.press('Enter');
	await page.getByTestId('add-to-cart').click();
	await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('500');
	await page.goto('/catalogo?categoria=materials');
	await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
	await page.getByRole('button', { name: 'Añadir Coronita 3 cm dorada al carrito' }).click();
}

for (const vp of [
	{ name: 'móvil', width: 390, height: 844 },
	{ name: 'escritorio', width: 1366, height: 768 }
]) {
	test.describe(`tienda UX · ${vp.name} ${vp.width}px`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
		});

		test('Coordinar: «Revisar mi pedido» con errores lleva al primer campo con error', async ({ page }) => {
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
			await page.getByRole('radiogroup', { name: 'Horario' }).getByRole('radio').first().click();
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

		test('Aviso: abajo al centro, a la vista y sin tapar el menú', async ({ page }) => {
			await hitCartLimit(page);
			const notice = page.getByTestId('notice');
			await expect(notice).toContainText('límite del carrito');
			await expect(notice).toHaveAttribute('role', 'status');
			await expect
				.poll(async () => {
					const box = (await notice.boundingBox())!;
					// En el celular se apoya sobre el menú flotante; sin él, sobre el borde de la pantalla.
					const dock = await page.getByTestId('bottom-nav').boundingBox();
					const bottom = (dock?.y ?? vp.height) - box.y - box.height;
					return bottom >= 4 && bottom <= 40 && Math.abs(box.x + box.width / 2 - vp.width / 2) < 2 && box.x >= 0;
				}, { timeout: 3000 })
				.toBe(true);
			// Se cierra con la X.
			await notice.getByTestId('notice-close').click();
			await expect(page.getByTestId('notice')).toHaveCount(0);
		});

		test('Aviso: se va solo a los ~4 s y se pausa con el ratón encima', async ({ page }) => {
			await hitCartLimit(page);
			const notice = page.getByTestId('notice');
			await expect(notice).toBeVisible();
			await notice.hover();
			await page.waitForTimeout(5000);
			await expect(notice).toBeVisible();
			await page.mouse.move(5, 600);
			await expect(notice).toHaveCount(0, { timeout: 6000 });
		});

		test('Ficha: «Lleva más y paga menos» con escalones seleccionables sin desbordar', async ({ page }) => {
			await page.goto('/producto/coronitas-decorativas');
			const tiers = page.getByTestId('tiers');
			await expect(tiers).toContainText('Lleva más y paga menos', slow);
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

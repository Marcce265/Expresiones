import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, signIn } from './admin-mock';

test.describe('admin · entrega y formulario (ronda 2)', () => {
	test('horario inválido muestra el error bajo «Hora de fin» y no cierra el diálogo', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Entrega y formulario');
		await page.getByTestId('pickup-hours-3').click();
		const dialog = page.getByTestId('time-range-dialog');
		await dialog.getByTestId('time-start').fill('10:00');
		await dialog.getByTestId('time-end').fill('10:00');
		await page.getByTestId('time-apply').click();
		await expect(dialog).toBeVisible();
		await expect(page.getByTestId('time-end-error')).toContainText('posterior');
		await expect(dialog.getByTestId('time-start')).toHaveValue('10:00');
	});

	test('Escape cierra el diálogo y devuelve el foco; Tab no sale de él', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Entrega y formulario');
		const opener = page.getByTestId('pickup-hours-3');
		await opener.click();
		await expect(page.getByTestId('time-start')).toBeFocused();
		for (let i = 0; i < 8; i++) {
			await page.keyboard.press('Tab');
			expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="time-range-dialog"]'))).toBe(true);
		}
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('time-range-dialog')).toBeHidden();
		await expect(opener).toBeFocused();
	});

	test('quitar un campo pide confirmación', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Entrega y formulario');
		await page.getByTestId('add-field').click();
		await page.getByTestId('field-label').fill('Color preferido');
		await page.getByTestId('field-apply').click();
		const row = page.getByTestId('checkout-field').filter({ hasText: 'Color preferido' });
		await row.getByRole('button', { name: 'Quitar Color preferido' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Conservar campo' }).click();
		await expect(row).toBeVisible();
		await row.getByRole('button', { name: 'Quitar Color preferido' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Quitar campo' }).click();
		await expect(row).toHaveCount(0);
	});

	test('el interruptor de visibilidad mide al menos 44 px y dice Visible/Oculto', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Entrega y formulario');
		const toggle = page.getByTestId('checkout-field').first().getByRole('switch');
		const box = await toggle.boundingBox();
		expect(box!.height).toBeGreaterThanOrEqual(44);
		await expect(toggle).toContainText('Visible');
		await toggle.click();
		await expect(toggle).toContainText('Oculto');
	});

	test('publicar no usa inert y los días activos llevan marca', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page);
		await navigateAdmin(page, 'Entrega y formulario');
		await expect(page.getByTestId('pickup-days').getByRole('button', { name: 'Miércoles' }).locator('svg')).toBeVisible();
		await page.getByTestId('pickup-address').fill('Plaza de prueba 42');
		const publish = page.getByTestId('cart-publish');
		await expect(page.getByTestId('admin-cart')).not.toHaveAttribute('inert', /.*/);
		await publish.click();
		await expect(publish).toBeHidden();
	});
});

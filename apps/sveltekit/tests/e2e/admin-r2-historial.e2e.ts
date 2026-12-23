import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, openCover, signIn, openFullEditor } from './admin-mock';

/**
 * Botón atrás del teléfono o del navegador (NAV-03, EDI-06 y X-*-01 de la auditoría cruzada):
 * nunca sale del panel ni pierde lo escrito sin preguntar, y nunca entra en un bucle.
 */
for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 1366, height: 768 }
]) {
	test.describe(`historial · ${viewport.width}x${viewport.height}`, () => {
		test.use({ viewport });

		const watchErrors = (page: import('@playwright/test').Page) => {
			const errors: string[] = [];
			page.on('pageerror', (error) => errors.push(error.message));
			page.on('console', (message) => {
				if (message.type() === 'error') errors.push(message.text());
			});
			return errors;
		};

		test('atrás recorre las secciones y no sale del panel', async ({ page }) => {
			const errors = watchErrors(page);
			await mockSupabase(page);
			await signIn(page);
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			await navigateAdmin(page, 'Entregas');
			await expect(page.getByTestId('admin-delivery')).toBeVisible();
			await page.goBack();
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			expect(errors).toEqual([]);
		});

		test('con cambios sin publicar pregunta antes de salir y conserva lo escrito', async ({ page }) => {
			const errors = watchErrors(page);
			const state = await mockSupabase(page);
			await signIn(page);
			await navigateAdmin(page, 'Contenido de la web');
			const title = page.getByTestId('text-home.title');
			await title.fill('Texto sin publicar');
			await page.goBack();
			const dialog = page.getByRole('alertdialog', { name: '¿Descartar los cambios?' });
			await expect(dialog).toBeVisible();
			await dialog.getByRole('button', { name: 'Seguir editando' }).click();
			await expect(title).toHaveValue('Texto sin publicar');
			await page.goBack();
			await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar cambios y salir' }).click();
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			expect(state.settingsWrites).toHaveLength(0);
			expect(errors).toEqual([]);
		});

		test('con el editor modificado pregunta, y al seguir editando no pierde nada', async ({ page }) => {
			const errors = watchErrors(page);
			const state = await mockSupabase(page);
			await signIn(page);
			await openFullEditor(page, 'LIMPIAPIPAS PREMIUM');
			const name = page.getByTestId('product-name');
			await name.fill('LIMPIAPIPAS CAMBIADO');
			await page.goBack();
			const dialog = page.getByRole('alertdialog', { name: '¿Descartar los cambios?' });
			await expect(dialog).toBeVisible();
			await dialog.getByRole('button', { name: 'Seguir editando' }).click();
			await expect(name).toHaveValue('LIMPIAPIPAS CAMBIADO');
			await page.goBack();
			await expect(dialog).toBeVisible();
			await dialog.getByRole('button', { name: 'Descartar', exact: true }).click();
			await expect(name).toBeHidden();
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			expect(state.saves).toHaveLength(0);
			expect(errors).toEqual([]);
		});

		test('la ventana se desplaza y cada sección vuelve arriba (diseño aprobado)', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			await page.evaluate(() => window.scrollTo(0, 300));
			await navigateAdmin(page, 'Auditoría');
			await expect(page.getByTestId('admin-audit')).toBeVisible();
			expect(await page.evaluate(() => window.scrollY)).toBe(0);
		});

		test('al cambiar de sección el foco va al título, también en las que cargan después', async ({ page }) => {
			await mockSupabase(page);
			await signIn(page);
			for (const section of ['Entrega y formulario', 'Contenido de la web'] as const) {
				// Diseño aprobado: el título recibe el foco solo si ningún control lo tiene (p. ej. entrada por dirección).
				await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
				await navigateAdmin(page, section);
				await expect(page.getByRole('heading', { level: 1, name: section })).toBeFocused();
			}
		});

		test('atrás desde la pantalla Portada vuelve al Catálogo sin salir', async ({ page }) => {
			const errors = watchErrors(page);
			await mockSupabase(page);
			await signIn(page);
			await openCover(page);
			await expect(page.getByTestId('admin-cover')).toBeVisible();
			await page.goBack();
			await expect(page.getByTestId('admin-cover')).toBeHidden();
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			expect(errors).toEqual([]);
		});
	});
}

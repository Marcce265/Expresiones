import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, signIn } from './admin-mock';

async function open(page: import('@playwright/test').Page, options: Parameters<typeof mockSupabase>[1] = {}) {
	const state = await mockSupabase(page, options);
	await signIn(page);
	await navigateAdmin(page, 'Contenido de la web');
	await expect(page.getByTestId('admin-content')).toBeVisible();
	return state;
}

test.describe('contenido de la web · ronda 2', () => {
	test('WhatsApp: normaliza, muestra el enlace y guarda 51…', async ({ page }) => {
		const state = await open(page);
		await page.getByTestId('content-whatsapp').fill('999 888 777');
		await expect(page.getByText('Así lo verán tus clientes: wa.me/51999888777')).toBeVisible();
		const probe = page.getByTestId('content-whatsapp-test');
		await expect(probe).toHaveAttribute('href', 'https://wa.me/51999888777');
		await expect(probe).toHaveAttribute('target', '_blank');
		await expect(probe).toHaveAttribute('rel', 'noopener noreferrer');
		await page.getByTestId('content-publish').click();
		await expect(page.getByTestId('notice')).toContainText('Contenido actualizado.');
		expect((state.settingsWrites[0].data as Record<string, unknown>).whatsappNumber).toBe('51999888777');
	});

	test('error: foco en el primer campo y resumen; se limpia al corregir', async ({ page }) => {
		const state = await open(page);
		await page.getByTestId('content-whatsapp').fill('123');
		await page.getByTestId('content-brand').fill('');
		await page.getByTestId('content-publish').click();
		await expect(page.getByTestId('content-error-summary')).toHaveText('Hay 2 campos por corregir');
		await expect(page.getByTestId('content-brand')).toBeFocused();
		expect(state.settingsWrites).toHaveLength(0);
		await page.getByTestId('content-brand').fill('Expresiones');
		await expect(page.getByText('Este campo es obligatorio.')).toHaveCount(0);
		await expect(page.getByTestId('content-error-summary')).toHaveText('Hay 1 campo por corregir');
	});

	test('Enter en un campo no publica', async ({ page }) => {
		const state = await open(page);
		await page.getByTestId('content-brand').fill('Otra marca');
		await page.getByTestId('content-brand').press('Enter');
		await page.waitForTimeout(400);
		expect(state.settingsWrites).toHaveLength(0);
		await expect(page.getByTestId('content-change-count')).toHaveText('1 cambio sin publicar');
	});

	test('tras publicar no se pliegan las secciones y el foco vuelve a Publicar', async ({ page }) => {
		await open(page);
		await page.getByTestId('content-section').getByRole('button', { name: /^Catálogo/ }).click();
		await page.getByTestId('text-catalog.emptyTitle').fill('Sin resultados');
		await page.getByTestId('content-publish').click();
		await expect(page.getByTestId('notice')).toContainText('Contenido actualizado.');
		await expect(page.getByTestId('text-catalog.emptyTitle')).toBeVisible();
		await expect(page.getByTestId('text-home.title')).toBeVisible();
		await expect(page.getByTestId('content-publish')).toBeFocused();
	});

	test('sin permiso: aviso persistente con opciones', async ({ page }) => {
		await open(page, { blockConfigWrites: true });
		await page.getByTestId('text-home.title').fill('Otro');
		await page.getByTestId('content-publish').click();
		const alert = page.getByTestId('content-blocked');
		await expect(alert).toHaveAttribute('role', 'alert');
		await expect(alert).toContainText('No se pudo publicar el contenido');
		await page.waitForTimeout(3500);
		await expect(alert).toBeVisible();
		await page.getByTestId('content-drop-mine').click();
		await page.getByRole('button', { name: 'Descartar cambios' }).last().click();
		await expect(page.getByTestId('text-home.title')).toHaveValue('Encuentra lo que necesitas');
	});

	test('descartar cambios con confirmación y contadores', async ({ page }) => {
		await open(page);
		await page.getByTestId('content-brand').fill('Otra marca');
		await page.getByTestId('text-home.title').fill('Un título nuevo');
		await expect(page.getByTestId('content-change-count')).toHaveText('2 cambios sin publicar');
		await page.getByTestId('content-discard').click();
		await page.getByRole('button', { name: 'Seguir editando' }).click();
		await expect(page.getByTestId('content-brand')).toHaveValue('Otra marca');
		await page.getByTestId('content-discard').click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Descartar cambios' }).click();
		await expect(page.getByTestId('content-brand')).toHaveValue('Expresiones');
	});

	test('límite de largo, marca de «no se muestra» y restablecer', async ({ page }) => {
		await open(page);
		await expect(page.getByTestId('content-brand')).toHaveAttribute('maxlength', '40');
		await expect(page.getByTestId('text-home.title')).toHaveAttribute('maxlength', '500');
		await expect(page.getByText('Aún no se muestra en la tienda').first()).toBeVisible();
		await expect(page.getByText(/^Aparece en: Inicio/)).toBeVisible();
		await page.getByTestId('text-home.title').fill('Otro');
		await page.getByTestId('reset-home.title').click();
		// Vuelve al texto de fábrica de la tienda (distinto del guardado en los datos simulados).
		await expect(page.getByTestId('text-home.title')).toHaveValue('Encuentra lo que necesitas para crear y expresar más.');
	});

	test('índice de secciones en una sola fila de 44 px en celular', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page);
		const box = await page.getByRole('navigation', { name: 'Secciones de contenido' }).boundingBox();
		expect(box?.height).toBeCloseTo(44, 0);
	});
});

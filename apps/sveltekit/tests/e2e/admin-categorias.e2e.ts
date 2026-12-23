import { expect, test, type Page } from './fixtures';
import { mockSupabase, quickMenu, type MockState, openFullEditor } from './admin-mock';

/** Categorías en el admin. Supabase va simulado: nada se escribe en la base real. */
async function open(page: Page): Promise<MockState> {
	const state = await mockSupabase(page, { startAal2: true });
	await page.goto('/admin');
	await expect(page.getByTestId('admin-catalog')).toBeVisible();
	return state;
}

const row = (page: Page, name: string) => page.getByTestId('category-row').filter({ has: page.getByTestId('category-name').getByText(name, { exact: true }) });
const names = (page: Page) => page.getByTestId('category-name').allTextContents();

async function create(page: Page, name: string) {
	await page.getByTestId('category-new').click();
	await page.getByTestId('category-name-input').fill(name);
	await page.getByTestId('category-save').click();
}

for (const viewport of [
	{ name: 'celular 390 px', width: 390, height: 844 },
	{ name: 'escritorio 1366 px', width: 1366, height: 768 }
]) {
	test.describe(`admin · Categorías (${viewport.name})`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height } });

		test('la lista sale del menú, con productos y estado; el identificador no se ve', async ({ page }) => {
			await open(page);
			await quickMenu(page, 'Categorías');
			await expect(page.getByRole('heading', { level: 1, name: 'Categorías' })).toBeVisible();
			expect(await names(page)).toEqual(['Materiales', 'Papel Coreano', 'Coronas', 'Ramos', 'Regalos personalizados']);
			await expect(row(page, 'Materiales').getByTestId('category-count')).toHaveText('33 productos');
			await expect(row(page, 'Papel Coreano').getByTestId('category-count')).toHaveText('16 productos');
			await expect(row(page, 'Coronas').getByTestId('category-count')).toHaveText('0 productos');
			await expect(row(page, 'Ramos').getByTestId('category-state')).toHaveText('Visible');
			const text = (await page.getByTestId('admin-categories').innerText()).toLowerCase();
			for (const slug of ['korean_paper', 'personalized_gifts', 'materials']) expect(text).not.toContain(slug);
		});

		test('crear «Cajas»: aparece en la lista, en las pestañas del Catálogo y en el editor; guardar envía category cajas', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await create(page, 'Cajas');
			await expect(row(page, 'Cajas')).toBeVisible();
			await expect(row(page, 'Cajas').getByTestId('category-count')).toHaveText('0 productos');
			expect(state.categoryWrites).toHaveLength(1);
			expect(state.categoryWrites[0].body).toMatchObject({ slug: 'cajas', name: 'Cajas', kind: 'material', active: true, sort_order: 40 });

			await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
			const tabs = page.getByTestId('admin-category-tabs');
			await expect(tabs.getByRole('button', { name: 'Cajas' })).toBeVisible();
			await tabs.getByRole('button', { name: 'Cajas' }).click();
			await expect(page.getByTestId('admin-count')).toHaveText('0 productos');

			// «Nuevo producto» dentro de la pestaña usa esa categoría.
			await openFullEditor(page, null);
			const editor = page.getByTestId('product-editor');
			await expect(editor.getByTestId('product-category').getByRole('button', { name: 'Cajas' })).toHaveAttribute('aria-pressed', 'true');
			await page.getByTestId('product-name').fill('Caja corazón');
			await editor.locator('.tabs').getByRole('button', { name: 'Precios' }).click();
			await page.getByTestId('product-base-price').fill('7.5');
			await page.getByTestId('save-product').click();
			await expect.poll(() => state.saves.length).toBe(1);
			expect(state.saves[0]).toMatchObject({ category: 'cajas', name: 'CAJA CORAZÓN', attributes: { module: 'cajas' } });
		});

		test('el editor lista las categorías reales y guarda el identificador elegido', async ({ page }) => {
			const state = await open(page);
			await openFullEditor(page, 'LIMPIAPIPAS PREMIUM');
			const group = page.getByTestId('product-category');
			await expect(group.getByRole('button')).toHaveText(['Materiales', 'Papel Coreano', 'Coronas', 'Ramos', 'Regalos personalizados']);
			await expect(group.getByRole('button', { name: 'Materiales' })).toHaveAttribute('aria-pressed', 'true');
			await group.getByRole('button', { name: 'Ramos' }).click();
			await page.getByTestId('save-product').click();
			await expect.poll(() => state.saves.length).toBe(1);
			expect(state.saves[0]).toMatchObject({ category: 'bouquets', attributes: { module: 'bouquets' } });
		});

		test('Papel Coreano sigue con su módulo y su grupo al guardar', async ({ page }) => {
			const state = await open(page);
			await page.getByTestId('admin-category-tabs').getByRole('button', { name: 'Papel Coreano' }).click();
			await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
			await openFullEditor(page, /^Editar /);
			await expect(page.getByTestId('product-category').getByRole('button', { name: 'Papel Coreano' })).toHaveAttribute('aria-pressed', 'true');
			await page.getByTestId('product-color').fill('Rosa pálido');
			await page.getByTestId('save-product').click();
			await expect.poll(() => state.saves.length).toBe(1);
			expect(state.saves[0]).toMatchObject({ category: 'korean_paper', attributes: { module: 'korean_paper', catalogGroup: 'Papel Coreano' } });
		});

		test('validación del nombre: vacío, signos, repetido y largo', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await page.getByTestId('category-new').click();
			await page.getByTestId('category-save').click();
			await expect(page.getByTestId('category-error')).toHaveText('Escribe el nombre de la categoría.');
			await page.getByTestId('category-name-input').fill('Cajas <b>');
			await page.getByTestId('category-save').click();
			await expect(page.getByTestId('category-error')).toContainText('< > { }');
			await page.getByTestId('category-name-input').fill('  papel   CORÉANO ');
			await page.getByTestId('category-save').click();
			await expect(page.getByTestId('category-error')).toContainText('Ya tienes una categoría con ese nombre');
			await expect(page.getByTestId('category-name-input')).toHaveAttribute('maxlength', '60');
			expect(state.categoryWrites).toHaveLength(0);
		});

		test('nombres repetidos obtienen otro identificador interno (-2)', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await create(page, 'Cajas de regalo');
			await expect(row(page, 'Cajas de regalo')).toBeVisible();
			await row(page, 'Cajas de regalo').getByRole('button', { name: /^Renombrar/ }).click();
			await page.getByTestId('category-name-input').fill('Cajas');
			await page.getByTestId('category-save').click();
			await create(page, 'Cajas de regalo');
			await expect(page.getByTestId('category-name').filter({ hasText: 'Cajas de regalo' })).toHaveCount(1);
			const writes = state.categoryWrites.filter((write) => write.op === 'insert').map((write) => write.body?.slug);
			expect(writes).toEqual(['cajas-de-regalo', 'cajas-de-regalo-2']);
		});

		test('renombrar guarda solo el nombre', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await row(page, 'Coronas').getByRole('button', { name: /^Renombrar/ }).click();
			await expect(page.getByTestId('category-name-input')).toHaveValue('Coronas');
			await page.getByTestId('category-name-input').fill('Coronas de flores');
			await page.getByTestId('category-save').click();
			await expect(row(page, 'Coronas de flores')).toBeVisible();
			expect(state.categoryWrites.at(-1)).toMatchObject({ op: 'update', body: { name: 'Coronas de flores' } });
			// También se ve en las pestañas del Catálogo.
			await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
			await expect(page.getByTestId('admin-category-tabs').getByRole('button', { name: 'Coronas de flores' })).toBeVisible();
		});

		test('subir y bajar cambia el orden en la lista y en las pestañas', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await row(page, 'Papel Coreano').getByRole('button', { name: /^Subir/ }).click();
			await expect.poll(() => names(page)).toEqual(['Papel Coreano', 'Materiales', 'Coronas', 'Ramos', 'Regalos personalizados']);
			expect(state.categoryWrites.map((write) => write.body)).toEqual([{ sort_order: 10 }, { sort_order: 12 }]);
			await expect(page.getByRole('button', { name: /^Subir Papel Coreano/ })).toBeDisabled();
			await row(page, 'Regalos personalizados').getByRole('button', { name: /^Bajar/ }).isDisabled();
			await row(page, 'Materiales').getByRole('button', { name: /^Bajar/ }).click();
			await expect.poll(() => names(page)).toEqual(['Papel Coreano', 'Coronas', 'Materiales', 'Ramos', 'Regalos personalizados']);
			await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
			await expect(page.getByTestId('admin-category-tabs').locator('button')).toHaveText([/^\s*Papel Coreano/, /^\s*Coronas/, /^\s*Materiales/, /^\s*Ramos/, /^\s*Regalos personalizados/]);
		});

		test('ocultar avisa cuántos productos dejan de verse y deja la pestaña al final como «Oculta»', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await row(page, 'Papel Coreano').getByRole('button', { name: /^Ocultar/ }).click();
			const dialog = page.getByTestId('confirm-dialog');
			await expect(dialog).toContainText('Sus 16 productos dejarán de verse en la tienda.');
			await dialog.getByRole('button', { name: 'No, dejarla' }).click();
			expect(state.categoryWrites).toHaveLength(0);
			await row(page, 'Papel Coreano').getByRole('button', { name: /^Ocultar/ }).click();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Sí, ocultar' }).click();
			await expect(row(page, 'Papel Coreano').getByTestId('category-state')).toHaveText('Oculta');
			expect(state.categoryWrites[0]).toMatchObject({ op: 'update', body: { active: false } });

			// Sin productos se oculta sin preguntar.
			await row(page, 'Ramos').getByRole('button', { name: /^Ocultar/ }).click();
			await expect(row(page, 'Ramos').getByTestId('category-state')).toHaveText('Oculta');

			await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
			const tabs = page.getByTestId('admin-category-tabs');
			await expect(tabs.locator('button')).toHaveText([/^\s*Materiales/, /^\s*Coronas/, /^\s*Regalos personalizados/, /^\s*Papel Coreano.*oculto/, /^\s*Ramos.*oculto/]);

			await quickMenu(page, 'Categorías');
			await row(page, 'Papel Coreano').getByRole('button', { name: /^Mostrar/ }).click();
			await expect(row(page, 'Papel Coreano').getByTestId('category-state')).toHaveText('Visible');
		});

		test('una categoría vacía no sustituye a la última con productos activos', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await row(page, 'Papel Coreano').getByRole('button', { name: /^Ocultar/ }).click();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Sí, ocultar' }).click();
			await expect(row(page, 'Papel Coreano').getByTestId('category-state')).toHaveText('Oculta');
			await row(page, 'Materiales').getByRole('button', { name: /^Ocultar/ }).click();
			await expect(row(page, 'Materiales').getByTestId('category-hint')).toBeVisible();
			expect(state.categoryWrites).toHaveLength(1);
		});

		test('no se puede ocultar ni eliminar la última categoría visible', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			for (const name of ['Papel Coreano', 'Coronas', 'Ramos', 'Regalos personalizados']) {
				await row(page, name).getByRole('button', { name: /^Ocultar/ }).click();
				const confirm = page.getByTestId('confirm-dialog');
				if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Sí, ocultar' }).click();
				await expect(row(page, name).getByTestId('category-state')).toHaveText('Oculta');
			}
			const writes = state.categoryWrites.length;
			await row(page, 'Materiales').getByRole('button', { name: /^Ocultar/ }).click();
			await expect(row(page, 'Materiales').getByTestId('category-hint')).toHaveText('Debe quedar al menos una categoría visible en la tienda.');
			expect(state.categoryWrites).toHaveLength(writes);
		});

		test('eliminar: vacía con confirmación; con productos explica qué hacer', async ({ page }) => {
			const state = await open(page);
			await quickMenu(page, 'Categorías');
			await create(page, 'Cajas');
			await expect(row(page, 'Cajas')).toBeVisible();

			await row(page, 'Cajas').getByRole('button', { name: /^Eliminar/ }).click();
			const dialog = page.getByTestId('confirm-dialog');
			await expect(dialog).toContainText('¿Eliminar «Cajas»?');
			await dialog.getByRole('button', { name: 'No, dejarla' }).click();
			await expect(row(page, 'Cajas')).toBeVisible();
			expect(state.categoryWrites.filter((write) => write.op === 'delete')).toHaveLength(0);
			await row(page, 'Cajas').getByRole('button', { name: /^Eliminar/ }).click();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Sí, eliminar' }).click();
			await expect(row(page, 'Cajas')).toHaveCount(0);
			expect(state.categoryWrites.filter((write) => write.op === 'delete')).toHaveLength(1);

			// Con productos: no se llega a pedir nada a la base y se explica.
			await row(page, 'Materiales').getByRole('button', { name: /^Eliminar/ }).click();
			await expect(row(page, 'Materiales').getByTestId('category-hint')).toHaveText('Mueve o elimina sus productos primero.');
			await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
			expect(state.categoryWrites.filter((write) => write.op === 'delete')).toHaveLength(1);
		});

		test('si la base responde 23503 al eliminar se muestra el mismo aviso', async ({ page }) => {
			// Otra persona movió un producto a una categoría que aquí se ve vacía: la base lo impide.
			const state = await mockSupabase(page, { startAal2: true });
			await page.goto('/admin');
			await expect(page.getByTestId('admin-catalog')).toBeVisible();
			await quickMenu(page, 'Categorías');
			await page.route('**/rest/v1/categories?*', async (route) => {
				if (route.request().method() !== 'DELETE') return route.fallback();
				state.categoryWrites.push({ op: 'delete', id: 'x', body: null });
				return route.fulfill({ status: 409, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '23503', message: 'violates foreign key constraint', details: null, hint: null }) });
			});
			await row(page, 'Coronas').getByRole('button', { name: /^Eliminar/ }).click();
			await page.getByTestId('confirm-dialog').getByRole('button', { name: 'Sí, eliminar' }).click();
			await expect(row(page, 'Coronas').getByTestId('category-hint')).toHaveText('Mueve o elimina sus productos primero.');
			await expect(row(page, 'Coronas')).toBeVisible();
		});

		test('sin permiso se avisa y la lista no cambia', async ({ page }) => {
			const state = await mockSupabase(page, { startAal2: true, categoryWriteError: true });
			await page.goto('/admin');
			await expect(page.getByTestId('admin-catalog')).toBeVisible();
			await quickMenu(page, 'Categorías');
			await create(page, 'Cajas');
			await expect(page.getByTestId('category-error')).toContainText('No se pudo crear la categoría');
			expect(state.categoryWrites).toHaveLength(1);
			await page.getByRole('button', { name: 'Cerrar' }).click();
			await expect(row(page, 'Cajas')).toHaveCount(0);
		});

		test('Actividad usa el nombre de la categoría de la tabla', async ({ page }) => {
			const day = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
			await mockSupabase(page, { startAal2: true, counts: [{ day, event: 'category_view', item_key: 'materials', count: 4 }, { day, event: 'category_view', item_key: 'bouquets', count: 2 }] });
			await page.goto('/admin');
			await expect(page.getByTestId('admin-catalog')).toBeVisible();
			await quickMenu(page, 'Actividad');
			const block = page.getByTestId('activity-categories');
			await expect(block).toContainText('Materiales');
			await expect(block).toContainText('Ramos');
		});
	});
}

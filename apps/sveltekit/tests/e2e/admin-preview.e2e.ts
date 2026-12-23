import { openFullEditor } from './admin-mock.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test } from './fixtures';

/**
 * La vista local de la dueña (`scripts/admin-preview.mjs`) debe guardar como la base real:
 * quitar una variante y guardar la borra, y sigue borrada al recargar.
 * Antes solo actualizaba nombre/código/estado y la variante "volvía" (incidente 18-12).
 */
const port = 5174;
const base = `http://127.0.0.1:${port}`;
let server: ChildProcess;

test.beforeAll(async () => {
	server = spawn(process.execPath, ['scripts/admin-preview.mjs'], { env: { ...process.env, ADMIN_PREVIEW_PORT: String(port) }, stdio: 'pipe' });
	for (let i = 0; i < 50; i++) {
		try {
			if ((await fetch(`${base}/admin`)).ok) return;
		} catch {
			/* aún arrancando */
		}
		await new Promise((r) => setTimeout(r, 200));
	}
	throw new Error('La vista local no arrancó');
});
test.afterAll(() => {
	server?.kill();
});

test('vista local: quitar una variante y guardar la borra de verdad', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 900 });
	await page.goto(`${base}/admin`);
	const openEditor = async () => {
		await page.locator('.dock-nav button[aria-label="Catálogo"]').click();
		await openFullEditor(page, 'LIMPIAPIPAS PREMIUM');
		await page.getByTestId('product-editor').locator('.tabs').getByRole('button', { name: 'Variantes' }).click();
		await expect(page.getByTestId('variant-tile').first()).toBeVisible();
	};
	await openEditor();
	const tiles = page.getByTestId('variant-tile');
	const before = await tiles.count();
	const removed = await tiles.first().getByTestId('variant-name').inputValue();
	await tiles.first().getByTestId('variant-remove').click();
	await page.getByTestId('confirm-dialog').locator('.solid').click();
	await expect(tiles).toHaveCount(before - 1);
	await page.getByTestId('save-product').click();
	await expect(page.getByTestId('notice')).toContainText('Producto actualizado');

	await page.reload();
	await openEditor();
	await expect(tiles).toHaveCount(before - 1);
	const names = await tiles.getByTestId('variant-name').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
	expect(names).not.toContain(removed);
});

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

/** Snapshot simulado (no toca ninguna base): Papel Coreano, Coronas (vacía) y «Cajas» con una familia. */
const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-small.json', 'utf8'));
const materialsId = '8ee64c1b-17d7-4d46-b968-aa6d36dacdd4';
const paperId = '11111111-1111-4111-8111-111111111111';
const crownsId = '22222222-2222-4222-8222-222222222222';
const cajasId = '33333333-3333-4333-8333-333333333333';
const category = (id: string, slug: string, name: string, sort: number) => ({
	id, slug, name, kind: 'material', description: '', active: true, sort_order: sort, cover_path: null
});
snapshot.version = 987654;
snapshot.categories = [
	category(materialsId, 'materials', 'Materiales', 10),
	category(cajasId, 'cajas', 'Cajas', 11),
	category(paperId, 'korean_paper', 'Papel Coreano', 12),
	category(crownsId, 'crowns', 'Coronas', 14)
];
for (const family of snapshot.families) {
	if (family.slug.startsWith('papel-coreano')) family.category_id = paperId;
}
const template = snapshot.families.find((family: { slug: string }) => family.slug === 'maquina-cortadora');
snapshot.families.push({ ...template, id: 'fam-caja-kraft', slug: 'caja-kraft', name: 'Caja kraft', category_id: cajasId, sort_order: 999 });

async function mockCatalog(page: Page): Promise<void> {
	const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
	await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: snapshot.version }])));
	await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(snapshot)));
	await page.route('**/rest/v1/product_popularity*', (route) => route.fulfill(json([])));
	await page.route('**/rest/v1/availability*', (route) => route.fulfill(json([])));
}

const slow = { timeout: 25_000 };

test.describe('categorías dinámicas en la tienda', () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await mockCatalog(page);
	});

	test('la categoría «Cajas» aparece sola, en orden, y su producto se muestra al tocarla', async ({ page, sent }) => {
		await page.goto('/catalogo?categoria=materials');
		await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);

		const chips = page.getByRole('group', { name: 'Secciones del catálogo' }).getByRole('button');
		// Coronas no tiene familias: no aparece. El orden sigue sort_order (10, 11, 12).
		// Primero se pinta la copia guardada y luego llega el catálogo nuevo: hay que esperarlo.
		await expect(chips).toHaveText(['Materiales', 'Cajas', 'Papel Coreano'], slow);

		await page.getByRole('button', { name: 'Cajas' }).click();
		await expect(page).toHaveURL(/categoria=cajas/);
		await expect(page.getByRole('button', { name: 'Cajas', pressed: true })).toBeVisible();
		const cards = page.getByTestId('catalog-grid').getByTestId('product-card');
		await expect(cards).toHaveCount(1);
		await expect(cards.first()).toContainText('Caja kraft');
		await expect(page).toHaveTitle(/Cajas · Catálogo/);

		await expect.poll(() => sent.filter((write) => write.url.includes('record_commerce_event')).map((write) => JSON.stringify(write.body))).toContain(
			JSON.stringify({ p_event: 'category_view', p_key: 'cajas' })
		);
	});

	test('?categoria=cajas funciona directo; una categoría inexistente o vacía abre la primera', async ({ page }) => {
		await page.goto('/catalogo?categoria=cajas');
		await expect(page.getByRole('button', { name: 'Cajas', pressed: true })).toBeVisible(slow);
		await expect(page.getByTestId('catalog-grid').getByTestId('product-card')).toHaveCount(1);

		await page.goto('/catalogo?categoria=crowns');
		await expect(page.getByRole('button', { name: 'Materiales', pressed: true })).toBeVisible(slow);
		await page.goto('/catalogo?categoria=no-existe');
		await expect(page.getByRole('button', { name: 'Materiales', pressed: true })).toBeVisible(slow);
	});

	test('el menú de arriba lista Cajas en escritorio', async ({ page }) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto('/catalogo?categoria=cajas');
		await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
		const nav = page.locator('nav:visible').first();
		await expect(nav.getByRole('link', { name: 'Cajas' })).toHaveAttribute('aria-current', 'page');
		await expect(nav.getByRole('link', { name: 'Papel Coreano' })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Cajas' })).toHaveAttribute('href', '/catalogo?categoria=cajas');
	});
});

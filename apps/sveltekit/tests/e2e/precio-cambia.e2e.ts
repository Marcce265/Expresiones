import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

/** Al cambiar un precio en el panel, lo demás (descuentos, ofertas, carrito) se calcula solo: nada va escrito a mano. */
type Row = Record<string, unknown>;
interface Snapshot {
	version: number;
	families: Row[];
	familyPriceTiers: Row[];
	presentations: Row[];
}
const base = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as Snapshot;
const slow = { timeout: 25_000 };

/** Coronita: de S/ 4.00 a S/ 10.00, y la docena a S/ 4.00 (−60 %). Alambre: el paquete de 100 a S/ 16.00 (−50 %). */
function changed(): Snapshot {
	const next = structuredClone(base);
	const crown = next.families.find((family) => family.slug === 'coronitas-decorativas')!;
	crown.base_price = 10;
	next.familyPriceTiers = [...next.familyPriceTiers.filter((tier) => tier.family_id !== crown.id), { family_id: crown.id, min_qty: 12, unit_price: 4, label: 'DOCENA' }];
	const wire = next.families.find((family) => family.slug === 'alambre-floral')!;
	next.presentations.find((pack) => pack.family_id === wire.id && pack.key === 'pack-100')!.price = 16;
	return next;
}

test.use({ viewport: { width: 390, height: 844 } });

test('cambia un precio y cambian la ficha, el inicio, las ofertas, el catálogo y el carrito ya lleno', async ({ page }) => {
	let current: Snapshot = { ...base, version: 900_000 };
	const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
	await page.route('**/rest/v1/catalog_metadata*', (route) => route.fulfill(json([{ version: current.version }])));
	await page.route('**/rest/v1/rpc/get_storefront_snapshot*', (route) => route.fulfill(json(current)));
	await page.route('**/rest/v1/product_popularity*', (route) => route.fulfill(json([])));
	const main = (target: Page) => target.locator('main');

	await page.goto('/producto/coronitas-decorativas');
	await expect(main(page)).toContainText('S/ 4.00', slow);
	await page.getByTestId('add-to-cart').click();
	await expect(page.locator('[data-testid="cart-badge"]:visible')).toHaveText('1');

	current = { ...changed(), version: 900_001 };
	await page.reload();
	await expect(main(page)).toContainText('S/ 10.00', slow);
	await expect(main(page)).toContainText('−60%');

	await page.goto('/');
	await expect(page.getByTestId('home-hero')).toContainText('Hasta −60% por mayor', slow);
	await expect(page.getByTestId('home-hero')).toContainText('S/ 10.00');
	await expect(page.getByTestId('home-deals').getByRole('listitem').filter({ hasText: 'Coronita' })).toContainText('−60%');

	await page.goto('/catalogo');
	const card = (name: string) => page.getByTestId('catalog-grid').getByTestId('product-card').filter({ hasText: name }).first();
	await expect(card('Coronita 3 cm dorada')).toContainText('S/ 10.00', slow);
	await expect(card('Coronita 3 cm dorada').getByTestId('card-deal')).toHaveText('Hasta −60%');
	await expect(card('Alambre floral').getByTestId('card-deal')).toHaveText('Hasta −50%');

	await page.goto('/carrito');
	await expect(main(page)).toContainText('S/ 10.00', slow);
	await expect(main(page)).toContainText('para pagar S/ 4.00 cada una');
});

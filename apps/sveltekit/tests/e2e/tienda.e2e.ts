import { expect, test, type Page } from './fixtures';

const viewports = [
	{ name: 'móvil', width: 390, height: 844 },
	{ name: 'tableta', width: 768, height: 1024 },
	{ name: 'escritorio', width: 1366, height: 768 }
];

const slow = { timeout: 25_000 };

async function openCatalog(page: Page, query = 'categoria=materials'): Promise<void> {
	await page.goto(`/catalogo?${query}`);
	await expect(page.getByTestId('catalog-grid')).toBeVisible(slow);
}

const badge = (page: Page) => page.locator('[data-testid="cart-badge"]:visible');

for (const vp of viewports) {
	test.describe(`${vp.name} ${vp.width}x${vp.height}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
		});

		test('catálogo: secciones, tarjetas, buscador y estado sin resultados', async ({ page }) => {
			await openCatalog(page);
			const cards = page.getByTestId('catalog-grid').getByTestId('product-card');
			expect(await cards.count()).toBeGreaterThan(10);
			await expect(cards.first()).toContainText(/S\/ \d+\.\d{2}/);
			await expect(page.getByRole('button', { name: 'Materiales', pressed: true })).toBeVisible();

			// Filtro por sección.
			await page.getByRole('button', { name: 'Papel Coreano' }).click();
			await expect(page).toHaveURL(/categoria=korean_paper/);
			await expect(page.getByRole('button', { name: 'Papel Coreano', pressed: true })).toBeVisible();
			await expect(page.getByTestId('catalog-grid').getByTestId('product-card').first()).toContainText(/PAPEL COREANO/);

			// Buscador: sin resultados y limpiar.
			await page.getByRole('searchbox', { name: 'Buscar en el catálogo' }).fill('zzzzzz');
			await expect(page.getByTestId('empty-state')).toContainText('No encontramos productos', slow);
			await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
			await expect(page.getByTestId('catalog-grid')).toBeVisible();

			// Buscador con resultados dentro de la sección.
			await page.getByRole('button', { name: 'Materiales' }).click();
			await page.getByRole('searchbox', { name: 'Buscar en el catálogo' }).fill('floratape');
			await page.keyboard.press('Enter');
			await expect(page.getByTestId('catalog-grid').getByTestId('product-card').first()).toContainText(/FLORATAPE/i);
		});

		test('familia Limpiapipas: todas las variantes visibles y sin precio repetido', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('link', { name: 'LIMPIAPIPAS PREMIUM' }).click();
			await expect(page).toHaveURL(/familia=limpiapipas-premium-8mm/);
			await expect(page.getByTestId('family-overview')).toBeVisible();
			await expect(page.getByTestId('family-prices')).toContainText('Mismos precios para todas las opciones');
			await expect(page.getByText('Elige un color')).toBeVisible();

			const badgeText = await page.getByTestId('description-card').getByText(/^OPCIONES: \d+ TONOS$/).innerText();
			const expected = Number(/\d+/.exec(badgeText)![0]);
			expect(expected).toBeGreaterThanOrEqual(34);
			const cards = page.getByTestId('catalog-grid').getByTestId('product-card');
			await expect(cards).toHaveCount(expected);
			// El precio es compartido: las tarjetas de la familia no lo repiten.
			await expect(cards.first()).not.toContainText('S/');
			await expect(cards.first().getByRole('button', { name: /al carrito/ })).toBeVisible();

			// El buscador filtra por color dentro de la familia.
			await page.getByRole('searchbox', { name: 'Buscar en el catálogo' }).fill('verde militar');
			// El filtro espera 450 ms tras la última tecla.
			await expect.poll(() => cards.count(), slow).toBeLessThan(expected);
			await expect(cards.first()).toContainText('VERDE MILITAR');

			// Volver a la sección.
			await page.getByRole('button', { name: 'Volver' }).click();
			await expect(page).toHaveURL(/\/catalogo\?categoria=materials$/);
			await expect(page.getByTestId('family-overview')).toBeHidden();
		});

		test('producto único: detalle, precio y añadir al carrito sube el contador', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('link', { name: 'CORONITA 3CM DORADA' }).click();
			await expect(page).toHaveURL(/\/producto\/coronitas-decorativas/);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('CORONITA 3CM DORADA');
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 4.00');
			await expect(page.getByTestId('availability')).toContainText('Disponible');
			const tiersBox = page.getByTestId('tiers');
			await expect(tiersBox).toContainText('Ahorra por mayor');
			await expect(tiersBox.getByTestId('tier-row').first()).toContainText(/\d+ o más · S\/ [\d.]+ c\/u/);
			await expect(tiersBox.getByTestId('tier-row').first()).toContainText(/ahorras \d+%/);
			// Con 1 unidad ninguna escala está vigente y el mensaje invita a llevar más.
			await expect(tiersBox.locator('[aria-pressed="true"]')).toHaveCount(0);
			await expect(page.getByTestId('tiers-hint')).toContainText(/Lleva \d+ más y paga S\/ [\d.]+ c\/u/);
			// Tocar una escala pone esa cantidad, la resalta y avisa que ya aplica.
			const rows = tiersBox.getByTestId('tier-row');
			const last = rows.last();
			await last.click();
			await expect(last).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByTestId('tiers-hint')).toHaveText('¡Ya tienes el precio por mayor!');
			await page.getByRole('button', { name: 'Reducir cantidad' }).click();
			await expect(page.getByTestId('tiers-hint')).not.toBeEmpty();
			await page.reload();
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 4.00', slow);
			await expect(badge(page)).toHaveCount(0);

			// Cantidad: el total del botón se recalcula con las escalas.
			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await expect(page.getByTestId('add-to-cart')).toContainText('Añadir al carrito · S/ 8.00');
			await page.getByRole('button', { name: 'Reducir cantidad' }).click();
			await page.getByTestId('add-to-cart').click();

			await expect(page.getByTestId('notice')).toContainText('1 × CORONITA 3CM DORADA agregado a tu carrito.');
			await expect(badge(page)).toHaveText('1');
			// Como `Navigator.pop`: vuelve a la lista de la sección.
			await expect(page).toHaveURL(/\/catalogo\?categoria=materials$/);

			// El aviso abre el carrito lateral (sin salir del catálogo), con la línea y el subtotal.
			await page.getByTestId('notice').getByRole('button', { name: 'Ver' }).click();
			const drawer = page.getByRole('dialog', { name: 'Tu carrito' });
			await expect(drawer).toBeVisible();
			await expect(page).toHaveURL(/\/catalogo\?categoria=materials$/);
			await expect(drawer.getByTestId('cart-lines')).toContainText('CORONITA 3CM DORADA');
			await expect(drawer.getByTestId('cart-subtotal')).toHaveText('S/ 4.00');
			await expect(badge(page)).toHaveText('1');
		});

		test('tarjeta con botón del carrito: añade sin salir del catálogo y persiste al recargar', async ({ page }) => {
			await openCatalog(page);
			await page.getByRole('button', { name: 'Añadir CORONITA 3CM DORADA al carrito' }).click();
			await expect(page.getByTestId('notice')).toContainText('CORONITA 3CM DORADA agregado al carrito.');
			await expect(badge(page)).toHaveText('1');
			// Ya en el carrito, la tarjeta muestra el selector − cantidad +.
			await expect(page.getByRole('button', { name: 'Añadir CORONITA 3CM DORADA al carrito' })).toHaveCount(0);
			await page.getByRole('button', { name: 'Agregar uno de CORONITA 3CM DORADA' }).click();
			await expect(badge(page)).toHaveText('2');
			await page.reload();
			await expect(badge(page)).toHaveText('2', slow);
			const card = page.getByTestId('product-card').filter({ hasText: 'CORONITA 3CM DORADA' }).first();
			await expect(card.getByTestId('card-qty')).toHaveText('2');
			await page.getByRole('button', { name: 'Quitar uno de CORONITA 3CM DORADA' }).click();
			await page.getByRole('button', { name: 'Quitar uno de CORONITA 3CM DORADA' }).click();
			// En 0 sale del carrito y vuelve el botón de añadir.
			await expect(page.getByRole('button', { name: 'Añadir CORONITA 3CM DORADA al carrito' })).toBeVisible();
			await expect(badge(page)).toHaveCount(0);
		});

		test('la tarjeta con escalas muestra la etiqueta «Por mayor» sin desbordar a 360 px', async ({ page }) => {
			await page.setViewportSize({ width: 360, height: 780 });
			await openCatalog(page);
			const card = page.getByTestId('product-card').filter({ hasText: 'CORONITA 3CM DORADA' }).first();
			const badgeEl = card.getByTestId('bulk-badge');
			await expect(badgeEl).toHaveText(/Por mayor −\d+%/);
			await expect(card.locator('[data-fly-source]')).toHaveCount(1);
			const [photo, tag, add] = await Promise.all([
				card.locator('.photo').boundingBox(),
				badgeEl.boundingBox(),
				card.getByRole('button', { name: /al carrito/ }).boundingBox()
			]);
			if (!photo || !tag || !add) throw new Error('Faltan cajas de la tarjeta.');
			expect(tag.x).toBeGreaterThanOrEqual(photo.x);
			expect(tag.x + tag.width).toBeLessThanOrEqual(photo.x + photo.width + 0.5);
			// No tapa el botón del carrito (que vive bajo la foto).
			expect(tag.y + tag.height).toBeLessThanOrEqual(add.y);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
			await page.screenshot({ path: 'test-results/bulk-card-360.png' });
		});

		test('tocar la foto de la tarjeta abre la ficha del producto', async ({ page }) => {
			await openCatalog(page);
			const card = page.getByTestId('product-card').filter({ hasText: 'CORONITA 3CM DORADA' }).first();
			// La foto deja pasar el toque al enlace: se pulsa en su centro como lo haría un dedo.
			const box = await card.locator('.photo').boundingBox();
			if (!box) throw new Error('La foto no está en pantalla.');
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			await expect(page).toHaveURL(/\/producto\//, slow);
		});

		test('alambre floral: presentaciones con sus precios y paquetes completos', async ({ page }) => {
			await page.goto('/producto/alambre-floral');
			const packs = page.getByTestId('presentations');
			await expect(packs).toBeVisible(slow);
			await expect(packs).toContainText('1 kg');
			await expect(packs.getByRole('radio', { name: /1 kg/ })).toContainText('S/ 35.00');
			await expect(packs.getByRole('radio', { name: /25 varillas/ })).toContainText('S/ 8.00');
			await expect(packs.getByRole('radio', { name: /50 varillas/ })).toContainText('S/ 13.00');
			await expect(packs.getByRole('radio', { name: /100 varillas/ })).toContainText('S/ 26.00');
			await expect(page.getByTestId('tiers')).toHaveCount(0);

			await packs.getByRole('radio', { name: /50 varillas/ }).click();
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 13.00');
			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			// 3 paquetes de 50 varillas: precio del paquete por la cantidad, nunca dividido.
			await expect(page.getByTestId('add-to-cart')).toContainText('Añadir al carrito · S/ 39.00');
			await page.getByTestId('add-to-cart').click();
			await expect(badge(page)).toHaveText('3');

			await page.goto('/carrito');
			await expect(page.getByTestId('cart-lines')).toContainText(/por paquete \(50 varillas\)/);
			await expect(page.getByTestId('cart-subtotal')).toHaveText('S/ 39.00');
		});

		test('carrito: cantidad editable, quitar y estado vacío', async ({ page }) => {
			await page.goto('/producto/coronitas-decorativas');
			await page.getByTestId('add-to-cart').click({ timeout: 25_000 });
			await expect(badge(page)).toHaveText('1');
			await page.goto('/carrito');
			const line = page.getByTestId('cart-line');
			await expect(line).toHaveCount(1, slow);
			await line.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await expect(page.getByTestId('cart-subtotal')).toHaveText('S/ 8.00');
			await expect(badge(page)).toHaveText('2');
			await line.getByRole('button', { name: /^Quitar/ }).click();
			await expect(page.getByTestId('empty-state')).toContainText('vacía');
			await expect(badge(page)).toHaveCount(0);
		});
	});
}

test('métricas públicas: vista, añadido y búsqueda sin resultados (silenciosas)', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	const calls: { name: string; body: Record<string, unknown> }[] = [];
	await page.route('**/rest/v1/rpc/record_*', async (route) => {
		calls.push({
			name: route.request().url().split('/').pop()!,
			body: route.request().postDataJSON() as Record<string, unknown>
		});
		// Un fallo del servidor no debe romper nada.
		await route.fulfill({ status: 500, body: '{}' });
	});

	await page.goto('/producto/coronitas-decorativas');
	await expect(page.getByTestId('buy-box')).toBeVisible(slow);
	await page.getByTestId('add-to-cart').click();
	await expect(page.getByTestId('notice')).toBeVisible();
	await expect.poll(() => calls.length).toBeGreaterThanOrEqual(4);
	expect(calls).toContainEqual({
		name: 'record_product_popularity',
		body: { p_product_slug: 'coronitas-decorativas', p_action: 'view', p_quantity: 1 }
	});
	expect(calls).toContainEqual({
		name: 'record_commerce_event',
		body: { p_event: 'product_view', p_key: 'coronitas-decorativas' }
	});
	expect(calls).toContainEqual({
		name: 'record_product_popularity',
		body: { p_product_slug: 'coronitas-decorativas', p_action: 'add', p_quantity: 1 }
	});
	expect(calls).toContainEqual({
		name: 'record_commerce_event',
		body: { p_event: 'product_added', p_key: 'coronitas-decorativas' }
	});

	await openCatalog(page);
	await page.getByRole('searchbox', { name: 'Buscar en el catálogo' }).fill('tul dorado imposible');
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('empty-state')).toBeVisible();
	await expect
		.poll(() => calls.some((call) => call.body.p_event === 'zero_result_search'))
		.toBe(true);
	expect(calls.filter((call) => call.body.p_event === 'zero_result_search')).toEqual([
		{ name: 'record_commerce_event', body: { p_event: 'zero_result_search', p_key: 'tul dorado imposible' } }
	]);
});

test('producto inexistente: aviso y camino al catálogo', async ({ page }) => {
	await page.goto('/producto/no-existe-este-producto');
	await expect(page.getByTestId('empty-state')).toContainText('No encontramos este producto', slow);
	await expect(page.getByRole('link', { name: 'Explorar catálogo' })).toHaveAttribute('href', '/catalogo');
});

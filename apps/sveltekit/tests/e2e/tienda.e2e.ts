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

		test('catálogo: filtros, tarjetas y descuentos a la vista', async ({ page }) => {
			await page.goto('/catalogo');
			const grid = page.getByTestId('catalog-grid');
			await expect(grid).toBeVisible(slow);
			const cards = grid.getByTestId('product-card');
			const all = await cards.count();
			expect(all).toBeGreaterThan(20);
			await expect(cards.first()).toContainText(/S\/ \d+\.\d{2}/);
			const filters = page.getByRole('group', { name: 'Secciones del catálogo' });
			// Entra ya con la primera categoría elegida: no hay «Todo».
			await expect(filters.getByRole('button', { name: 'Materiales', pressed: true })).toBeVisible();

			await filters.getByRole('button', { name: 'Papel Coreano' }).click();
			await expect(page).toHaveURL(/categoria=korean_paper/);
			await expect(filters.getByRole('button', { name: 'Papel Coreano', pressed: true })).toBeVisible();
			await expect(cards.first()).toContainText(/papel coreano/i);
			await expect.poll(() => cards.count()).toBeLessThan(all);

			await filters.getByRole('button', { name: 'Materiales' }).click();
			await expect(page).toHaveURL(/categoria=materials/);
			// Son pocos y se ven todos a la vez, sin deslizar.
			await expect(filters.getByRole('button')).toHaveText(['Materiales', 'Papel Coreano']);
			expect(await filters.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
			// Lo que se vende en paquetes también anuncia su descuento.
			const wire = cards.filter({ hasText: 'Alambre floral' }).first();
			// El porcentaje sale de los precios de hoy: la dueña los cambia desde el panel.
			await expect(wire.getByTestId('card-deal')).toHaveText(/^Hasta −\d+%$/);
			const card = cards.filter({ hasText: 'Coronita 3 cm dorada' }).first();
			await expect(card.getByTestId('card-deal')).toHaveText(/^Hasta −\d+%$/);
			// El descuento se dice una sola vez: en la foto.
			await expect(card).not.toContainText('desde');
		});

		test('una familia es un catálogo: su portada, sus colores como productos y cada uno con su detalle', async ({ page }) => {
			await openCatalog(page);
			await page.getByTestId('product-card').filter({ hasText: 'Limpiapipas premium' }).first().getByRole('heading').click();
			await expect(page).toHaveURL(/\/producto\/limpiapipas-premium-8mm$/);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Limpiapipas premium');
			// La portada es la foto de la familia, no la de un color.
			await expect(page.getByTestId('product-image').locator('img').last()).toHaveAttribute('src', /products\/limpiapipas-premium-8mm\//);
			await expect(page.getByTestId('family-tiers')).toContainText(/Desde 12\s*S\/ 4\.50/);
			await expect(page.getByTestId('buy-box')).toHaveCount(0);
			const cards = page.getByTestId('family-grid').getByTestId('product-card');
			await expect.poll(() => cards.count(), slow).toBeGreaterThanOrEqual(34);
			// Del mismo tamaño que en el catálogo, con su nombre y sin repetir el precio.
			const columns = vp.width <= 760 ? 2 : vp.width <= 1080 ? 3 : 4;
			// Las tarjetas entran con una animación: se mide cuando ya están en su sitio.
			await expect(async () => {
				const [first, next] = await Promise.all([cards.first().boundingBox(), cards.nth(columns).boundingBox()]);
				expect(next!.x).toBeCloseTo(first!.x, 0);
				expect(next!.y).toBeGreaterThan(first!.y);
			}).toPass({ timeout: 5_000 });
			await expect(cards.first()).not.toContainText('S/');
			await expect(cards.first()).toContainText('Disponible');

			await page.getByRole('searchbox', { name: 'Buscar color' }).fill('verde militar');
			await expect(cards).toHaveCount(1);
			// Se suma desde la tarjeta y la familia dice cuánto falta para el descuento.
			await page.getByRole('button', { name: 'Añadir Verde militar al carrito' }).click();
			await expect(cards.getByTestId('stepper-count')).toHaveText('1');
			await expect(page.getByTestId('family-hint')).toHaveText('Te faltan 11 paquetes para pagar S/ 4.50 cada uno.');

			await cards.getByRole('heading').click();
			await expect(page).toHaveURL(/variante=verde-militar/);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Verde militar');
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 5.00');
			await expect(page.getByTestId('already')).toContainText('Ya tienes 1 paquete');
			const others = page.getByTestId('siblings-grid').getByTestId('product-card');
			await others.first().getByRole('heading').click();
			await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Verde militar');
			await expect(page.getByTestId('add-to-cart')).toBeVisible();
			await page.goBack();
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Verde militar');
			await page.getByTestId('back').click();
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Limpiapipas premium');
			await page.getByTestId('back').click();
			await expect(page).toHaveURL(/\/catalogo\?categoria=materials$/);
		});

		test('un enlace antiguo a una familia lleva a su ficha', async ({ page }) => {
			await page.goto('/catalogo?categoria=materials&familia=limpiapipas-premium-8mm');
			await expect(page).toHaveURL(/\/producto\/limpiapipas-premium-8mm/, slow);
		});

		test('producto único: precios por cantidad, y al agregar se queda en la ficha', async ({ page }) => {
			await openCatalog(page);
			await page.getByTestId('product-card').filter({ hasText: 'Coronita 3 cm dorada' }).first().getByRole('heading').click();
			await expect(page).toHaveURL(/\/producto\/coronitas-decorativas/);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coronita 3 cm dorada');
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 4.00');
			const tiers = page.getByTestId('tiers');
			await expect(tiers).toContainText('Lleva más y paga menos');
			const rows = tiers.getByTestId('tier-row');
			await expect(rows.first()).toHaveAttribute('aria-pressed', 'true');
			// Los precios llenan la tabla (8 px de margen interior): la última fila no deja un hueco.
			const [last, table] = await Promise.all([rows.last().boundingBox(), rows.last().locator('..').boundingBox()]);
			expect(Math.abs(last!.x + last!.width - (table!.x + table!.width))).toBeLessThanOrEqual(9);
			await expect(rows.last()).toContainText(/S\/ [\d.]+\s*−\d+%/);
			await expect(page.getByTestId('tiers-hint')).toContainText(/^Te faltan \d+ unidades para pagar S\/ [\d.]+ cada una\.$/);
			await expect(page.getByTestId('buy-box')).not.toContainText(/llevando|sin registro/i);
			// El menú de abajo sigue en la ficha y no tapa la compra.
			if (vp.width <= 760) {
				const [buy, dock] = await Promise.all([page.getByTestId('add-to-cart').boundingBox(), page.getByTestId('bottom-nav').boundingBox()]);
				expect(buy!.y + buy!.height).toBeLessThanOrEqual(dock!.y);
			}
			// Tocar una escala pone esa cantidad, la resalta y tacha el precio normal.
			await rows.last().click();
			await expect(rows.last()).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByTestId('tiers-hint')).toContainText('Ya tienes el mejor precio');
			await expect(page.getByTestId('buy-box').locator('s')).toHaveText('S/ 4.00');
			await page.reload();
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 4.00', slow);
			await expect(badge(page)).toHaveCount(0);

			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await expect(page.getByTestId('add-to-cart')).toContainText('S/ 8.00');
			await page.getByRole('button', { name: 'Reducir cantidad' }).click();
			await page.getByTestId('add-to-cart').click();
			await expect(page.getByTestId('add-to-cart')).toContainText('Agregado');
			await expect(badge(page)).toHaveText('1');
			// Una sola señal: el número del carrito, siempre a la vista.
			await expect(badge(page)).toBeInViewport();
			await expect(page.getByTestId('notice')).toHaveCount(0);
			await expect(page).toHaveURL(/\/producto\/coronitas-decorativas/);
			await expect(page.getByTestId('already')).toContainText('Ya tienes 1 unidad en tu carrito');
			// «Desde 200» pone 200 aunque ya haya algo en el carrito: no lo resta.
			const least = Number(/desde (\d+)/.exec((await rows.last().getAttribute('aria-label')) ?? '')?.[1]);
			expect(least).toBeGreaterThan(1);
			await rows.last().click();
			await expect(page.getByTestId('buy-box').getByRole('textbox')).toHaveValue(String(least));
			await expect(page.getByTestId('already')).toContainText(`Si agregas ${least} más, serán ${least + 1}.`);

			await page.locator('[data-cart-target]:visible').click();
			const drawer = page.getByRole('dialog', { name: 'Tu carrito' });
			await expect(drawer).toBeVisible();
			await expect(drawer.getByTestId('cart-lines')).toContainText('Coronita 3 cm dorada');
			await expect(drawer.getByTestId('cart-subtotal')).toHaveText('S/ 4.00');
		});

		test('tarjeta con botón del carrito: añade sin salir del catálogo y persiste al recargar', async ({ page }) => {
			await openCatalog(page);
			const add = page.getByRole('button', { name: 'Añadir Coronita 3 cm dorada al carrito' });
			await add.click();
			await expect(page.getByTestId('notice')).toHaveCount(0);
			await expect(badge(page)).toHaveText('1');
			// El «+» se abre en «− cantidad +» sin salir de la tarjeta.
			const card = page.getByTestId('product-card').filter({ has: add }).first();
			const count = card.getByTestId('stepper-count');
			await expect(count).toHaveText('1');
			await add.click();
			await expect(badge(page)).toHaveText('2');
			await expect(count).toHaveText('2');
			const [pill, photo] = await Promise.all([card.getByTestId('stepper').boundingBox(), card.locator('[data-fly-source]').boundingBox()]);
			expect(pill!.x).toBeGreaterThanOrEqual(photo!.x);
			expect(pill!.x + pill!.width).toBeLessThanOrEqual(photo!.x + photo!.width);
			// Nombre arriba de la foto; debajo, el precio y el botón lado a lado, también con precios largos.
			for (const name of ['Coronita 3 cm dorada', 'Máquina cortadora automática']) {
				const item = page.getByTestId('product-card').filter({ hasText: name }).first();
				if (name !== 'Coronita 3 cm dorada') await item.getByRole('button', { name: /^Añadir/ }).click();
				const [heading, picture, price, step] = await Promise.all([
					item.getByRole('heading').boundingBox(),
					item.locator('[data-photo]').boundingBox(),
					item.locator('b').first().boundingBox(),
					item.getByTestId('stepper').boundingBox()
				]);
				expect(heading!.y + heading!.height).toBeLessThanOrEqual(picture!.y);
				expect(price!.y).toBeGreaterThan(picture!.y + picture!.height);
				expect(step!.x).toBeGreaterThanOrEqual(price!.x + price!.width);
				expect(step!.y).toBeLessThan(price!.y + price!.height);
				if (name !== 'Coronita 3 cm dorada') await item.getByRole('button', { name: /^Quitar/ }).click();
			}
			await expect(page).toHaveURL(/\/catalogo/);
			await page.reload();
			await expect(badge(page)).toHaveText('2', slow);
			// Al quitar el último vuelve el «+» solo, con el foco puesto.
			const less = page.getByRole('button', { name: 'Quitar uno de Coronita 3 cm dorada' });
			await less.click();
			await less.click();
			await expect(count).toHaveCount(0);
			await expect(badge(page)).toHaveCount(0);
			await expect(add).toBeFocused();
			// Con colores no se suma: otro icono, que entra a elegir.
			const family = page.getByTestId('product-card').filter({ hasText: 'Limpiapipas premium' }).first();
			await expect(family.getByTestId('stepper')).toHaveCount(0);
			const [plus, arrow] = await Promise.all([add.locator('path').getAttribute('d'), family.locator('.entra-a path').getAttribute('d')]);
			expect(arrow).not.toBe(plus);
		});

		test('la etiqueta de descuento no desborda ni tapa el botón a 360 px', async ({ page }) => {
			await page.setViewportSize({ width: 360, height: 780 });
			await openCatalog(page);
			const card = page.getByTestId('product-card').filter({ hasText: 'Coronita 3 cm dorada' }).first();
			await expect(card.locator('[data-fly-source]')).toHaveCount(1);
			const [photo, tag, add] = await Promise.all([
				card.locator('[data-photo]').boundingBox(),
				card.getByTestId('card-deal').boundingBox(),
				card.getByRole('button', { name: /al carrito/ }).boundingBox()
			]);
			if (!photo || !tag || !add) throw new Error('Faltan cajas de la tarjeta.');
			expect(tag.x).toBeGreaterThanOrEqual(photo.x);
			expect(tag.x + tag.width).toBeLessThanOrEqual(photo.x + photo.width + 0.5);
			expect(tag.y + tag.height).toBeLessThanOrEqual(add.y);
			expect(Math.min(add.width, add.height)).toBeGreaterThanOrEqual(44);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		});

		test('tocar la foto de la tarjeta abre la ficha del producto', async ({ page }) => {
			await openCatalog(page);
			const card = page.getByTestId('product-card').filter({ hasText: 'Coronita 3 cm dorada' }).first();
			await card.scrollIntoViewIfNeeded();
			const box = await card.locator('[data-photo]').boundingBox();
			if (!box) throw new Error('La foto no está en pantalla.');
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			await expect(page).toHaveURL(/\/producto\//, slow);
		});

		test('alambre floral: presentaciones con sus precios y paquetes completos', async ({ page }) => {
			await page.goto('/producto/alambre-floral');
			const packs = page.getByTestId('presentations');
			await expect(packs).toBeVisible(slow);
			// La más económica va primero y ya viene elegida.
			await expect(packs.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
			await expect(packs.getByRole('radio').first()).toContainText('S/ 8.00');
			await expect(packs).toContainText('1 kg');
			// Las claves internas del catálogo no se muestran.
			await expect(page.getByTestId('description-card')).not.toContainText(/pack|rates|kiloprice/i);
			await expect(packs.getByRole('radio', { name: /1 kg/ })).toContainText('S/ 35.00');
			await expect(packs.getByRole('radio', { name: /25 varillas/ })).toContainText('S/ 8.00');
			await expect(packs.getByRole('radio', { name: /50 varillas/ })).toContainText('S/ 13.00');
			await expect(packs.getByRole('radio', { name: /100 varillas/ })).toContainText('S/ 26.00');
			await expect(page.getByTestId('tiers')).toHaveCount(0);

			// Cada paquete dice a cuánto sale la varilla y cuánto se ahorra frente al más chico.
			await expect(packs.getByRole('radio', { name: /25 varillas/ })).not.toContainText('%');
			await expect(packs.getByRole('radio', { name: /^50 varillas/ })).toContainText(/S\/ 0\.26 cada una\s*−19%/);
			await expect(packs.getByRole('radio', { name: /1 kg/ })).not.toContainText('%');

			await packs.getByRole('radio', { name: /50 varillas/ }).click();
			await expect(page.getByTestId('buy-box').locator('s')).toHaveText('S/ 16.00');
			await expect(page.getByTestId('buy-box')).toContainText('Paquete de 50 varillas');
			// Al costado del precio, solo el precio.
			await expect(page.getByTestId('buy-box').locator('.pre')).toHaveText(/^S\/ 13\.00\s*S\/ 16\.00$/);
			await expect(page.getByTestId('unit-price')).toHaveText('S/ 13.00');
			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			await page.getByRole('button', { name: 'Aumentar cantidad' }).click();
			// 3 paquetes de 50 varillas: precio del paquete por la cantidad, nunca dividido.
			await expect(page.getByTestId('add-to-cart')).toContainText('S/ 39.00');
			await page.getByTestId('add-to-cart').click();
			await expect(badge(page)).toHaveText('3');

			await page.goto('/carrito');
			await expect(page.getByTestId('cart-lines')).toContainText(/Paquete \(50 varillas\)\s*S\/ 16\.00\s*S\/ 13\.00 por paquete\s*−19%/);
			await expect(page.getByTestId('cart-saved')).toContainText('S/ 9.00');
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
			await expect(page.getByTestId('empty-state')).toContainText(/vac[ií][ao]/);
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
	await expect(page.getByTestId('cart-badge').filter({ visible: true })).toHaveText('1');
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
	await page.locator('[data-testid="open-search"]:visible').click();
	await page.getByRole('searchbox', { name: 'Buscar productos' }).fill('tul dorado imposible');
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('search-empty')).toBeVisible();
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
	await expect(page.getByRole('link', { name: 'Ver productos' })).toHaveAttribute('href', '/catalogo');
});

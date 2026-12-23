import { expect, test, type Page } from './fixtures';

const RECEIPT = [{ code: 'LR-2026-000001', created_at: '2026-12-20T15:00:00Z' }];
const SUBMIT = '**/rest/v1/rpc/submit_complaint';

async function fillSheet(page: Page): Promise<void> {
	await page.locator('#claim-consumerName').fill('Ana Quispe Rojas');
	await page.locator('#claim-docNumber').fill('12345678');
	await page.locator('#claim-address').fill('Jr. Real 123, Huancayo');
	await page.locator('#claim-phone').fill('+51 987 654 321');
	await page.locator('#claim-email').fill('ana@correo.com');
	await page.locator('#claim-amount').fill('45.50');
	await page.locator('#claim-goodDescription').fill('Limpiapipas premium 8mm');
	await page.locator('#claim-detail').fill('El pedido llegó incompleto.');
	await page.locator('#claim-request').fill('Que me envíen lo que falta.');
	await page.locator('#claim-declared').check();
}

test.describe('libro de reclamaciones', () => {
	test('la hoja muestra el encabezado del proveedor y la nota legal', async ({ page }) => {
		await page.goto('/libro-de-reclamaciones');
		const header = page.getByTestId('claim-header');
		await expect(header).toContainText('Expresiones Eternas');
		await expect(header).toContainText('Punto de atención');
		await expect(header).not.toContainText('Pendiente');
		await expect(page.getByText('no impide acudir a otras vías').first()).toBeVisible();
		await expect(page.locator('#claim-declared')).not.toBeChecked();
	});

	test('registra la hoja y muestra la constancia con la hora de Lima', async ({ page }) => {
		let body: unknown = null;
		let headers: Record<string, string> = {};
		await page.route(SUBMIT, (route) => {
			body = route.request().postDataJSON();
			headers = route.request().headers();
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RECEIPT) });
		});
		await page.goto('/libro-de-reclamaciones');
		await fillSheet(page);
		await page.getByRole('button', { name: 'Registrar Hoja de Reclamación' }).click();

		const receipt = page.getByTestId('claim-receipt');
		await expect(receipt).toBeVisible();
		await expect(receipt).toContainText('LR-2026-000001');
		await expect(receipt).toContainText('20/12/2026 10:00:00');
		await expect(receipt).toContainText('Ana Quispe Rojas');
		await expect(receipt).toContainText('12345678');
		await expect(receipt).toContainText('ana@correo.com');
		await expect(receipt).toContainText('S/ 45.50');
		await expect(receipt).toContainText('Limpiapipas premium 8mm');
		await expect(receipt).toContainText('15 días hábiles');
		await expect(receipt).toContainText('Guarda esta constancia. También te responderemos al correo indicado.');

		expect(headers.apikey).toBeTruthy();
		expect(body).toMatchObject({
			p: {
				kind: 'reclamo',
				consumer_name: 'Ana Quispe Rojas',
				doc_type: 'DNI',
				doc_number: '12345678',
				email: 'ana@correo.com',
				is_minor: false,
				guardian_name: null,
				good_type: 'producto',
				amount: '45.50',
			},
		});

		// WhatsApp con el texto de la constancia.
		const popupPromise = page.waitForEvent('popup');
		await page.getByRole('button', { name: 'Enviar copia por WhatsApp' }).click();
		const popupUrl = (await popupPromise).url();
		expect(popupUrl).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
		expect(decodeURIComponent(popupUrl)).toContain('LR-2026-000001');

		// Nueva hoja vuelve al formulario vacío.
		await page.getByRole('button', { name: 'Nueva hoja' }).click();
		await expect(page.locator('#claim-consumerName')).toHaveValue('');
		await expect(page.locator('#claim-declared')).not.toBeChecked();
	});

	test('un error del servidor muestra su mensaje y deja reintentar', async ({ page }) => {
		await page.route(SUBMIT, (route) =>
			route.fulfill({
				status: 429,
				contentType: 'application/json',
				body: JSON.stringify({ code: '54000', message: 'Demasiadas hojas desde este dispositivo. Intenta más tarde.' }),
			})
		);
		await page.goto('/libro-de-reclamaciones');
		await fillSheet(page);
		const submit = page.getByRole('button', { name: 'Registrar Hoja de Reclamación' });
		await submit.click();
		await expect(page.getByTestId('claim-error')).toHaveText('Demasiadas hojas desde este dispositivo. Intenta más tarde.');
		await expect(page.getByTestId('claim-receipt')).toHaveCount(0);
		await expect(submit).toBeEnabled();
		await expect(page.locator('#claim-consumerName')).toHaveValue('Ana Quispe Rojas');
	});

	test('no envía dos veces mientras envía', async ({ page }) => {
		let calls = 0;
		await page.route(SUBMIT, async (route) => {
			calls += 1;
			await new Promise((resolve) => setTimeout(resolve, 600));
			await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RECEIPT) });
		});
		await page.goto('/libro-de-reclamaciones');
		await fillSheet(page);
		const submit = page.getByRole('button', { name: 'Registrar Hoja de Reclamación' });
		await submit.click();
		await expect(page.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
		await expect(page.getByTestId('claim-receipt')).toBeVisible();
		expect(calls).toBe(1);
	});

	test('valida campo por campo sin llamar al servidor', async ({ page }) => {
		let calls = 0;
		await page.route(SUBMIT, (route) => {
			calls += 1;
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RECEIPT) });
		});
		await page.goto('/libro-de-reclamaciones');

		// Al salir de un campo se avisa solo de ese campo.
		await page.locator('#claim-docNumber').fill('123');
		await page.locator('#claim-docNumber').blur();
		await expect(page.locator('#claim-docNumber-error')).toHaveText('El DNI debe tener exactamente 8 números.');
		await expect(page.locator('#claim-email-error')).toHaveCount(0);

		// Con otro tipo de documento cambia la regla.
		await page.locator('#claim-docType').selectOption('CE');
		await expect(page.locator('#claim-docNumber-error')).toContainText('6 a 15');

		// Menor de edad exige al apoderado.
		await page.getByLabel('Soy menor de edad').check();
		await expect(page.locator('#claim-guardianName')).toBeVisible();

		await page.getByRole('button', { name: 'Registrar Hoja de Reclamación' }).click();
		for (const field of ['consumerName', 'address', 'phone', 'email', 'guardianName', 'goodDescription', 'detail', 'request', 'declared']) {
			await expect(page.locator(`#claim-${field}-error`), field).toBeVisible();
		}
		await expect(page.locator('#claim-consumerName')).toBeFocused();

		await page.locator('#claim-email').fill('sin-arroba');
		await expect(page.locator('#claim-email-error')).toContainText('correo válido');
		await page.locator('#claim-amount').fill('12.345');
		await expect(page.locator('#claim-amount-error')).toContainText('2 decimales');
		await page.locator('#claim-consumerName').fill('Ana <b>');
		await expect(page.locator('#claim-consumerName-error')).toContainText('< > { }');
		expect(calls).toBe(0);
	});

	test('sin menor de edad ni monto se envía con guardian_name y amount nulos', async ({ page }) => {
		let body: { p: Record<string, unknown> } | null = null;
		await page.route(SUBMIT, (route) => {
			body = route.request().postDataJSON();
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RECEIPT) });
		});
		await page.goto('/libro-de-reclamaciones');
		await fillSheet(page);
		await page.locator('#claim-amount').fill('');
		await page.getByRole('button', { name: 'Queja' }).click();
		await page.getByRole('button', { name: 'Servicio' }).click();
		await page.getByRole('button', { name: 'Registrar Hoja de Reclamación' }).click();
		await expect(page.getByTestId('claim-receipt')).toBeVisible();
		expect(body!.p).toMatchObject({ kind: 'queja', good_type: 'servicio', amount: null, guardian_name: null });
	});
});

test.describe('aviso de cookies', () => {
	test('con ?aviso=1 aparece, se cierra con «Entendido» y no vuelve tras recargar', async ({ page }) => {
		await page.goto('/?aviso=1');
		const notice = page.getByRole('region', { name: /cookies/i });
		await expect(notice).toBeVisible({ timeout: 15_000 });
		await expect(notice).toContainText('No usamos cookies publicitarias ni de rastreo.');
		await expect(notice.getByRole('link', { name: 'Política de cookies' })).toHaveAttribute('href', '/cookies');
		const size = await notice.getByRole('button', { name: 'Entendido' }).boundingBox();
		expect(size!.height).toBeGreaterThanOrEqual(44);

		await notice.getByRole('button', { name: 'Entendido' }).click();
		await expect(notice).toHaveCount(0);
		const saved = await page.evaluate(() => localStorage.getItem('expresiones.cookie_notice.v1'));
		expect(JSON.parse(saved!).acceptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

		await page.reload();
		await page.waitForTimeout(1500);
		await expect(page.getByTestId('cookie-notice')).toHaveCount(0);
	});

	test('en pruebas automáticas no aparece sin ?aviso=1', async ({ page }) => {
		await page.goto('/');
		await page.waitForTimeout(1500);
		await expect(page.getByTestId('cookie-notice')).toHaveCount(0);
	});
});

test('Privacidad: borra las constancias, la cotización y los datos de compra sin tocar preferencias', async ({ page }) => {
	await page.goto('/privacidad');
	await page.evaluate(() => {
		localStorage.setItem('expresiones.legal_consent_log.v1', JSON.stringify([{ context: 'checkout_coordination', customerName: 'Demo', customerPhone: '000000000', acceptedAtUtc: new Date().toISOString() }]));
		localStorage.setItem('expresiones.coordination.v1', JSON.stringify({ name: 'Demo' }));
		sessionStorage.setItem('expresiones.quote.sent.v1', JSON.stringify({ signature: 'Demo' }));
		localStorage.setItem('expresiones.guide.assistant_muted.v1', 'true');
	});
	await page.reload();
	await expect(page.getByTestId('consent-records')).toBeVisible();
	await page.getByRole('button', { name: /Borrar mis datos/ }).click();
	await page.getByRole('button', { name: 'Borrar', exact: true }).click();
	await expect(page.getByTestId('consent-records')).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('button', { name: /Borrar mis datos/ })).toBeVisible();
	await expect(page.getByTestId('consent-records')).toHaveCount(0);
	expect(await page.evaluate(() => [
		localStorage.getItem('expresiones.legal_consent_log.v1'),
		localStorage.getItem('expresiones.coordination.v1'),
		sessionStorage.getItem('expresiones.quote.sent.v1'),
		localStorage.getItem('expresiones.guide.assistant_muted.v1')
	])).toEqual([null, null, null, 'true']);
});

test('Privacidad desde el pie de página conduce al borrado con confirmación', async ({ page }) => {
	await page.goto('/');
	await page.getByTestId('store-footer').getByRole('link', { name: 'Política de privacidad' }).click();
	const dialog = page.getByTestId('legal-dialog');
	await dialog.getByRole('link', { name: 'Gestionar mis datos locales' }).click();
	await expect(page).toHaveURL(/\/privacidad$/);
	await expect(dialog).toHaveCount(0);
	await page.getByRole('button', { name: /Borrar mis datos/ }).click();
	await expect(page.getByRole('alertdialog')).toBeVisible();
	await page.getByRole('button', { name: 'Cancelar' }).click();
	await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

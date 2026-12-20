import { expect, test } from './fixtures';
import { demoComplaints, mockSupabase, quickMenu } from './admin-mock';

/** Libro de Reclamaciones en el admin. Supabase va simulado: nada se escribe en la base real. */
test.describe('admin · Reclamos', () => {
	test('lista, detalle, guardar respuesta y ver estado respondido', async ({ page }) => {
		const state = await mockSupabase(page, { startAal2: true, complaints: demoComplaints() });
		await page.goto('/admin');
		await expect(page.getByTestId('menu-dot')).toBeVisible();
		await quickMenu(page, 'Reclamos');
		await expect(page.getByRole('heading', { level: 1, name: 'Reclamos' })).toBeVisible();

		// Pendientes por omisión: la que vence pronto (rosa) y la vencida (rojo suave); la respondida no sale.
		const rows = page.getByTestId('complaint-row');
		await expect(rows).toHaveCount(2);
		await expect(rows.first()).toContainText('LR-2026-000003');
		await expect(rows.first()).toContainText('Reclamo');
		await expect(rows.first()).toContainText('Cliente de Ejemplo Uno');
		await expect(rows.first()).toContainText('Vence el');
		await expect(rows.first()).toHaveAttribute('data-state', 'soon');
		await expect(rows.nth(1)).toHaveAttribute('data-state', 'overdue');
		await expect(rows.nth(1)).toContainText('Queja');

		await page.getByRole('button', { name: /^Respondidos/ }).click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText('Respondido el');
		await page.getByRole('button', { name: /^Todos/ }).click();
		await expect(rows).toHaveCount(3);
		await page.getByRole('button', { name: /^Pendientes/ }).click();

		await rows.first().click();
		const detail = page.getByTestId('complaint-detail');
		await expect(detail).toBeVisible();
		await expect(detail).toContainText('ejemplo1@example.test');
		await expect(detail).toContainText('900000001');
		await expect(detail).toContainText('el ramo llegó con una flor aplastada');
		await expect(detail).toContainText('Debes mandar la respuesta al correo del cliente');

		// Sin texto no se guarda y no hay enlaces de envío.
		await expect(page.getByTestId('complaint-mail')).toHaveCount(0);
		await page.getByTestId('complaint-save').click();
		await expect(page.getByTestId('complaint-error')).toContainText('Escribe la respuesta');
		expect(state.complaintWrites).toHaveLength(0);
		await page.getByTestId('complaint-response').fill('Hola <b>');
		await page.getByTestId('complaint-save').click();
		await expect(page.getByTestId('complaint-error')).toContainText('< > { }');
		expect(state.complaintWrites).toHaveLength(0);

		await page.getByTestId('complaint-response').fill('Lamentamos lo ocurrido. Le enviaremos un ramo nuevo.');
		const mail = (await page.getByTestId('complaint-mail').getAttribute('href')) ?? '';
		expect(mail).toContain('mailto:ejemplo1@example.test?subject=');
		expect(decodeURIComponent(mail)).toContain('Respuesta a su Hoja de Reclamación LR-2026-000003');
		const wa = (await page.getByTestId('complaint-whatsapp').getAttribute('href')) ?? '';
		expect(wa).toContain('https://wa.me/51900000001?text=');
		expect(decodeURIComponent(wa)).toContain('Le enviaremos un ramo nuevo.');

		await page.getByTestId('complaint-save').click();
		await expect(page.getByTestId('complaint-answered')).toBeVisible();
		expect(state.complaintWrites).toHaveLength(1);
		expect(state.complaintWrites[0].body).toMatchObject({ status: 'respondido', response: 'Lamentamos lo ocurrido. Le enviaremos un ramo nuevo.' });
		expect(Object.keys(state.complaintWrites[0].body).sort()).toEqual(['responded_at', 'response', 'status']);
		expect(typeof state.complaintWrites[0].body['responded_at']).toBe('string');

		await page.keyboard.press('Escape');
		await expect(detail).toBeHidden();
		await expect(rows).toHaveCount(1); // ya no está entre las pendientes
		await page.getByRole('button', { name: /^Respondidos/ }).click();
		await expect(rows).toHaveCount(2);
	});

	test('un error al guardar se explica en simple y no marca la hoja como respondida', async ({ page }) => {
		const state = await mockSupabase(page, { startAal2: true, complaints: demoComplaints(), complaintWriteError: true });
		await page.goto('/admin#reclamos');
		await page.getByTestId('complaint-row').first().click();
		await page.getByTestId('complaint-response').fill('Respuesta de prueba.');
		await page.getByTestId('complaint-save').click();
		await expect(page.getByTestId('complaint-error')).toBeVisible();
		await expect(page.getByTestId('complaint-answered')).toHaveCount(0);
		expect(state.complaintWrites).toHaveLength(1);
	});

	test('/admin#reclamos abre la sección; sin hojas pendientes no hay puntito', async ({ page }) => {
		await mockSupabase(page, { startAal2: true, complaints: [] });
		await page.goto('/admin#reclamos');
		await expect(page.getByRole('heading', { level: 1, name: 'Reclamos' })).toBeVisible();
		await expect(page.getByTestId('complaints-empty')).toContainText('Aún no hay hojas');
		await expect(page.getByTestId('menu-dot')).toHaveCount(0);
	});

	test('en celular no hay desborde horizontal', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 800 });
		await mockSupabase(page, { startAal2: true, complaints: demoComplaints() });
		await page.goto('/admin');
		await quickMenu(page, 'Reclamos');
		await expect(page.getByTestId('complaint-row').first()).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});
});

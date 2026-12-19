import { expect, test } from './fixtures';
import { mockSupabase, signIn } from './admin-mock';

/**
 * Capturas comparativas del panel (fase 1). Solo se ejecutan con ADMIN_CAPTURE=1:
 *   ADMIN_CAPTURE=1 pnpm exec playwright test tests/e2e/admin-capture.e2e.ts
 * Supabase va simulado; las fotos reales se leen del bucket público (solo lectura).
 */
const sizes = [
	{ name: '360x800', width: 360, height: 800 },
	{ name: '430x932', width: 430, height: 932 },
	{ name: '390x844', width: 390, height: 844 },
	{ name: '768x1024', width: 768, height: 1024 },
	{ name: '1366x768', width: 1366, height: 768 },
	{ name: '1920x1080', width: 1920, height: 1080 }
];
const out = process.env.ADMIN_CAPTURE_DIR ?? 'test-results/admin-fase1';

for (const size of sizes) {
	test(`captura ${size.name}`, async ({ page }) => {
		test.skip(!process.env.ADMIN_CAPTURE, 'solo con ADMIN_CAPTURE=1');
		test.setTimeout(120_000);
		await page.setViewportSize({ width: size.width, height: size.height });
		await mockSupabase(page, { realImages: true });
		const settle = async () => {
			await page.waitForLoadState('networkidle');
			await page.waitForTimeout(700);
		};
		const shot = async (name: string) => {
			await settle();
			await page.screenshot({ path: `${out}/${size.name}-${name}.png` });
		};
		const scroll = (testid: string, top: number) =>
			page.getByTestId(testid).evaluate((el, value) => el.scrollTo({ top: value }), top);

		await page.goto('/admin');
		await shot('00-login');
		await page.getByTestId('login-email').fill('admin@example.test');
		await page.getByTestId('login-password').fill('clave-de-prueba-123');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByTestId('totp-code')).toBeVisible();
		await shot('00-mfa');
		await page.getByTestId('totp-code').fill('123456');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByTestId('admin-count')).toBeVisible();

		await page.getByRole('button', { name: 'Catálogo', exact: true }).last().click();
		await expect(page.getByTestId('admin-product-card').first()).toBeVisible();
		await shot('05-catalogo-top');
		for (const index of [1, 2, 3]) {
			await scroll('admin-main', index * (size.height - 160));
			await shot(`0${5 + index}-catalogo-scroll-${index}`);
		}
		await scroll('admin-main', 0);

		await page.getByRole('button', { name: 'Editar LIMPIAPIPAS PREMIUM' }).click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
		await shot('26-editor-top');
		const editorHeight = await page.getByTestId('editor-scroll').evaluate((el) => el.clientHeight);
		for (const index of [1, 2, 3]) {
			await scroll('editor-scroll', index * (editorHeight - 100));
			await shot(`${26 + index}-editor-scroll-${index}`);
		}
		await scroll('editor-scroll', 100000);
		await shot('30-editor-final');
		await page.getByRole('button', { name: 'Cerrar' }).click();

		await page.getByRole('button', { name: 'Editar CORONA 5CM PLATEADA' }).click();
		await expect(page.getByTestId('product-editor')).toBeVisible();
		await shot('31-editor-unico-top');
		await scroll('editor-scroll', 100000);
		await shot('32-editor-unico-final');
	});
}

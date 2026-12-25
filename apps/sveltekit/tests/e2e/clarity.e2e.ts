import { expect, test, type Page } from './fixtures';

/** ID falso: la prueba nunca llama a Microsoft; intercepta la petición del script. */
const FAKE_ID = 'abc123xyz9';
const STORAGE_KEY = 'expresiones.analytics_consent.v1';

async function interceptClarity(page: Page): Promise<string[]> {
	const urls: string[] = [];
	await page.route(/^https:\/\/([a-z0-9-]+\.)?(clarity\.ms|bing\.com)\//, async (route) => {
		urls.push(route.request().url());
		await route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.__clarityStub = true;' });
	});
	return urls;
}

const clarityScripts = (page: Page) => page.locator('script#clarity-script');

test.describe('mapa de calor (Microsoft Clarity)', () => {
	test('sin ID: el aviso sigue informativo y Clarity nunca se carga', async ({ page }) => {
		const urls = await interceptClarity(page);
		await page.goto('/?aviso=1');
		const notice = page.getByRole('region', { name: /cookies/i });
		await expect(notice).toBeVisible({ timeout: 15_000 });
		await expect(notice).toContainText('No usamos cookies publicitarias ni de rastreo.');
		await expect(notice.getByRole('button', { name: 'Entendido' })).toBeVisible();
		await expect(notice.getByRole('button', { name: 'Aceptar' })).toHaveCount(0);
		await notice.getByRole('button', { name: 'Entendido' }).click();
		await page.goto('/cookies');
		await expect(page.getByTestId('cookie-choice')).toHaveCount(0);
		await expect(clarityScripts(page)).toHaveCount(0);
		expect(urls).toEqual([]);
	});

	test.describe('con ID', () => {
		test.beforeEach(async ({ page }) => {
			await page.addInitScript((id) => {
				(window as unknown as { __CLARITY_TEST_ID__: string }).__CLARITY_TEST_ID__ = id;
			}, FAKE_ID);
		});

		test('pide elegir con botones de igual jerarquía y no carga nada antes de aceptar', async ({ page }) => {
			const urls = await interceptClarity(page);
			await page.goto('/?aviso=1');
			const notice = page.getByRole('region', { name: /cookies/i });
			await expect(notice).toBeVisible({ timeout: 15_000 });
			await expect(notice).toContainText('Microsoft Clarity');
			const accept = notice.getByRole('button', { name: 'Aceptar', exact: true });
			const necessary = notice.getByRole('button', { name: 'Solo lo necesario' });
			const [a, n] = [await accept.boundingBox(), await necessary.boundingBox()];
			expect(a!.height).toBe(n!.height);
			expect(a!.width).toBe(n!.width);
			expect(await accept.evaluate((el) => el.className)).toBe(await necessary.evaluate((el) => el.className));
			expect(a!.height).toBeGreaterThanOrEqual(44);
			await expect(clarityScripts(page)).toHaveCount(0);
			expect(urls).toEqual([]);
		});

		test('«Solo lo necesario» no carga Clarity, ni al recargar', async ({ page }) => {
			const urls = await interceptClarity(page);
			await page.goto('/?aviso=1');
			const notice = page.getByRole('region', { name: /cookies/i });
			await notice.getByRole('button', { name: 'Solo lo necesario' }).click();
			await expect(notice).toHaveCount(0);
			const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY))!);
			expect(saved).toMatchObject({ choice: 'necessary', version: 2 });
			await page.reload();
			await page.waitForTimeout(1500);
			await expect(clarityScripts(page)).toHaveCount(0);
			expect(urls).toEqual([]);
		});

		test('«Aceptar» carga el script oficial y se recuerda al recargar; se puede retirar desde Cookies', async ({ page }) => {
			const urls = await interceptClarity(page);
			await page.goto('/?aviso=1');
			const notice = page.getByRole('region', { name: /cookies/i });
			await notice.getByRole('button', { name: 'Aceptar', exact: true }).click();
			await expect(clarityScripts(page)).toHaveCount(1);
			await expect(clarityScripts(page)).toHaveAttribute('src', `https://www.clarity.ms/tag/${FAKE_ID}`);
			await expect.poll(() => urls).toContain(`https://www.clarity.ms/tag/${FAKE_ID}`);
			// El consentimiento se avisó a Clarity: analítica sí, publicidad no.
			const queue = await page.evaluate(() => (window as unknown as { clarity: { q: unknown[][] } }).clarity.q);
			expect(queue[0]).toEqual(['consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' }]);
			expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY))!)).toMatchObject({ choice: 'accepted' });

			// Nueva visita: sin volver a preguntar, se carga por la elección guardada.
			await page.goto('/');
			await expect(clarityScripts(page)).toHaveCount(1);

			// Cambiar la elección desde la página de cookies.
			await page.goto('/cookies');
			const choice = page.getByTestId('cookie-choice');
			await expect(choice).toContainText('Aceptaste');
			await choice.getByRole('button', { name: 'Solo lo necesario' }).click();
			await expect(choice).toContainText('usar solo lo necesario');
			expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY))!)).toMatchObject({ choice: 'necessary' });
			const afterWithdraw = await page.evaluate(() => (window as unknown as { clarity: { q?: unknown[][] } }).clarity.q ?? []);
			expect(afterWithdraw.at(-1)).toEqual(['consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' }]);
		});

		test('nunca se carga en /admin aunque se haya aceptado', async ({ page }) => {
			const urls = await interceptClarity(page);
			await page.addInitScript(
				([k]) => localStorage.setItem(k!, JSON.stringify({ choice: 'accepted', version: 2, at: '2026-12-20T00:00:00.000Z' })),
				[STORAGE_KEY]
			);
			await page.goto('/admin');
			await page.waitForTimeout(1500);
			await expect(clarityScripts(page)).toHaveCount(0);
			expect(urls).toEqual([]);
		});

		test('una elección de versión antigua se vuelve a pedir', async ({ page }) => {
			await interceptClarity(page);
			await page.addInitScript(
				([k]) => localStorage.setItem(k!, JSON.stringify({ choice: 'accepted', version: 0, at: '2025-01-01T00:00:00.000Z' })),
				[STORAGE_KEY]
			);
			await page.goto('/?aviso=1');
			await expect(page.getByRole('region', { name: /cookies/i })).toBeVisible({ timeout: 15_000 });
			await expect(clarityScripts(page)).toHaveCount(0);
		});
	});

	test('Google Analytics: solo tras aceptar, y se retira desde Cookies', async ({ page }) => {
		const urls: string[] = [];
		await page.route(/^https:\/\/([a-z0-9-]+\.)*(googletagmanager|google-analytics)\.com\//, async (route) => {
			urls.push(route.request().url());
			await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
		});
		await page.addInitScript(() => ((window as unknown as { __GOOGLE_TEST_ID__: string }).__GOOGLE_TEST_ID__ = 'G-ABC123DEF4'));
		await page.goto('/?aviso=1');
		const notice = page.getByRole('region', { name: /cookies/i });
		await expect(notice).toContainText('Google Analytics', { timeout: 15_000 });
		expect(urls).toEqual([]);
		await notice.getByRole('button', { name: 'Aceptar', exact: true }).click();
		await expect.poll(() => urls).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4']);
		await page.goto('/cookies');
		const choice = page.getByTestId('cookie-choice');
		await expect(choice).toContainText('Aceptaste las cookies de analítica de Google Analytics');
		await choice.getByRole('button', { name: 'Solo lo necesario' }).click();
		await expect(choice).toContainText('Google Analytics no se carga');
		expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)['ga-disable-G-ABC123DEF4'])).toBe(true);
		await page.goto('/');
		await page.waitForTimeout(800);
		await expect(page.locator('#google-script')).toHaveCount(0);
	});

	test('el Libro de Reclamaciones está enmascarado para Clarity', async ({ page }) => {
		await page.goto('/libro-de-reclamaciones');
		await expect(page.locator('form.claim-form')).toHaveAttribute('data-clarity-mask', 'true');
	});
});

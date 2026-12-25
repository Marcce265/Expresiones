import { chromium, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Brillo promedio (0 a 255) de lo que se ve, calculado en una página aparte. */
async function brightness(page: Page, shot: Buffer): Promise<number> {
	const blank = await page.context().newPage();
	try {
		return await blank.evaluate(async (source) => {
			const image = new Image();
			image.src = source;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 40;
			const ink = canvas.getContext('2d')!;
			ink.drawImage(image, 0, 0, 40, 40);
			const { data } = ink.getImageData(0, 0, 40, 40);
			let sum = 0;
			for (let i = 0; i < data.length; i += 4) sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
			return sum / (data.length / 4);
		}, `data:image/png;base64,${shot.toString('base64')}`);
	} finally {
		await blank.close();
	}
}

test('un navegador que oscurece páginas a la fuerza no repinta la tienda', async ({ baseURL }) => {
	const browser = await chromium.launch({ args: ['--enable-features=WebContentsForceDark', '--blink-settings=forceDarkModeEnabled=true'] });
	try {
		const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, colorScheme: 'dark', locale: 'es-PE' });
		await context.route(/supabase\.co/u, (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()));
		const page = await context.newPage();
		// La prueba solo vale si este navegador de verdad oscurece las demás páginas.
		await page.setContent('<body style="background:#fff;color:#000">hola</body>');
		expect(await brightness(page, await page.screenshot())).toBeLessThan(60);
		for (const path of ['/', '/catalogo', '/ayuda']) {
			await page.goto(path);
			await expect(page.locator('html')).toHaveCSS('color-scheme', /only light|light only/u);
			await page.waitForTimeout(600);
			expect(await brightness(page, await page.screenshot()), path).toBeGreaterThan(170);
		}
	} finally {
		await browser.close();
	}
});

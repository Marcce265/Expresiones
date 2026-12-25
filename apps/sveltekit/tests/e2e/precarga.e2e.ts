import { expect, test } from './fixtures';
import { mockSupabase } from './admin-mock';

test.use({ firstVisit: true });

// La tienda entra en 1 s (pedido de la dueña); el panel conserva 2,5 s.
for (const [area, total] of [['store', 1000], ['admin', 2500]] as const) {
	for (const slow of [false, true]) {
		test(`Precarga de ${area}: ${total / 1000} s con red ${slow ? 'lenta' : 'normal'}`, async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 844 });
			if (area === 'admin') await mockSupabase(page, { startAal2: true });
			let delayed = false;
			if (slow) {
				await page.emulateMedia({ reducedMotion: 'reduce' });
				await page.route('**/rest/v1/**', async (route) => {
					delayed = true;
					await new Promise((resolve) => setTimeout(resolve, 6000));
					if (!page.isClosed()) await route.fallback();
				});
			}
			// El HTML prerenderizado puede llegar antes del CSS. Usar la línea
			// temporal del navegador desde el primer fotograma de la animación.
			await page.goto(area === 'admin' ? '/admin' : '/', { waitUntil: 'commit' });
			const loader = page.getByTestId(area + '-loading');
			await expect(loader).toBeVisible();
			// El nodo puede ser visible mientras todavía se descarga la hoja de estilos.
			await expect.poll(() => loader.evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);
			const timing = await loader.evaluate(async (el) => {
				const fade = el.getAnimations()[0]!;
				await fade.ready;
				const start = Number(fade.startTime);
				const duration = fade.effect?.getComputedTiming().endTime;
				await fade.finished;
				return { duration, elapsed: performance.now() - start };
			});
			expect(timing.duration).toBe(total);
			expect(timing.elapsed).toBeGreaterThanOrEqual(total - 50);
			expect(timing.elapsed).toBeLessThan(total + 300);
			await expect(loader).toHaveCount(0);
			if (slow) expect(delayed).toBe(true);
		});
	}
}

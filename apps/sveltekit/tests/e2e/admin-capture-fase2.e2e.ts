import { expect, test } from './fixtures';
import { mockSupabase, navigateAdmin, openCover, signIn } from './admin-mock';

/**
 * Capturas comparativas de la fase 2 (09–25 del original). Solo con ADMIN_CAPTURE=1:
 *   ADMIN_CAPTURE=1 pnpm exec playwright test tests/e2e/admin-capture-fase2.e2e.ts
 * Supabase va simulado (nada se escribe); la configuración imita los datos del original.
 */
const sizes = [
	{ name: '360x800', width: 360, height: 800 },
	{ name: '430x932', width: 430, height: 932 },
	{ name: '390x844', width: 390, height: 844 },
	{ name: '768x1024', width: 768, height: 1024 },
	{ name: '1366x768', width: 1366, height: 768 },
	{ name: '1920x1080', width: 1920, height: 1080 }
];
const out = process.env.ADMIN_CAPTURE_DIR ?? 'test-results/admin-fase2';
const availability = {
	timezone: 'America/Lima',
	horizonDays: 120,
	overridesByDate: {},
	pickupTimeSlots: ['12:00 - 13:00'],
	deliveryWeekdays: { pickup: [3, 7], shalom: [1, 2, 3, 4, 5, 6, 7] },
	pickupTimeSlotsByWeekday: {
		'3': ['12:00 - 13:00', '13:00 - 14:00', '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00'],
		'7': ['12:00 - 13:00', '13:00 - 14:00', '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00']
	},
	weeklyCapacityPoints: { '1': 24 }
};

test.use({ timezoneId: 'America/Lima' });

for (const size of sizes) {
	test(`captura fase 2 ${size.name}`, async ({ page }) => {
		test.skip(!process.env.ADMIN_CAPTURE, 'solo con ADMIN_CAPTURE=1');
		test.setTimeout(180_000);
		await page.setViewportSize({ width: size.width, height: size.height });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await mockSupabase(page, {
			realImages: true,
			availability,
			settings: {
				whatsappNumber: '51956744914',
				texts: { 'home.eyebrow': 'Catálogo de materiales', 'home.title': 'Encuentra lo que necesitas', 'home.subtitle': 'Materiales, colores y acabados para crear detalles que expresan más.', 'brand.name': 'Expresiones', 'brand.tagline': 'Materiales para crear y expresar más' }
			}
		});
		const settle = async () => {
			await page.waitForLoadState('networkidle');
			await page.waitForTimeout(900);
		};
		const shot = async (name: string) => {
			await settle();
			await page.screenshot({ path: `${out}/${size.name}-${name}.png` });
		};
		const scroll = (top: number) => page.getByTestId('admin-main').evaluate((el, value) => el.scrollTo({ top: value }), top);

		await signIn(page);
		await expect(page.getByTestId('admin-count')).toBeVisible();
		await page.getByRole('button', { name: 'Menú', exact: true }).click();
		await shot('02-menu');
		await page.getByTestId('admin-menu').getByRole('button', { name: 'Más opciones' }).click();
		await shot('02b-menu-mas-opciones');
		await page.keyboard.press('Escape');
		await openCover(page);
		await shot('03-portada-dialogo');
		await page.getByRole('button', { name: 'Cerrar' }).click();

		await navigateAdmin(page, 'Entrega y formulario');
		await expect(page.getByTestId('admin-cart')).toBeVisible();
		await shot('09-carrito-top');
		for (const index of [1, 2, 3]) {
			await scroll(index * (size.height - 160));
			await shot(`${9 + index}-carrito-scroll-${index}`);
		}
		await scroll(0);
		await page.getByTestId('add-field').click();
		await scroll(100000);
		await shot('12b-carrito-editor-campo');
		await page.getByRole('button', { name: 'Cancelar' }).click();
		await page.getByTestId('pickup-hours-3').click();
		await shot('12c-carrito-horario');
		await page.getByRole('button', { name: 'Cancelar' }).click();

		await navigateAdmin(page, 'Auditoría');
		await expect(page.getByTestId('audit-entry').first()).toBeVisible();
		await shot('13-auditoria-top');
		await scroll(size.height - 160);
		await shot('14-auditoria-scroll-1');
		await scroll(0);
		await page.getByTestId('audit-entry').first().click();
		await shot('16-auditoria-detalle');
		await page.getByRole('button', { name: 'Cerrar' }).click();

		await navigateAdmin(page, 'Contenido de la web');
		await expect(page.getByTestId('admin-content')).toBeVisible();
		await shot('17-contenido-top');
		await scroll(size.height - 160);
		await shot('18-contenido-scroll-1');
		await scroll(100000);
		await shot('19-contenido-scroll-2');

		await navigateAdmin(page, 'Actividad');
		await expect(page.getByTestId('admin-analytics')).toBeVisible();
		await shot('23-actividad-top');
		await scroll(100000);
		await shot('25-actividad-scroll-2');
	});
}

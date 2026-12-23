import { deflateSync } from 'node:zlib';
import { expect, test } from './fixtures';
import { mockSupabase, openCover, quickMenu, signIn } from './admin-mock';

function solidPng(width: number, height: number): Buffer {
	const table = Array.from({ length: 256 }, (_, n) => {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		return c >>> 0;
	});
	const crc = (b: Buffer) => {
		let c = 0xffffffff;
		for (const byte of b) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
		return (c ^ 0xffffffff) >>> 0;
	};
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
		const len = Buffer.alloc(4);
		len.writeUInt32BE(data.length);
		const check = Buffer.alloc(4);
		check.writeUInt32BE(crc(body));
		return Buffer.concat([len, body, check]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 2;
	const row = Buffer.alloc(1 + width * 3, 200);
	row[0] = 0;
	const raw = Buffer.concat(Array.from({ length: height }, () => row));
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test.describe('pantalla Portada', () => {
	test.use({ viewport: { width: 360, height: 800 } });

	test('elegir solo una imagen y salir pide confirmación de descarte', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openCover(page);
		const cover = page.getByTestId('admin-cover');
		await expect(cover).toBeVisible();
		await page.getByTestId('hero-file').setInputFiles({ name: 'solo.png', mimeType: 'image/png', buffer: solidPng(600, 300) });
		await expect(page.getByTestId('hero-preview')).toHaveAttribute('src', /^blob:/);
		await quickMenu(page, 'Salir');
		const confirm = page.getByRole('alertdialog');
		await expect(confirm).toBeVisible();
		await expect(confirm.getByRole('button', { name: 'Seguir editando' })).toBeFocused();
		await confirm.getByRole('button', { name: 'Seguir editando' }).click();
		await expect(cover).toBeVisible();
		await quickMenu(page, 'Salir');
		await expect(confirm).toBeVisible();
		await confirm.getByRole('button', { name: 'Descartar cambios y salir' }).click();
		await expect(cover).toBeHidden();
		await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
		expect(state.settingsWrites).toHaveLength(0);
		expect(state.uploads).toHaveLength(0);
	});

	test('sin cambios Salir vuelve al Catálogo y Guardar portada ocupa todo el ancho', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await openCover(page);
		const cover = page.getByTestId('admin-cover');
		await expect(cover).toBeVisible();
		const save = page.getByTestId('hero-save');
		const [c, s] = await Promise.all([cover.boundingBox(), save.boundingBox()]);
		expect(s!.width).toBeGreaterThan(c!.width - 70);
		await quickMenu(page, 'Salir');
		await expect(cover).toBeHidden();
		await expect(page.getByRole('alertdialog')).toHaveCount(0);
		await expect(page.locator('[data-testid="admin-product-card"]').first()).toBeVisible();
		expect(state.settingsWrites).toHaveLength(0);
	});
});

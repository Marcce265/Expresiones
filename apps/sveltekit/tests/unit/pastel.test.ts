import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pastelPhoto, pastelTone } from '../../src/lib/catalog/pastel';

const crown = 'https://x.supabase.co/storage/v1/object/public/catalog/products/coronitas-decorativas/1794374693962000-source-fd553a94-6061-4bad-bd26-6a5649346281.webp';

describe('fotos con fondo pastel', () => {
	it('usa la preparada mientras la portada sea la misma', () => {
		const photo = pastelPhoto({ id: 'coronitas-decorativas', detailUrl: crown, thumbUrl: null });
		expect(photo).toBe('/images/pastel/coronitas-decorativas.webp');
		expect(existsSync(`static${photo}`)).toBe(true);
	});
	it('cada una tiene su versión liviana para las tarjetas', () => {
		const files = readdirSync('static/images/pastel').filter((name) => name.endsWith('.webp'));
		expect(files.length).toBeGreaterThan(10);
		for (const name of files) expect(statSync(`static/images/pastel/480/${name}`).size, name).toBeLessThan(45_000);
		expect(pastelPhoto({ id: 'coronitas-decorativas', detailUrl: crown, thumbUrl: null }, 480)).toBe('/images/pastel/480/coronitas-decorativas.webp');
	});
	it('si la dueña cambia la portada, manda la suya', () => {
		expect(pastelPhoto({ id: 'coronitas-decorativas', detailUrl: 'https://x/catalog/products/coronitas-decorativas/nueva.webp', thumbUrl: null })).toBeNull();
		expect(pastelPhoto({ id: 'coronitas-decorativas', detailUrl: null, thumbUrl: null })).toBeNull();
	});
	it('todo producto tiene un tono y siempre el mismo', () => {
		const other = { id: 'producto-nuevo', detailUrl: null, thumbUrl: null };
		expect(pastelPhoto(other)).toBeNull();
		expect(pastelTone(other)).toMatch(/^#[0-9a-f]{6}$/);
		expect(pastelTone(other)).toBe(pastelTone(other));
	});
});

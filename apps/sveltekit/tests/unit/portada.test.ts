import { describe, expect, it } from 'vitest';
import { customCover } from '../../src/lib/catalog/portada';

const old = 'https://x.supabase.co/storage/v1/object/public/catalog/site/home/1792885314568000-1000397889.jpg';
const none = { title: null, subtitle: null, image: null, featuredTitle: null };

describe('portada: diseño aprobado o lo que cambie la dueña', () => {
	it('sin catálogo, vacía, por defecto o con lo de la portada anterior queda el diseño', () => {
		expect(customCover(null)).toEqual(none);
		expect(customCover({ texts: {} })).toEqual(none);
		expect(customCover({ texts: { 'home.title': 'Encuentra lo que necesitas', 'home.heroImage': old, 'home.featuredTitle': 'Más consultados' } })).toEqual(none);
		expect(customCover({ texts: { 'home.heroImage': 'assets/images/catalog_hero.webp' } })).toEqual(none);
	});
	it('usa solo lo que cambió', () => {
		const photo = 'https://x.supabase.co/storage/v1/object/public/catalog/site/home/nueva.webp';
		expect(customCover({ texts: { 'home.title': ' San Valentín ', 'home.heroImage': old } })).toEqual({ ...none, title: 'San Valentín' });
		expect(customCover({ texts: { 'home.heroImage': photo } }).image).toBe(photo);
	});
});

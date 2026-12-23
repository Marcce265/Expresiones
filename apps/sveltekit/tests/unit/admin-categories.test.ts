import { describe, expect, it } from 'vitest';
import {
	CategoryError,
	canHide,
	categoryName,
	categoryTabs,
	createCategory,
	deleteCategory,
	familyCategorySlug,
	hasProductsMessage,
	hideWarning,
	moveCategory,
	nextSortOrder,
	productCounts,
	slugify,
	sortedCategories,
	uniqueSlug,
	updateCategory,
	validateCategoryName,
	type CategoryDb
} from '../../src/lib/admin/categories.ts';
import { friendlyCategory } from '../../src/lib/admin/analytics.ts';
import type { RawCategory } from '../../src/lib/admin/types.ts';

const cat = (slug: string, name: string, sort_order: number, active = true): RawCategory => ({ id: `id-${slug}`, slug, name, active, sort_order });
const base = [cat('materials', 'Materiales', 10), cat('korean_paper', 'Papel Coreano', 12), cat('crowns', 'Coronas', 14), cat('bouquets', 'Ramos', 20)];

describe('identificador (slug) de una categoría', () => {
	it('minúsculas, sin tildes y espacios a guion', () => {
		expect(slugify('Cajas de regalo')).toBe('cajas-de-regalo');
		expect(slugify('  Papel  Crepé & Más  ')).toBe('papel-crepe-mas');
		expect(slugify('Ñandú Ángel Ü')).toBe('nandu-angel-u');
		expect(slugify('Año 2027!')).toBe('ano-2027');
	});
	it('cumple el formato de la base: 2 a 40 caracteres', () => {
		for (const name of ['A', '🎁', 'Cajas', 'x'.repeat(60), 'Muy '.repeat(15), '--hola--']) {
			const slug = slugify(name);
			expect(slug).toMatch(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/);
			expect(slug.length).toBeGreaterThanOrEqual(2);
			expect(slug.length).toBeLessThanOrEqual(40);
		}
		expect(slugify('🎁')).toBe('categoria');
		expect(slugify('A')).toBe('categoria-a');
	});
	it('si ya existe añade -2, -3… sin pasar de 40', () => {
		expect(uniqueSlug('Cajas', ['materials'])).toBe('cajas');
		expect(uniqueSlug('Cajas', ['cajas'])).toBe('cajas-2');
		expect(uniqueSlug('Cajas', ['cajas', 'cajas-2'])).toBe('cajas-3');
		expect(uniqueSlug('Materiales', base.map((item) => item.slug))).toBe('materiales');
		const long = 'a'.repeat(40);
		const next = uniqueSlug(long, [long]);
		expect(next).toBe(`${'a'.repeat(38)}-2`);
		expect(next.length).toBe(40);
	});
});

describe('nombre de la categoría', () => {
	const others = ['Materiales', 'Papel Coreano'];
	it('acepta un nombre normal', () => {
		expect(validateCategoryName('Cajas', others)).toBeNull();
		expect(validateCategoryName('  Cajas  de regalo ', others)).toBeNull();
		expect(validateCategoryName('a'.repeat(60), others)).toBeNull();
	});
	it('rechaza vacío, largo y signos peligrosos', () => {
		expect(validateCategoryName('', others)).toBe('Escribe el nombre de la categoría.');
		expect(validateCategoryName('   ', others)).toBe('Escribe el nombre de la categoría.');
		expect(validateCategoryName('a'.repeat(61), others)).toBe('El nombre puede tener hasta 60 letras.');
		for (const bad of ['Caj<as', 'Cajas>', '{Cajas}', 'a}b']) expect(validateCategoryName(bad, others)).toBe('El nombre no puede llevar los signos < > { }.');
	});
	it('no repite otro nombre sin importar mayúsculas, tildes ni espacios', () => {
		expect(validateCategoryName('materiales', others)).toMatch(/Ya tienes/);
		expect(validateCategoryName('PAPEL  coréano', others)).toMatch(/Ya tienes/);
		expect(validateCategoryName('Papel Coreano', [])).toBeNull();
	});
});

describe('orden de las categorías', () => {
	it('ordena por sort_order y deja las ocultas al final en las pestañas', () => {
		const list = [cat('b', 'B', 30), cat('a', 'A', 10, false), cat('c', 'C', 20)];
		expect(sortedCategories(list).map((item) => item.slug)).toEqual(['a', 'c', 'b']);
		expect(categoryTabs(list).map((tab) => [tab.slug, tab.active])).toEqual([['c', true], ['b', true], ['a', false]]);
	});
	it('subir y bajar intercambia solo las dos vecinas', () => {
		expect(moveCategory(base, 1, -1)).toEqual([
			{ id: 'id-korean_paper', sort_order: 10 },
			{ id: 'id-materials', sort_order: 12 }
		]);
		expect(moveCategory(base, 2, 1)).toEqual([
			{ id: 'id-crowns', sort_order: 20 },
			{ id: 'id-bouquets', sort_order: 14 }
		]);
		expect(moveCategory(base, 0, -1)).toEqual([]);
		expect(moveCategory(base, 3, 1)).toEqual([]);
	});
	it('con números repetidos vuelve a numerar solo lo que cambia', () => {
		const tied = [cat('a', 'A', 5), cat('b', 'B', 5), cat('c', 'C', 5)];
		const changes = moveCategory(tied, 0, 1);
		expect(changes.length).toBeGreaterThan(0);
		const final = new Map(tied.map((item) => [item.id, item.sort_order]));
		for (const change of changes) final.set(change.id, change.sort_order);
		expect(new Set(final.values()).size).toBe(3);
		expect((final.get('id-b') ?? 0) < (final.get('id-a') ?? 0)).toBe(true);
	});
	it('una categoría nueva va al final', () => {
		expect(nextSortOrder(base)).toBe(30);
		expect(nextSortOrder([])).toBe(10);
		expect(nextSortOrder([cat('x', 'X', 999_995)])).toBe(1_000_000);
	});
});

describe('ocultar y eliminar', () => {
	it('no deja la tienda sin ninguna categoría visible', () => {
		const counts = new Map([['materials', 1], ['korean_paper', 1]]);
		expect(canHide(base, 'id-materials', counts)).toBe(true);
		counts.delete('korean_paper');
		expect(canHide(base, 'id-materials', counts)).toBe(false);
		expect(canHide(base, 'id-crowns', counts)).toBe(true);
		const one = [cat('a', 'A', 1), cat('b', 'B', 2, false)];
		expect(canHide(one, 'id-a', counts)).toBe(false);
		expect(canHide(one, 'id-b', counts)).toBe(true);
	});
	it('avisa cuántos productos dejarán de verse', () => {
		expect(hideWarning(0)).toBeNull();
		expect(hideWarning(1)).toBe('Su 1 producto dejará de verse en la tienda.');
		expect(hideWarning(33)).toBe('Sus 33 productos dejarán de verse en la tienda.');
	});
});

describe('categoría de cada producto', () => {
	const family = (category_id: string | null, attributes: Record<string, unknown> | null = {}) => ({ category_id, kind: 'material', attributes });
	it('manda el category_id; sin él, la regla antigua por attributes.module', () => {
		expect(familyCategorySlug(family('id-crowns'), base)).toBe('crowns');
		expect(familyCategorySlug(family('id-crowns', { module: 'korean_paper' }), base)).toBe('crowns');
		expect(familyCategorySlug(family(null, { module: 'korean_paper' }), base)).toBe('korean_paper');
		expect(familyCategorySlug(family('id-que-no-existe', { module: 'crowns' }), base)).toBe('crowns');
		expect(familyCategorySlug(family(null), base)).toBe('materials');
	});
	it('cuenta los productos de cada categoría (también los ocultos)', () => {
		const counts = productCounts([family('id-materials'), family('id-materials'), family('id-korean_paper'), family(null, { module: 'crowns' })], base);
		expect(counts.get('materials')).toBe(2);
		expect(counts.get('korean_paper')).toBe(1);
		expect(counts.get('crowns')).toBe(1);
		expect(counts.get('bouquets')).toBeUndefined();
	});
	it('el nombre sale de la tabla, con respaldo en las etiquetas conocidas', () => {
		expect(categoryName('korean_paper', [cat('korean_paper', 'Papeles', 1)])).toBe('Papeles');
		expect(categoryName('crowns', [])).toBe('Coronas');
		expect(categoryName('otra_cosa', [])).toBe('otra cosa');
		expect(friendlyCategory('cajas', new Map([['cajas', 'Cajas']]))).toBe('Cajas');
		expect(friendlyCategory('crowns', new Map())).toBe('Coronas');
		expect(friendlyCategory('otra_cosa')).toBe('otra cosa');
	});
});

describe('escrituras en la base', () => {
	function fakeDb(result: { data?: unknown[]; error?: { code?: string; message: string } }) {
		const calls: { op: string; values?: unknown; column?: string; value?: unknown }[] = [];
		const done = (call: (typeof calls)[number]) => ({ select: () => (calls.push(call), Promise.resolve({ data: result.data ?? null, error: result.error ?? null })) });
		const db: CategoryDb = {
			from: () => ({
				insert: (values) => done({ op: 'insert', values }),
				update: (values) => ({ eq: (column, value) => done({ op: 'update', values, column, value }) }),
				delete: () => ({ eq: (column, value) => done({ op: 'delete', column, value }) })
			})
		};
		return { db, calls };
	}

	it('crear solo pide el nombre y genera el identificador, el orden y el tipo', async () => {
		const { db, calls } = fakeDb({ data: [{ ...cat('cajas-de-regalo', 'Cajas de regalo', 30) }] });
		const created = await createCategory(db, '  Cajas   de regalo ', base);
		expect(created.slug).toBe('cajas-de-regalo');
		expect(calls[0]).toEqual({
			op: 'insert',
			values: { slug: 'cajas-de-regalo', name: 'Cajas de regalo', kind: 'material', description: '', active: true, sort_order: 30 }
		});
	});
	it('renombrar y ocultar actualizan por id', async () => {
		const { db, calls } = fakeDb({ data: [cat('materials', 'Todo', 10)] });
		await updateCategory(db, 'id-materials', { name: 'Todo' });
		await updateCategory(db, 'id-materials', { active: false });
		expect(calls.map((call) => [call.op, call.column, call.value, call.values])).toEqual([
			['update', 'id', 'id-materials', { name: 'Todo' }],
			['update', 'id', 'id-materials', { active: false }]
		]);
	});
	it('eliminar con productos (23503) explica qué hacer', async () => {
		const { db } = fakeDb({ error: { code: '23503', message: 'violates foreign key constraint' } });
		await expect(deleteCategory(db, 'id-materials')).rejects.toMatchObject({ kind: 'has-products', message: hasProductsMessage });
		await expect(deleteCategory(db, 'id-materials')).rejects.toBeInstanceOf(CategoryError);
	});
	it('sin filas afectadas es falta de permiso, no éxito', async () => {
		const { db } = fakeDb({ data: [] });
		await expect(deleteCategory(db, 'x')).rejects.toMatchObject({ kind: 'forbidden' });
		await expect(updateCategory(db, 'x', { name: 'Y' })).rejects.toMatchObject({ kind: 'forbidden' });
	});
	it('un error de la base se muestra en español, sin nombres técnicos', async () => {
		const { db } = fakeDb({ error: { code: '42501', message: 'new row violates row-level security policy for table "categories"' } });
		const error = await createCategory(db, 'Cajas', base).catch((caught: unknown) => caught as Error);
		expect(error.message).toMatch(/^No se pudo crear la categoría/);
		expect(error.message).not.toMatch(/categories|row-level/i);
	});
});

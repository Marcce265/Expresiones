import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/snapshot-small.json';
import { adaptSnapshot } from '../../src/lib/catalog/adapter';
import {
	defaultCategories,
	resolveRequestedCategory,
	visibleCategories,
} from '../../src/lib/catalog/categories';
import { isHomeProduct } from '../../src/lib/catalog/home';
import { productsInCategory } from '../../src/lib/catalog/view';
import { activeNav, navHref } from '../../src/lib/components/nav';
import { productLook } from '../../src/lib/components/productLook';
import { searchProducts } from '../../src/lib/domain/search';
import type { SnapshotCategory, StorefrontSnapshot } from '../../src/lib/catalog/types';

const base = 'https://proyecto.example.supabase.co';
const materialsId = '8ee64c1b-17d7-4d46-b968-aa6d36dacdd4';
const paperId = '11111111-1111-4111-8111-111111111111';
const crownsId = '22222222-2222-4222-8222-222222222222';
const cajasId = '33333333-3333-4333-8333-333333333333';
const ocultaId = '44444444-4444-4444-8444-444444444444';

function category(id: string, slug: string, name: string, sort: number, active = true): SnapshotCategory {
	return { id, slug, name, kind: 'material', description: '', active, sort_order: sort, cover_path: null };
}

/** Snapshot nuevo: korean_paper y crowns existen; las familias de Papel Coreano apuntan a korean_paper. */
function newSnapshot(extra: SnapshotCategory[] = []): StorefrontSnapshot {
	const source = JSON.parse(JSON.stringify(fixture)) as StorefrontSnapshot;
	source.categories = [
		category(materialsId, 'materials', 'Materiales', 10),
		category(paperId, 'korean_paper', 'Papel Coreano', 12),
		category(crownsId, 'crowns', 'Coronas', 14),
		...extra,
	];
	for (const family of source.families) {
		if (family.slug.startsWith('papel-coreano')) family.category_id = paperId;
	}
	return source;
}

function withFamily(snapshot: StorefrontSnapshot, slug: string, categoryId: string): void {
	const template = snapshot.families.find((family) => family.slug === 'maquina-cortadora');
	if (!template) throw new Error('falta la familia de ejemplo');
	snapshot.families.push({ ...template, id: `fam-${slug}`, slug, name: slug, category_id: categoryId, sort_order: 999 });
}

const adapt = (snapshot: StorefrontSnapshot) => adaptSnapshot(snapshot, { supabaseUrl: base });

describe('categoría de la familia por category_id', () => {
	it('la categoría del snapshot manda y trae el nombre visible', () => {
		const catalog = adapt(newSnapshot());
		const paper = catalog.products.find((product) => product.id === 'papel-coreano-m-01');
		expect(paper?.category).toBe('korean_paper');
		expect(paper?.categoryName).toBe('Papel Coreano');
		expect(catalog.products.find((product) => product.id === 'floratape')?.category).toBe('materials');
	});

	it('una familia de Papel Coreano en Materiales ya no se deduce por atributos (category_id manda)', () => {
		const snapshot = newSnapshot();
		for (const family of snapshot.families) family.category_id = materialsId;
		const catalog = adapt(snapshot);
		expect(catalog.products.find((product) => product.id === 'papel-coreano-m-01')?.category).toBe('materials');
	});

	it('snapshot viejo (categorías sin cover_path): respaldo por módulo y tipo', () => {
		const catalog = adapt(JSON.parse(JSON.stringify(fixture)) as StorefrontSnapshot);
		expect(catalog.products.find((product) => product.id === 'papel-coreano-m-01')?.category).toBe('korean_paper');
		expect(catalog.products.find((product) => product.id === 'floratape')?.category).toBe('materials');
		expect(catalog.categories.map((item) => item.slug)).toEqual(['materials', 'korean_paper']);
		expect(catalog.categories.map((item) => item.name)).toEqual(['Materiales', 'Papel Coreano']);
	});

	it('familia sin category_id en un snapshot nuevo: respaldo por atributos si esa categoría está activa', () => {
		const snapshot = newSnapshot();
		for (const family of snapshot.families) {
			if (family.slug === 'papel-coreano-m-01') family.category_id = '';
		}
		const catalog = adapt(snapshot);
		expect(catalog.products.find((product) => product.id === 'papel-coreano-m-01')?.category).toBe('korean_paper');
	});

	it('la familia de una categoría oculta no aparece (ni se puede abrir por su dirección)', () => {
		const snapshot = newSnapshot();
		withFamily(snapshot, 'secreta', ocultaId); // la categoría oculta no viaja en el snapshot
		const catalog = adapt(snapshot);
		expect(catalog.products.some((product) => product.id === 'secreta')).toBe(false);
		// Una categoría inactiva tampoco cuenta.
		const inactive = newSnapshot([category(ocultaId, 'oculta', 'Oculta', 40, false)]);
		withFamily(inactive, 'secreta', ocultaId);
		const adapted = adapt(inactive);
		expect(adapted.products.some((product) => product.id === 'secreta')).toBe(false);
		expect(adapted.categories.some((item) => item.slug === 'oculta')).toBe(false);
	});
});

describe('categorías visibles', () => {
	it('una categoría nueva aparece sola, en el orden de sort_order', () => {
		const snapshot = newSnapshot([category(cajasId, 'cajas', 'Cajas', 11)]);
		withFamily(snapshot, 'caja-kraft', cajasId);
		const catalog = adapt(snapshot);
		expect(visibleCategories(catalog).map((item) => item.slug)).toEqual(['materials', 'cajas', 'korean_paper']);
		expect(visibleCategories(catalog)[1]?.name).toBe('Cajas');
		const cajas = productsInCategory(catalog.products, 'cajas');
		expect(cajas.map((product) => product.id)).toEqual(['caja-kraft']);
		// Se busca por el nombre de la categoría y entra en la portada.
		expect(searchProducts(catalog.products, 'cajas')[0]?.product.id).toBe('caja-kraft');
		expect(isHomeProduct(cajas[0]!)).toBe(true);
	});

	it('una categoría sin familias no aparece (Coronas)', () => {
		const catalog = adapt(newSnapshot([category(cajasId, 'cajas', 'Cajas', 11)]));
		expect(catalog.categories.map((item) => item.slug)).toContain('crowns');
		expect(visibleCategories(catalog).map((item) => item.slug)).toEqual(['materials', 'korean_paper']);
	});

	it('categoría pedida inexistente: cae en la primera; mientras carga se respeta la pedida', () => {
		const catalog = adapt(newSnapshot());
		const visible = visibleCategories(catalog);
		expect(resolveRequestedCategory('korean_paper', visible)).toBe('korean_paper');
		expect(resolveRequestedCategory('crowns', visible)).toBe('materials');
		expect(resolveRequestedCategory(null, visible)).toBe('materials');
		expect(resolveRequestedCategory('cajas', defaultCategories, false)).toBe('cajas');
		expect(visibleCategories(null)).toBe(defaultCategories);
	});
});

describe('navegación y aspecto de categorías nuevas', () => {
	it('el destino activo usa la categoría pedida o la primera', () => {
		const slugs = ['materials', 'cajas', 'korean_paper'];
		expect(activeNav({ pathname: '/catalogo', category: 'cajas', categories: slugs }).sidebar).toBe('category:cajas');
		expect(activeNav({ pathname: '/catalogo', category: 'otra', categories: slugs }).sidebar).toBe('category:materials');
		expect(activeNav({ pathname: '/producto/x', category: null, categories: slugs }).bar).toBe('catalog');
		expect(navHref('category:korean_paper')).toBe('/catalogo?categoria=korean_paper');
		expect(navHref('help')).toBe('/ayuda');
	});

	it('emojis: los conocidos igual que antes y 🎁 para las nuevas', () => {
		const attributes = {};
		expect(productLook({ id: 'a', category: 'korean_paper', attributes }).emoji).toBe('💌');
		expect(productLook({ id: 'a', category: 'materials', attributes }).emoji).toBe('🌷');
		expect(productLook({ id: 'a', category: 'cajas', attributes }).emoji).toBe('🎁');
	});
});

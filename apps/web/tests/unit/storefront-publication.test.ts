import { describe, expect, it } from 'vitest';
import snapshot from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import { publicCards } from '../../functions/storefront-cards';
import { projectCatalog } from '../../src/lib/catalog/project';
import type { CatalogDocument } from '../../src/lib/catalog/document';

const catalog = projectCatalog(snapshot.input);

describe('HTML inicial del catálogo vigente', () => {
  it('mantiene el acceso por variante desde la portada y evita datos fuera del resultado', () => {
    expect(publicCards({ version: 3, items: [] }, '/', '')).toBeNull();
    expect(publicCards(catalog, '/ayuda/', '')).toBeNull();
    expect(publicCards(catalog, '/', '')).toMatchObject({
      selector: '[data-home-grid]',
      html: expect.stringContaining(
        'data-href="/producto/papel-qa/?opcion=azul"',
      ),
      more: false,
    });
    expect(publicCards({ ...catalog, products: [] }, '/', '')?.html).toBe('');
  });
  it('filtra por módulo y SKU, y escapa nombres que vienen de la base de datos', () => {
    expect(
      publicCards(catalog, '/catalogo/papel-coreano/', 'imposible')?.html,
    ).toBe('');
    expect(
      publicCards(catalog, '/catalogo/papel-coreano/', 'PAPEL')?.html,
    ).toContain('data-quick-product="papel-qa"');
    const product = catalog.products?.find(({ id }) => id === 'papel-qa');
    expect(product).toBeDefined();
    const unsafe: CatalogDocument = {
      ...catalog,
      products: [
        {
          ...product!,
          name: 'Tienda <flor> & hoja',
          imageUrl: null,
          thumbnailUrl: null,
          variants: [],
        },
      ],
    };
    const output = publicCards(unsafe, '/catalogo/', '')?.html;
    expect(output).toContain('Tienda &lt;flor&gt; &amp; hoja');
    expect(output).toContain('data-quick-add');
    expect(output).not.toContain('<img');
    expect(publicCards(unsafe, '/', '')?.html).not.toContain('<img');
  });
  it('mantiene la primera página y habilita cargar más con más resultados', () => {
    const first = catalog.products![0]!;
    const many = Array.from({ length: 50 }, (_, index) => ({
      ...first,
      id: 'producto-' + index,
      sortOrder: index,
    }));
    expect(
      publicCards({ ...catalog, products: many }, '/catalogo/', '')?.more,
    ).toBe(true);
    const firstPage = publicCards(
      { ...catalog, products: many },
      '/catalogo/',
      '',
    )?.html;
    expect(firstPage).toContain('data-quick-product="producto-0"');
    expect(firstPage).not.toContain('data-quick-product="producto-49"');
  });
});

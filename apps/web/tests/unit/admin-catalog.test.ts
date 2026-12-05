import { expect, test, vi } from 'vitest';
import {
  initialDraft,
  blankVariant,
  readDraft,
  validateDraft,
  type Snapshot,
} from '../../functions/admin/catalog-fields';
import {
  dashboard,
  editor,
  page,
  visibleItems,
} from '../../functions/admin/catalog-view';
import {
  reorderedIds,
  onRequestGet,
  onRequestPost,
} from '../../functions/api/admin/catalog';
import { authorizeAdmin } from '../../functions/api/admin/session';

vi.mock('../../functions/api/admin/session');
const host = 'https://expresiones-astro-staging.pages.dev';
const path = '/api/admin/catalog';
const snapshot: Snapshot = {
  version: 42,
  categories: [
    { id: 'materials', name: 'Materiales', active: true },
    { id: 'korean_paper', name: 'Papel Coreano', active: true },
    { id: 'crowns', name: 'Coronas', active: false },
  ],
  items: [
    {
      id: 'primero',
      name: 'Papel áspero',
      category: 'materials',
      description: 'Acabado natural',
      sku: 'PAP-01',
      price: 5,
      active: true,
      merged: false,
      stockStatus: 'in_stock',
      variants: [{ name: 'Rosa inglés', sku: 'RS-1' }],
    },
    {
      id: 'fusionado',
      name: 'Duplicado',
      category: 'materials',
      description: '',
      sku: null,
      price: 5,
      active: false,
      merged: true,
      stockStatus: 'out_of_stock',
      variants: [],
    },
    {
      id: 'segundo',
      name: 'Cinta lisa',
      category: 'materials',
      description: '',
      sku: null,
      price: 6,
      active: false,
      merged: false,
      stockStatus: 'check_availability',
      variants: [],
    },
    {
      id: 'tercero',
      name: 'Guía',
      category: 'materials',
      description: '',
      sku: null,
      price: 6,
      active: true,
      merged: false,
      stockStatus: 'check_availability',
      variants: [],
    },
  ],
  editor: null,
};

function form(action = 'save', version = 42) {
  return new URLSearchParams({
    action,
    version: String(version),
    'f.name': 'Producto <sintético>',
    'f.id': 'prueba',
    'f.category': 'materials',
    'f.unitLabel': 'unidad',
    'f.basePrice': '9,25',
    'f.stockStatus': 'in_stock',
    'f.leadDays': '3',
    'f.productionPoints': '1',
    'f.isActive': 'true',
    'f.attributes': '{"acabado":"mate"}',
    'f.tags': 'mate\nblanco',
    'v.count': '0',
    't.count': '1',
    't.0.minQuantity': '12',
    't.0.unitPrice': '8.12',
  });
}
function call(query = '', body?: URLSearchParams, origin = host) {
  const context = {
    request: new Request(
      host + path + query,
      body ? { method: 'POST', headers: { Origin: origin }, body } : undefined,
    ),
    env: {},
    waitUntil() {},
  };
  return body ? onRequestPost(context) : onRequestGet(context);
}

test('filtra por módulo, acentos, SKU de variante y visibilidad sin listar fusionados', () => {
  for (const query of [
    'aspero',
    'PAP-01',
    'rosa ingles',
    'rs-1',
    'acabado natural',
  ])
    expect(
      visibleItems(snapshot, 'materials', query, 'all').map(({ id }) => id),
    ).toEqual(['primero']);
  expect(
    visibleItems(snapshot, 'materials', '', 'inactive').map(({ id }) => id),
  ).toEqual(['segundo']);
  expect(visibleItems(snapshot, 'crowns', '', 'all')).toEqual([]);
  expect(dashboard(snapshot, 'materials', '', 'all', false)).toContain(
    'Papel Coreano',
  );
});
test('reordena inicio, medio y final conservando las filas fusionadas en el orden transaccional', () => {
  expect(reorderedIds(snapshot, 'materials', 'tercero', 'first')).toEqual([
    'tercero',
    'fusionado',
    'primero',
    'segundo',
  ]);
  expect(reorderedIds(snapshot, 'materials', 'primero', 'down')).toEqual([
    'segundo',
    'fusionado',
    'primero',
    'tercero',
  ]);
  expect(reorderedIds(snapshot, 'materials', 'primero', 'last')).toEqual([
    'segundo',
    'fusionado',
    'tercero',
    'primero',
  ]);
  expect(reorderedIds(snapshot, 'materials', 'tercero', 'up')).toEqual([
    'primero',
    'fusionado',
    'tercero',
    'segundo',
  ]);
  expect(reorderedIds(snapshot, 'materials', 'primero', 'up')).toBeNull();
  expect(reorderedIds(snapshot, 'materials', 'fuera', 'first')).toBeNull();
});
test('valida importes, atributos, SKU y tramos de un borrador con muchas variantes', () => {
  const f = form();
  const draft = readDraft(f);
  draft.variants = Array.from({ length: 90 }, (_, i) => ({
    ...blankVariant(),
    values: {
      ...blankVariant().values,
      id: 'var-' + i,
      name: 'Variante ' + i,
      sku: 'SKU-' + i,
    },
  }));
  expect(validateDraft(draft)).toMatchObject({
    family: {
      basePrice: 9.25,
      leadDays: 3,
      priceTiers: [{ minQuantity: 12, unitPrice: 8.12 }],
    },
  });
  draft.tiers.push({ minQuantity: '12', unitPrice: '7' });
  expect(validateDraft(draft)).toMatchObject({
    message: expect.stringContaining('cantidad mínima distinta'),
  });
  draft.variants[89]!.values['sku'] = 'sku-0';
  expect(validateDraft(draft)).toMatchObject({
    message: expect.stringContaining('SKU distintos'),
  });
  f.set('f.attributes', '[1]');
  expect(validateDraft(readDraft(f))).toMatchObject({
    message: expect.stringContaining('Atributos'),
  });
  f.set('v.count', '1001');
  expect(() => readDraft(f)).toThrow();
});
test('el HTML escapa los datos, separa el borrador y aplica no-store y CSP al editor', async () => {
  const draft = initialDraft(null, 'materials');
  draft.values['name'] = '<script>saque</script>';
  const response = page(
    editor(snapshot, draft, '', 42, '<p>error</p>', true),
    422,
    [],
    true,
  );
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(response.headers.get('content-security-policy')).toMatch(
    /script-src 'nonce-/u,
  );
  const html = await response.text();
  expect(html).toContain('data-dirty');
  expect(html).toContain('&lt;script&gt;saque&lt;/script&gt;');
  expect(html).not.toContain('<script>saque');
});
test('rechaza AAL1 y origen ajeno, conserva edición ante 409 y solo redirige al guardar', async () => {
  vi.mocked(authorizeAdmin).mockResolvedValueOnce({ status: 403, cookies: [] });
  expect((await call()).status).toBe(403);
  expect((await call('', form(), 'https://externo.invalid')).status).toBe(403);

  const rpc = vi.fn(async (name: string) =>
    name === 'admin_get_catalog_v1'
      ? Response.json(snapshot)
      : Response.json([{ slug: 'prueba', content_version: 43 }]),
  );
  vi.mocked(authorizeAdmin).mockResolvedValue({ cookies: [], rpc });
  const stale = await call('', form('save', 41));
  expect(stale.status).toBe(409);
  expect(await stale.text()).toContain('Producto &lt;sintético&gt;');
  expect(
    rpc.mock.calls.every(([name]) => name === 'admin_get_catalog_v1'),
  ).toBe(true);
  expect((await call('', form('add-variant'))).status).toBe(200);
  const result = await call('', form());
  expect(result.status).toBe(303);
  expect(result.headers.get('location')).toBe(
    path + '?edit=prueba&notice=saved',
  );
  expect(rpc).toHaveBeenCalledWith(
    'admin_edit_catalog_v1',
    expect.objectContaining({
      expected_version: 42,
      payload: expect.objectContaining({ id: 'prueba' }),
    }),
  );
});

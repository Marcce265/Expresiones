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
  vi.mocked(authorizeAdmin).mockResolvedValue({
    cookies: [],
    rpc,
    storage: { upload: vi.fn(), remove: vi.fn() },
  });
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

function savedSnapshot(active = true): Snapshot {
  const formData = form();
  formData.set('f.isActive', active ? 'true' : '');
  formData.set('v.count', '1');
  for (const [key, value] of Object.entries({
    id: 'rosa',
    name: 'Rosa',
    sku: 'RS-1',
    reference: '123e4567-e89b-42d3-a456-426614174000',
    stockStatus: 'in_stock',
    colorHex: '#ff0000',
    priceOverride: '1.2',
    't.count': '1',
    't.0.minQuantity': '3',
    't.0.unitPrice': '0.9',
    't.0.label': 'Oferta',
  }))
    formData.set('v.0.' + key, value);
  const data = validateDraft(readDraft(formData));
  if ('message' in data) throw new Error(data.message);
  return { ...snapshot, editor: data.family };
}

function mockRpc(
  doc: Snapshot = snapshot,
  next = Response.json({}, { status: 200 }),
) {
  const rpc = vi.fn(async (name: string) =>
    name === 'admin_get_catalog_v1' ? Response.json(doc) : next.clone(),
  );
  vi.mocked(authorizeAdmin).mockResolvedValue({
    cookies: [],
    rpc,
    storage: { upload: vi.fn(), remove: vi.fn() },
  });
  return rpc;
}

test('navega tablero, módulos, orden y editor con familias activas u ocultas', async () => {
  mockRpc(savedSnapshot());
  for (const [query, expected] of [
    ['', 'Catálogo administrativo'],
    ['?category=crowns', 'No hay productos'],
    ['?view=new&category=materials', 'Nuevo producto'],
    ['?view=order&category=materials', 'Terminar de ordenar'],
    ['?status=active&q=aspero', '1 producto'],
    ['?status=inactive', 'Cinta lisa'],
    ['?edit=prueba&notice=saved', 'Ocultar producto'],
    ['?notice=desconocido', 'Catálogo administrativo'],
  ]) {
    const response = await call(query);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(expected);
  }
  mockRpc({ ...savedSnapshot(false), items: [] });
  const text = await (await call('?edit=prueba')).text();
  expect(text).toContain('Restaurar producto');
  expect(text).toContain('Eliminar definitivamente');
  mockRpc({ ...snapshot, categories: [] });
  expect((await call('?view=new')).status).toBe(200);
  expect((await call('?edit=inexistente')).status).toBe(404);
  expect((await call('?edit=INVALIDO')).status).toBe(400);
  expect(
    editor(snapshot, initialDraft(null, ''), 'faltante', 42, '', true),
  ).toContain('faltante');
});

test('admite añadir y quitar tramos y variantes nuevas sin persistir', async () => {
  const mock = mockRpc();
  const basic = form('add-tier.family');
  expect(await (await call('', basic)).text()).toContain('t.count" value="2');
  basic.set('action', 'remove-tier.family.0');
  expect(await (await call('', basic)).text()).toContain('t.count" value="0');
  basic.set('action', 'add-tier.0');
  expect((await call('', basic)).status).toBe(400);
  basic.set('action', 'add-variant');
  expect(await (await call('', basic)).text()).toContain('Variante nueva');
  basic.set('v.count', '1');
  basic.set('action', 'add-tier.0');
  expect(await (await call('', basic)).text()).toContain(
    'v.0.t.count" value="1',
  );
  basic.set('action', 'remove-tier.0.1');
  expect((await call('', basic)).status).toBe(400);
  basic.set('action', 'remove-variant.0');
  expect((await call('', basic)).status).toBe(200);
  basic.set('v.0.reference', '123e4567-e89b-42d3-a456-426614174000');
  expect((await call('', basic)).status).toBe(200);
  basic.set('action', 'toggle-variant.0');
  basic.set('v.0.isActive', 'true');
  expect(await (await call('', basic)).text()).toContain('Oculta en la tienda');
  basic.set('action', 'up-variant.0');
  expect((await call('', basic)).status).toBe(400);
  basic.set('v.count', '2');
  basic.set('action', 'down-variant.0');
  expect((await call('', basic)).status).toBe(200);
  basic.set('action', 'move-variant.1.0');
  expect((await call('', basic)).status).toBe(200);
  basic.set('action', 'remove-variant.2');
  expect((await call('', basic)).status).toBe(400);
  basic.set('reference', 'ID_MALO');
  expect((await call('', basic)).status).toBe(400);
  expect(
    mock.mock.calls.every(([name]) => name === 'admin_get_catalog_v1'),
  ).toBe(true);
});

test('enruta visibilidad, eliminación y orden usando la misma versión de la vista', async () => {
  const mocked = mockRpc(savedSnapshot(false));
  for (const [action, expected] of [
    ['hide', '?edit=primero&notice=hidden'],
    ['restore', '?edit=primero&notice=restored'],
    ['delete', '?category=materials&notice=deleted'],
    ['last', '?category=materials&view=order&notice=reordered'],
  ] as const) {
    const edit = new URLSearchParams({
      id: 'primero',
      category: 'materials',
      version: '42',
      action,
    });
    const response = await call('', edit);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(path + expected);
  }
  expect(mocked).toHaveBeenCalledWith('admin_set_family_order_v1', {
    expected_version: 42,
    category_slug: 'materials',
    family_slugs: ['segundo', 'fusionado', 'tercero', 'primero'],
  });
  expect(
    (
      await call(
        '',
        new URLSearchParams({ id: 'PRIMERO', version: '42', action: 'up' }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await call(
        '',
        new URLSearchParams({ id: 'primero', version: '41', action: 'up' }),
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await call(
        '',
        new URLSearchParams({ id: 'primero', version: '42', action: 'up' }),
      )
    ).status,
  ).toBe(422);
  expect(
    (await call('', new URLSearchParams({ id: 'primero', version: '42' })))
      .status,
  ).toBe(400);
  expect(
    (
      await call(
        '',
        new URLSearchParams({ id: 'primero', version: '42', action: 'delete' }),
      )
    ).status,
  ).toBe(303);
});

test('conserva el borrador con errores del proveedor y rechaza solicitudes inválidas', async () => {
  mockRpc(savedSnapshot(), Response.json({ code: '23505' }, { status: 409 }));
  const edit = form();
  edit.set('f.basePrice', '-19');
  expect(await (await call('', edit)).text()).toContain('Precio base');
  edit.set('f.basePrice', '3,99');
  expect(await (await call('', edit)).text()).toContain('ya está en uso');
  const fields = new URLSearchParams({
    id: 'tercero',
    category: 'materials',
    version: '42',
    action: 'first',
  });
  expect((await call('', fields)).status).toBe(422);
  fields.set('action', 'restore');
  expect((await call('', fields)).status).toBe(422);
  edit.delete('version');
  expect((await call('', edit)).status).toBe(400);
  mockRpc(snapshot, new Response('Caído', { status: 500 }));
  expect((await call('', form())).status).toBe(503);
  mockRpc(snapshot, Response.json({ code: 'otro' }, { status: 500 }));
  expect((await call('', form())).status).toBe(503);
  vi.mocked(authorizeAdmin).mockResolvedValueOnce({ status: 503, cookies: [] });
  expect((await call()).status).toBe(503);
  const wrong = new Request(host + path, {
    method: 'POST',
    headers: { Origin: host },
    body: '{}',
  });
  expect(
    (await onRequestPost({ request: wrong, env: {}, waitUntil() {} })).status,
  ).toBe(400);
  const oversized = new URLSearchParams({
    version: '42',
    payload: 'a'.repeat(1024 * 1024),
  });
  expect((await call('', oversized)).status).toBe(400);
  vi.mocked(authorizeAdmin).mockResolvedValueOnce({
    cookies: [],
    rpc: async () => new Response(null, { status: 500 }),
    storage: { upload: vi.fn(), remove: vi.fn() },
  });
  expect((await call()).status).toBe(503);
});

test('reporta campos de variantes y preserva precios, referencias y tramos del documento guardado', () => {
  const saved = savedSnapshot(false).editor!;
  const draft = initialDraft(saved, 'materials');
  expect(validateDraft(draft)).toEqual({ family: saved });
  const variant = draft.variants[0]!;
  variant.values['attributes'] = '{';
  expect(validateDraft(draft)).toMatchObject({
    message: expect.stringContaining('Variante 1'),
  });
  variant.values['attributes'] = '';
  variant.tiers.push({ minQuantity: '3', unitPrice: '1.4' });
  expect(validateDraft(draft)).toMatchObject({
    message: expect.stringContaining('tramo de una variante'),
  });
  const huge = form();
  huge.set('v.count', '12');
  for (let i = 0; i < 12; i++) huge.set('v.' + i + '.t.count', '1000');
  expect(() => readDraft(huge)).toThrow();
});

test('acepta etiquetas omitidas y variante sin SKU propio', () => {
  const stored = initialDraft(savedSnapshot().editor, 'materials');
  delete stored.values['tags'];
  delete stored.variants[0]!.values['sku'];
  expect(validateDraft(stored)).toMatchObject({
    family: { tags: [], variants: [{ sku: null }] },
  });
});

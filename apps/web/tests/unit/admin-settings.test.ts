import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blankException,
  blankSwitch,
  documentFor,
  readDraft,
  savedDraft,
  weekdays,
} from '../../functions/admin/settings-fields';
import {
  auditView,
  settingsEditor,
  settingsLink,
} from '../../functions/admin/settings-view';
import {
  onRequestGet,
  onRequestPost,
} from '../../functions/api/admin/settings';

const { authorize } = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock('../../functions/api/admin/session', () => ({
  authorizeAdmin: authorize,
}));

const origin = 'https://example.invalid';
const available = {
  version: 7,
  images: ['example&image.webp'],
  data: {
    whatsappNumber: '00000000000',
    pickupLocation: {
      name: 'Local',
      address: 'Lugar de prueba',
      latitude: -12,
      longitude: -75,
    },
    texts: { 'home.title': 'Flores <de prueba>' },
    checkoutFields: [
      {
        id: 'first',
        label: 'Primero',
        hint: 'Texto',
        icon: 'info',
        scope: 'both',
        inputType: 'any',
        enabled: true,
      },
    ],
  },
};
const audit = {
  id: 1,
  action: 'update',
  resource_type: 'site_settings',
  resource_label: 'Portada',
  actor_email: null,
  changed_sections: ['contacto'],
  created_at: '2026-12-05T11:01:00Z',
} as const;
const args = (
  section = 'settings',
  body?: URLSearchParams,
  extra?: HeadersInit,
) => ({
  request: new Request(origin + settingsLink(section as 'settings'), {
    method: body ? 'POST' : 'GET',
    ...(body ? { body } : {}),
    headers: { origin, ...extra },
  }),
  env: {},
  waitUntil() {},
});
const form = (data: Record<string, string> = {}) =>
  new URLSearchParams({
    version: '7',
    action: 'save',
    whatsapp: '00000000000',
    'home.title': 'Versión QA',
    ...data,
  });
const rpc = vi.fn();
beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      Response.json(
        name === 'admin_get_storefront_document_v1'
          ? available
          : name === 'admin_list_audit_v1'
            ? [audit]
            : 8,
      ),
    ),
  );
  authorize.mockReset().mockResolvedValue({ cookies: ['test=renewed'], rpc });
});

describe('ajustes de la tienda', () => {
  it('tolera documentos viejos y conserva coordenadas, campos ocultos, iconos y reservas', () => {
    const old = savedDraft({
      checkoutFields: [null, { enabled: false }],
      reservedPointsByDate: { '2026-12-08': 3 },
    });
    expect(old.fields).toEqual([
      blankSwitch(),
      { ...blankSwitch(), enabled: false },
    ]);
    expect(old.weekdaySlots).toHaveLength(weekdays.length);
    expect(documentFor('capacity', old)).toMatchObject({
      minimumLeadDays: 0,
      timezone: 'America/Lima',
      reservedPointsByDate: { '2026-12-08': 3 },
    });
    const current = savedDraft(available.data);
    expect(documentFor('settings', current)).toMatchObject({
      pickupLocation: { latitude: -12, longitude: -75 },
      checkoutFields: [{ icon: 'info' }],
    });
    expect(
      savedDraft({ checkoutFields: 'malformado', pickupLocation: [] }).fields,
    ).toEqual([]);
  });
  it('mantiene valores inválidos para que el servidor decida y serializa cierres, horarios y excepciones', () => {
    const current = savedDraft({
      pickupTimeSlotsByWeekday: { '2': ['07:00 - 08:00'] },
      overridesByDate: { '2026-12-08': { isClosed: true } },
    });
    expect(current.weekdaySlots[1]).toEqual({
      enabled: true,
      slots: '07:00 - 08:00',
    });
    expect(current.exceptions[0]?.closed).toBe(true);
    readDraft(
      form({
        horizon: '3',
        lead: 'foo',
        count: '2',
        date0: '2026-12-31',
        closed0: 'yes',
        date1: '2027-01-01',
        exceptionPoints1: '20',
        slots: '07:00 - 08:00\r\n \n08:00 - 09:00',
        custom0: 'yes',
        slots0: '',
        pickup: '1',
        shalom: '6',
      }),
      'capacity',
      current,
    );
    expect(documentFor('capacity', current)).toMatchObject({
      horizonDays: 3,
      minimumLeadDays: 'foo',
      pickupTimeSlotsByWeekday: { '1': [] },
      pickupTimeSlots: ['07:00 - 08:00', '08:00 - 09:00'],
      deliveryWeekdays: { pickup: [1], shalom: [6] },
      overridesByDate: {
        '2026-12-31': { isClosed: true, reason: '' },
        '2027-01-01': { isClosed: false, capacityPoints: 20, reason: '' },
      },
    });
    current.exceptions.push({ ...blankException(), date: '2026-12-31' });
    expect(() => documentFor('capacity', current)).toThrow('Cada fecha');
    expect(() =>
      readDraft(form({ count: 'abc' }), 'capacity', current),
    ).toThrow(RangeError);
    expect(() => readDraft(form({ count: '41' }), 'checkout', current)).toThrow(
      RangeError,
    );
  });
  it('protege la API antes de leer o escribir y rechaza cambios de origen', async () => {
    authorize
      .mockResolvedValueOnce({ status: 401, cookies: [] })
      .mockResolvedValueOnce({ status: 403, cookies: [] })
      .mockResolvedValueOnce({ status: 503, cookies: [] });
    for (const code of [401, 403, 503])
      expect((await onRequestGet(args())).status).toBe(code);
    expect((await onRequestGet(args('invalid'))).status).toBe(404);
    expect(
      (
        await onRequestPost(
          args('settings', form(), { origin: 'https://other.invalid' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await onRequestGet(
          args('settings', undefined, { 'sec-fetch-site': 'cross-site' }),
        )
      ).status,
    ).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('escapa datos, muestra opciones y conserva los campos de otra sección al publicar', async () => {
    const view = await onRequestGet(args());
    expect(view.headers.get('Cache-Control')).toBe('no-store, private');
    expect(view.headers.getSetCookie()).toEqual(['test=renewed']);
    expect(await view.text()).toMatch(
      /Flores &lt;de prueba&gt;.*|example&amp;image\.webp/su,
    );
    const saved = await onRequestPost(args('settings', form()));
    expect(saved.status).toBe(303);
    expect(saved.headers.get('Location')).toBe(
      '/api/admin/settings?section=settings&saved=1',
    );
    expect(rpc).toHaveBeenLastCalledWith('admin_save_storefront_document_v1', {
      target: 'settings',
      expected_version: 7,
      payload: expect.objectContaining({
        texts: { 'home.title': 'Versión QA' },
        checkoutFields: expect.arrayContaining([
          expect.objectContaining({ id: 'first' }),
        ]),
      }),
    });
    expect(
      await (
        await onRequestGet({
          ...args(),
          request: new Request(
            origin + settingsLink('settings', { saved: '1' }),
          ),
        })
      ).text(),
    ).toContain('Cambios publicados.');
  });
  it.each([
    ['40001', 409, 'otra sesión'],
    ['42501', 403, 'ya no tiene acceso'],
    ['22023', 422, 'Revisa los horarios'],
    ['XX000', 503, 'reintentar'],
  ])(
    'mantiene el borrador si PostgreSQL devuelve %s',
    async (code, status, message) => {
      rpc
        .mockResolvedValueOnce(Response.json(available))
        .mockResolvedValueOnce(
          Response.json(
            { code, message: 'Revisa los horarios' },
            { status: 400 },
          ),
        );
      const response = await onRequestPost(args('settings', form()));
      expect(response.status).toBe(status);
      expect(await response.text()).toContain(message);
    },
  );
  it('reintenta después de una desconexión y detecta una revisión vieja antes de escribir', async () => {
    rpc
      .mockResolvedValueOnce(Response.json(available))
      .mockRejectedValueOnce(new Error('offline'));
    const pending = await onRequestPost(args('settings', form()));
    expect(pending.status).toBe(503);
    expect(await pending.text()).toContain('Versión QA');
    expect((await onRequestPost(args('settings', form()))).status).toBe(303);
    rpc.mockClear();
    expect(
      (await onRequestPost(args('settings', form({ version: '6' })))).status,
    ).toBe(409);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(
      (await onRequestPost(args('settings', form({ version: '0' })))).status,
    ).toBe(400);
    expect(
      (
        await onRequestPost(
          args('settings', form(), { 'content-type': 'application/json' }),
        )
      ).status,
    ).toBe(400);
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect((await onRequestGet(args())).status).toBe(503);
    rpc.mockResolvedValueOnce(
      Response.json({ code: '42501' }, { status: 403 }),
    );
    expect((await onRequestGet(args())).status).toBe(403);
  });
  it('añade, quita y reordena filas del borrador sin escribir a Supabase', async () => {
    const first = await onRequestPost(
      args('checkout', form({ action: 'add', count: '0' })),
    );
    expect(await first.text()).toContain('Campo 1');
    const reordered = await onRequestPost(
      args(
        'checkout',
        form({
          action: 'down.0',
          count: '2',
          label0: 'Primero',
          label1: 'Segundo',
        }),
      ),
    );
    const html = await reordered.text();
    expect(html.indexOf('Segundo')).toBeLessThan(html.indexOf('Primero'));
    const up = await onRequestPost(
      args(
        'checkout',
        form({
          action: 'up.1',
          count: '2',
          label0: 'Primero',
          label1: 'Segundo',
        }),
      ),
    );
    expect(up.status).toBe(200);
    const removed = await onRequestPost(
      args(
        'checkout',
        form({ action: 'remove.0', count: '1', label0: 'Primero' }),
      ),
    );
    expect(await removed.text()).not.toContain('value="Primero"');
    for (const action of ['', 'remove.7', 'up.0', 'unknown.x'])
      expect(
        (await onRequestPost(args('checkout', form({ action, count: '1' }))))
          .status,
      ).toBe(400);
    expect(
      (await onRequestPost(args('settings', form({ action: 'add' })))).status,
    ).toBe(400);
    expect(
      (
        await onRequestPost(
          args('capacity', form({ count: '0', action: 'add' })),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await onRequestPost(
          args('capacity', form({ count: '1', action: 'up.0' })),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await onRequestPost(
          args('capacity', form({ count: '999', action: 'add' })),
        )
      ).status,
    ).toBe(422);
    expect(
      rpc.mock.calls.every(
        ([name]) => name === 'admin_get_storefront_document_v1',
      ),
    ).toBe(true);
  });
  it('envía campos dinámicos y calendario mediante la misma RPC de escritura', async () => {
    const field = form({
      count: '1',
      id0: 'occasion',
      label0: 'Ocasión',
      hint0: 'Ejemplo',
      enabled0: 'yes',
      required0: 'yes',
      multiline0: 'yes',
      scope0: 'pickup',
      inputType0: 'lettersOnly',
    });
    expect((await onRequestPost(args('checkout', field))).status).toBe(303);
    expect(rpc).toHaveBeenLastCalledWith(
      'admin_save_storefront_document_v1',
      expect.objectContaining({
        target: 'settings',
        payload: expect.objectContaining({
          checkoutFields: [
            {
              id: 'occasion',
              label: 'Ocasión',
              hint: 'Ejemplo',
              icon: '',
              enabled: true,
              required: true,
              multiline: true,
              scope: 'pickup',
              inputType: 'lettersOnly',
            },
          ],
        }),
      }),
    );
    const dates = form({
      count: '1',
      date0: '2027-01-01',
      closed0: 'yes',
      reason0: 'Cierre',
      horizon: '50',
      lead: '3',
      points0: '24',
      slots: '09:00 - 10:00',
    });
    expect((await onRequestPost(args('capacity', dates))).status).toBe(303);
    expect(rpc).toHaveBeenLastCalledWith(
      'admin_save_storefront_document_v1',
      expect.objectContaining({
        target: 'capacity',
        payload: expect.objectContaining({
          horizonDays: 50,
          minimumLeadDays: 3,
          overridesByDate: {
            '2027-01-01': { isClosed: true, reason: 'Cierre' },
          },
        }),
      }),
    );
  });
  it('pagina un historial de solo lectura con cursor', async () => {
    expect(await (await onRequestGet(args('audit'))).text()).toContain(
      'Cuenta administrativa',
    );
    expect((await onRequestPost(args('audit', form()))).status).toBe(405);
    const older = (raw: string) => ({
      ...args('audit'),
      request: new Request(origin + settingsLink('audit', { before: raw })),
    });
    expect((await onRequestGet(older('x'))).status).toBe(400);
    expect(await (await onRequestGet(older('9'))).text()).toContain(
      'Volver a los cambios recientes',
    );
    expect(rpc).toHaveBeenLastCalledWith('admin_list_audit_v1', {
      before_id: 9,
    });
    expect(auditView([])).toContain('Aún no hay cambios');
    const rows = Array.from({ length: 26 }, (_, index) => ({
      ...audit,
      id: 50 - index,
      actor_email: 'admin@example.invalid',
      changed_sections: ['contacto'],
    }));
    expect(auditView(rows)).toContain('before=26');
    expect(auditView(rows)).toContain('admin@example.invalid');
    rpc.mockResolvedValueOnce(
      Response.json({ code: '42501' }, { status: 403 }),
    );
    expect((await onRequestGet(args('audit'))).status).toBe(403);
  });
  it('presenta ambos estados de entrega y las acciones correctas cuando hay filas', () => {
    const draft = savedDraft({
      deliveryWeekdays: { pickup: [1], shalom: [2] },
      pickupTimeSlotsByWeekday: { '1': ['07:00 - 08:00'] },
      overridesByDate: { '2026-12-08': { isClosed: true, reason: 'Cierre' } },
    });
    draft.fields = [
      blankSwitch(),
      { ...blankSwitch(), required: true, enabled: false, multiline: true },
    ];
    const checkout = settingsEditor('checkout', draft, [], 7, '', true, 200);
    expect(checkout).toMatch(/name="required1" value="yes" checked/u);
    expect(checkout).toMatch(/name="enabled1" value="yes">/u);
    const calendar = settingsEditor('capacity', draft, [], 7, '', false, 200);
    expect(calendar).toMatch(/name="pickup" value="1" checked/u);
    expect(calendar).toContain('Quitar excepción 1');
  });
});

describe('entrega con ubicación y calendario', () => {
  const settings = {
    ...available,
    data: {
      ...available.data,
      pickupLocation: {
        name: 'Expresiones QA',
        address: 'Dirección QA',
        latitude: -12,
        longitude: -75,
      },
    },
  };
  const schedule = {
    version: available.version,
    images: [],
    data: {
      deliveryWeekdays: { pickup: [3], shalom: [6] },
      pickupTimeSlots: ['12:00 - 13:00', '14:00 - 15:00'],
      pickupTimeSlotsByWeekday: { '7': ['11:00 - 12:00'] },
    },
  };
  function mockDocuments(capacity = schedule) {
    rpc.mockImplementation((name: string, args: { target: string }) =>
      Promise.resolve(
        Response.json(
          name === 'admin_get_storefront_document_v1'
            ? args.target === 'capacity'
              ? capacity
              : settings
            : available.version + 1,
        ),
      ),
    );
  }
  function deliveryForm(
    action = 'save',
    day = '3',
    start = '12:00',
    end = '15:00',
  ) {
    const result = form({
      action,
      count: '0',
      address: 'Dirección QA',
      name: 'Expresiones QA',
      latitude: '-12',
      longitude: '-75',
      pickup: day,
      shalom: '6',
      from2: start,
      to2: end,
    });
    return result;
  }

  it('habilita el marco solo en entrega, conserva tramos y publica ambos documentos con la misma revisión', async () => {
    mockDocuments();
    const response = await onRequestGet(args('delivery'));
    expect(response.headers.get('Content-Security-Policy')).toContain(
      'frame-src https://www.openstreetmap.org',
    );
    expect(await response.text()).toContain('Mapa del punto de recojo');
    const saved = await onRequestPost(args('delivery', deliveryForm()));
    expect(saved.status).toBe(303);
    expect(rpc).toHaveBeenLastCalledWith('admin_save_delivery_v1', {
      expected_version: 7,
      settings_payload: {
        pickupLocation: {
          name: 'Expresiones QA',
          address: 'Dirección QA',
          latitude: -12,
          longitude: -75,
        },
        checkoutFields: [],
      },
      schedule_payload: {
        deliveryWeekdays: { pickup: [3], shalom: [6] },
        pickupTimeSlotsByWeekday: {
          '3': ['12:00 - 13:00', '14:00 - 15:00'],
          '7': ['11:00 - 12:00'],
        },
      },
    });
  });

  it('protege la revisión, valida los días y conserva el borrador a través de los errores', async () => {
    mockDocuments({ ...schedule, version: schedule.version + 1 });
    expect((await onRequestGet(args('delivery'))).status).toBe(409);
    mockDocuments();
    const invalid = deliveryForm('save', '9');
    expect((await onRequestPost(args('delivery', invalid))).status).toBe(422);
    const duplicate = deliveryForm();
    duplicate.append('pickup', '3');
    expect((await onRequestPost(args('delivery', duplicate))).status).toBe(422);
    const missing = deliveryForm();
    missing.delete('shalom');
    expect((await onRequestPost(args('delivery', missing))).status).toBe(422);
    const reversed = await onRequestPost(
      args('delivery', deliveryForm('save', '3', '22:00', '10:00')),
    );
    expect(reversed.status).toBe(422);
    const page = await reversed.text();
    expect(page).toContain('name="from2" type="time" value="22:00"');
    expect(page).toContain('Dirección QA');
    const added = await onRequestPost(args('delivery', deliveryForm('add')));
    expect(await added.text()).toContain('Campo nuevo');
    expect(
      rpc.mock.calls.every(
        ([name]) => name === 'admin_get_storefront_document_v1',
      ),
    ).toBe(true);
  });

  it('reintenta sin publicar si falla el calendario y produce tramos completos y parciales', async () => {
    rpc.mockResolvedValueOnce(Response.json(settings));
    rpc.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect((await onRequestGet(args('delivery'))).status).toBe(503);
    mockDocuments();
    expect(
      (
        await onRequestPost(
          args('delivery', deliveryForm('save', '3', '09:10', '11:40')),
        )
      ).status,
    ).toBe(303);
    expect(rpc.mock.lastCall?.[1]).toMatchObject({
      schedule_payload: {
        pickupTimeSlotsByWeekday: {
          '3': ['09:10 - 10:10', '10:10 - 11:10', '11:10 - 11:40'],
        },
      },
    });
  });
});

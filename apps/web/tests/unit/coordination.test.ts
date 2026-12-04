import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import { onRequestPost } from '../../functions/api/coordination';
import {
  agenciesById,
  shalomAgencies,
} from '../../src/lib/coordination/directory';
import { activeFields, readContacts } from '../../src/lib/coordination/form';
import { mapSource } from '../../src/lib/coordination/map';
import {
  quoteSignature,
  type CoordinationOptions,
  type DeliverySelection,
} from '../../src/lib/coordination/protocol';
import { deliveryOptions } from '../../src/lib/coordination/schedule';
import { normalizeCapacitySnapshot } from '../../src/lib/domain/capacity';
import { parseStorefrontSnapshot } from '../../src/lib/domain/catalog';
import { resolveQuoteLines } from '../../src/lib/domain/pricing';
import agencySource from '../../../../assets/data/shalom_agencies.json';

const settings = parseStorefrontSnapshot(fixture.input, {
  mediaOrigin: 'https://test.invalid',
}).settings;
const clock = new Date('2027-01-01T04:59:00Z');
const capacity = {
  horizonDays: 7,
  weeklyCapacityPoints: { 1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 20, 7: 0 },
  deliveryWeekdays: { pickup: [1, 2, 3, 4, 5, 6], shalom: [1, 2, 3, 4, 5, 6] },
  pickupTimeSlots: ['08:00 - 09:00'],
  pickupTimeSlotsByWeekday: { 6: ['10:00 - 11:00'] },
  closedDates: ['2027-01-01', 'not-a-date'],
  availablePointsByDate: { '2027-01-01': 0, '2027-01-02': 30 },
};

it('usa Lima al cambiar de día y de año, respeta anticipación, excepción, cierre, domingo y horarios', () => {
  const open = normalizeCapacitySnapshot(capacity, 'public');
  const before = deliveryOptions(open, 21, 1, clock);
  expect(before.pickup[0]).toEqual({
    date: '2027-01-02',
    slots: ['10:00 - 11:00'],
  });
  expect(before.shalom[0]).toEqual({ date: '2027-01-02', slots: [] });
  expect(before.pickup.map(({ date }) => date)).not.toContain('2027-01-01');
  expect(before.shalom.map(({ date }) => date)).not.toContain('2027-01-03');

  const atMidnight = new Date('2027-01-01T05:00:00Z');
  expect(deliveryOptions(open, 21, 2, atMidnight).pickup[0]?.date).toBe(
    '2027-01-05',
  );
  expect(
    deliveryOptions(open, 21, 2, new Date('2026-12-31T21:00:00-08:00')),
  ).toEqual(deliveryOptions(open, 21, 2, atMidnight));
  expect(
    deliveryOptions(open, 21, 0, new Date('2027-01-02T15:00:00Z')).pickup[0]
      ?.date,
  ).toBe('2027-01-04');
  const full = Object.fromEntries(before.shalom.map(({ date }) => [date, 0]));
  const booked = normalizeCapacitySnapshot(
    { ...capacity, availablePointsByDate: { ...full, '2027-01-01': 0 } },
    'public',
  );
  expect(deliveryOptions(booked, 9999, 0, clock)).toEqual({
    pickup: [],
    shalom: [],
  });
});

it('publica exclusivamente agencias visibles que reciben y genera el mapa con el punto exacto', () => {
  expect(shalomAgencies.map(({ id }) => id)).toEqual(
    agencySource.agencies
      .filter(({ web, canReceive }) => web && canReceive)
      .map(({ id }) => id),
  );
  expect(agenciesById.size).toBe(shalomAgencies.length);
  expect(
    shalomAgencies.every(
      ({ department, province, district }) =>
        department && province && district,
    ),
  ).toBe(true);
  const url = new URL(mapSource(-12.1, -77.2));
  expect(url.origin).toBe('https://www.openstreetmap.org');
  expect(url.searchParams.get('marker')).toBe('-12.1,-77.2');
});

it('aplica ámbito, reglas de campos de admin y requisitos de contacto por método', () => {
  const extra = {
    id: 'invoice-code',
    label: 'Código interno',
    enabled: true,
    required: true,
    multiline: false,
    scope: 'pickup',
    inputType: 'numbersOnly',
  } as const;
  const fields = [
    extra,
    { ...extra },
    { ...extra, id: 'disabled', enabled: false },
    { ...extra, id: 'dni' },
    { ...extra, id: 'another', label: 'Teléfono' },
    {
      ...extra,
      id: 'text-note',
      label: 'Mensaje de regalo',
      multiline: true,
      scope: 'both',
      required: false,
      inputType: 'any',
    } as const,
  ];
  expect(activeFields(fields, 'pickup').map(({ id }) => id)).toEqual([
    'invoice-code',
    'text-note',
  ]);
  expect(activeFields(fields, 'shalom').map(({ id }) => id)).toEqual([
    'text-note',
  ]);
  const values = new FormData();
  values.set('note', '<script>');
  values.set('extra-invoice-code', 'AB');
  expect(
    readContacts(values, activeFields(fields, 'pickup'), 'pickup').errors,
  ).toEqual([
    'Escribe tu nombre.',
    'Escribe tus apellidos.',
    'Escribe tu número de teléfono.',
    'Escribe una nota válida, de hasta 500 caracteres.',
    'Código interno. Escribe solo números.',
  ]);
  values.set('name', 'Ana');
  values.set('surname', 'Muñoz');
  values.set('phone', '+51 987 654 321');
  values.set('note', 'Primera línea\nSegunda línea');
  values.set('extra-invoice-code', '123');
  expect(
    readContacts(values, activeFields(fields, 'shalom'), 'shalom').errors,
  ).toEqual(['Escribe tu DNI.']);
  values.set('dni', '12345678');
  expect(
    readContacts(values, activeFields(fields, 'shalom'), 'shalom'),
  ).toEqual({
    errors: [],
    contacts: {
      name: 'Ana',
      surname: 'Muñoz',
      phone: '987654321',
      dni: '12345678',
      customFields: {},
      note: 'Primera línea\nSegunda línea',
    },
  });
  expect(
    readContacts(values, activeFields(fields, 'pickup'), 'pickup').contacts
      .customFields,
  ).toEqual({ 'Código interno': '123' });
});

describe('revalidación coordinada en servidor', () => {
  const snapshot = { ...fixture.input, capacity };
  const products = parseStorefrontSnapshot(snapshot, {
    mediaOrigin: 'https://test.invalid',
  }).productsById;
  const lines = [{ productId: 'papel-qa', variantId: 'azul', quantity: 1 }];
  const signature = quoteSignature(
    resolveQuoteLines(
      lines.map((line) => ({ ...line, customization: '' })),
      products,
    ),
  );
  const body = { lines, signature };
  const source = vi.fn<typeof fetch>();
  const origin = 'https://stage.example.invalid';
  function send(value: unknown, headers: Record<string, string> = { origin }) {
    return onRequestPost({
      request: new Request(origin + '/api/coordination', {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(value),
      }),
      env: {
        CATALOG_SUPABASE_URL: 'http://localhost:54321',
        CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
      },
      waitUntil() {},
    });
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(clock);
    source.mockReset().mockImplementation(async () => Response.json(snapshot));
    vi.stubGlobal('fetch', source);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('verifica fechas publicadas para recojo y Shalom con una lectura vigente por comprobación', async () => {
    const initial = await send(body);
    expect(initial.status).toBe(200);
    expect(initial.headers.get('cache-control')).toBe('no-store');
    const options = (await initial.json()) as CoordinationOptions;
    expect(options.fields).toEqual(settings.checkoutFields);
    const pickup = options.dates.pickup[0]!;
    const choice: DeliverySelection = {
      version: options.version,
      method: 'pickup',
      date: pickup.date,
      slot: pickup.slots[0]!,
      agencyId: '',
    };
    expect(await (await send({ ...body, selection: choice })).json()).toEqual({
      validated: true,
    });
    expect(
      await (
        await send({
          ...body,
          selection: {
            ...choice,
            method: 'shalom',
            slot: '',
            agencyId: shalomAgencies[0]!.id,
          },
        })
      ).json(),
    ).toEqual({ validated: true });
    expect(
      (await send({ ...body, selection: { ...choice, slot: '99:00' } })).status,
    ).toBe(409);
    expect(
      (await send({ ...body, selection: { ...choice, date: '2027-01-03' } }))
        .status,
    ).toBe(409);
    expect(
      (
        await send({
          ...body,
          selection: {
            ...choice,
            agencyId: 'not-valid',
            slot: '',
            method: 'shalom',
          },
        })
      ).status,
    ).toBe(409);
    expect(source).toHaveBeenCalledTimes(6);
    source.mockResolvedValueOnce(
      Response.json({ ...snapshot, contentVersion: options.version + 1 }),
    );
    const changed = await send({ ...body, selection: choice });
    expect(changed.status).toBe(409);
    expect((await changed.json()).options.version).toBe(options.version + 1);
    source.mockResolvedValueOnce(
      Response.json({
        ...snapshot,
        capacity: {
          ...capacity,
          closedDates: [choice.date],
        },
      }),
    );
    expect((await send({ ...body, selection: choice })).status).toBe(409);
  });

  it('limita origen, tamaño, límites de carrito y campos aceptados antes de leer Supabase', async () => {
    expect(
      (await send(body, { origin: 'https://other.example.invalid' })).status,
    ).toBe(403);
    expect((await send({ ...body, customerName: 'Ana' })).status).toBe(400);
    expect(
      (await send({ ...body, signature: 'x'.repeat(48_100) })).status,
    ).toBe(400);
    expect(
      (await send({ ...body, lines: Array(41).fill(lines[0]) })).status,
    ).toBe(400);
    expect(
      (await send({ ...body, lines: [{ ...lines[0], quantity: 501 }] })).status,
    ).toBe(400);
    expect(source).not.toHaveBeenCalled();
  });

  it('bloquea cambio de precio, productos desconocidos, variantes omitidas y stock compartido insuficiente', async () => {
    expect((await send({ ...body, signature: 'stale' })).status).toBe(409);
    expect(
      (await send({ ...body, lines: [{ ...lines[0], productId: 'unknown' }] }))
        .status,
    ).toBe(409);
    const alternative = [
      { productId: 'papel-qa', variantId: null, quantity: 1 },
    ];
    const signs = (items: typeof alternative | typeof lines) =>
      quoteSignature(
        resolveQuoteLines(
          items.map((line) => ({ ...line, customization: '' })),
          products,
        ),
      );
    expect(
      (await send({ lines: alternative, signature: signs(alternative) }))
        .status,
    ).toBe(409);
    const repeated = [
      { ...lines[0]!, quantity: 500 },
      { ...lines[0]!, quantity: 500 },
    ];
    expect(
      (await send({ lines: repeated, signature: signs(repeated) })).status,
    ).toBe(409);
    source.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect((await send(body)).status).toBe(503);
  });
});

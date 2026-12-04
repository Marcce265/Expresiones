import { execFileSync } from 'node:child_process';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, expect, test, vi } from 'vitest';
import fixture from '../../../../docs/migracion/fixtures/fase-4/catalog.json';
import { onRequestPost } from '../../functions/api/quote-file';
import { agenciesById } from '../../src/lib/coordination/directory';
import { quoteSignature } from '../../src/lib/coordination/protocol';
import { parseStorefrontSnapshot } from '../../src/lib/domain/catalog';
import { resolveQuoteLines } from '../../src/lib/domain/pricing';
import { quoteId } from '../../src/lib/domain/quote';
import { quoteDetails, whatsappLinks } from '../../src/lib/review/details';

const now = new Date('2026-12-04T15:10:00Z');
const snapshot = {
  ...fixture.input,
  capacity: {
    horizonDays: 30,
    weeklyCapacityPoints: { 1: 90, 2: 90, 3: 90, 4: 90, 5: 90, 6: 90, 7: 0 },
  },
};
const products = parseStorefrontSnapshot(snapshot, {
  mediaOrigin: 'https://example.invalid',
}).productsById;
const line = { productId: 'papel-qa', variantId: 'azul', quantity: 1 };
const resolved = resolveQuoteLines([{ ...line, customization: '' }], products);
const address = [...agenciesById.values()].find(
  ({ latitude, longitude }) => latitude !== null && longitude !== null,
)!;
const selection = {
  version: snapshot.contentVersion,
  method: 'shalom' as const,
  date: '2026-12-12',
  slot: '',
  agencyId: address.id,
};
const contacts = {
  name: 'María',
  surname: 'Muñoz',
  phone: '900000000',
  dni: '01234567',
  note: 'Para una ocasión 🥳 y un corazón <',
  customFields: {
    'Código QA': '=1+2',
    'Fórmula alterada': '+123',
    Referencia: '-567',
    Instrucciones: '@SUM(A1)',
  },
};
const body = {
  signature: quoteSignature(resolved),
  lines: [line],
  selection,
  issuedAt: now.getTime(),
  customization: ['Detalle & cumpleaños'],
  contacts,
};

function send(
  format: string,
  payload = body,
  origin = 'https://preview.example.invalid',
) {
  const request = new Request(
    'https://preview.example.invalid/api/quote-file?format=' + format,
    {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  return onRequestPost({
    request,
    env: {
      CATALOG_SUPABASE_URL: 'http://127.0.0.1:54321',
      CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    },
    waitUntil() {},
  });
}
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const upstream = vi.fn(async () => Response.json(snapshot));
  vi.stubGlobal('fetch', upstream);
  return upstream;
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('el archivo PDF se puede abrir y conserva importes, acentos, datos y referencias', async () => {
  const source = setup();
  const file = await send('pdf');
  expect(file.status).toBe(200);
  expect(file.headers.get('Content-Disposition')).toBe(
    `attachment; filename="${quoteId(now)}.pdf"`,
  );
  expect(file.headers.get('Cache-Control')).toBe('no-store, private');
  const document = Buffer.from(await file.arrayBuffer());
  const pdfText = execFileSync('pdftotext', ['-layout', '-', '-'], {
    input: document,
    encoding: 'utf8',
  });
  for (const expected of [
    'Resumen de cotización',
    'María Muñoz',
    '01234567',
    'Detalle & cumpleaños',
    'Transporte y embalaje',
    'S/ 5.00',
    address.name,
    'ocasión 🥳',
  ]) {
    expect(pdfText).toContain(expected);
  }
  expect(source).toHaveBeenCalledOnce();
});

test('el XLSX contiene cantidades numéricas, Unicode, cargos una sola vez y ningún elemento fórmula', async () => {
  setup();
  const response = await send('xlsx');
  expect(response.status).toBe(200);
  const raw = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const sheet = strFromU8(raw['xl/worksheets/sheet1.xml']!);
  expect(strFromU8(raw['xl/workbook.xml']!)).toContain('name="Cotización"');
  expect(sheet).toMatch(/<c r="B5" s="0"><v>1<\/v><\/c>/u);
  expect(sheet.match(/Transporte y embalaje/gu)).toHaveLength(1);
  const total = (resolved[0]!.totalCents + 500) / 100;
  expect(sheet).toContain('<v>' + total + '</v>');
  expect(sheet).toContain('ocasión 🥳');
  expect(sheet).toContain('Detalle &amp; cumpleaños');
  expect(sheet).not.toMatch(/<f(?:\s|>)/u);
  for (const quoted of ["'=1+2", "'+123", "'-567", "'@SUM(A1)", '01234567'])
    expect(sheet).toContain(quoted);
});

test('rechaza formato, orígenes, entradas y logística inválidos sin exportar archivos', async () => {
  const source = setup();
  expect((await send('pdf', body, 'https://other.invalid')).status).toBe(403);
  expect((await send('csv')).status).toBe(400);
  expect(
    (await send('pdf', { ...body, issuedAt: now.getTime() - 900_001 })).status,
  ).toBe(400);
  expect((await send('pdf', { ...body, customization: [] })).status).toBe(400);
  expect(
    (await send('pdf', { ...body, contacts: { ...contacts, dni: '' } })).status,
  ).toBe(400);
  expect((await send('pdf', { ...body, signature: 'alterada' })).status).toBe(
    409,
  );
  expect(
    (
      await send('pdf', {
        ...body,
        selection: { ...selection, agencyId: 'eliminada' },
      })
    ).status,
  ).toBe(409);
  expect(source).toHaveBeenCalledTimes(2);
});

test('prepara detalles de entrega y usa una introducción cuando la URL excede 1800 caracteres', () => {
  const input = {
    cart: 'cart',
    selection,
    contacts,
    destination: address.name,
    agency: address,
    validatedAt: now.getTime(),
  };
  expect(quoteDetails(input)).toMatchObject({
    name: 'María Muñoz',
    dni: '01234567',
    agency: {
      id: address.id,
      coordinates: [address.latitude, address.longitude],
    },
  });
  expect(
    quoteDetails({ ...input, agency: { ...address, longitude: null } }).agency,
  ).not.toHaveProperty('coordinates');
  expect(
    quoteDetails({
      cart: '',
      selection: {
        ...selection,
        method: 'pickup',
        agencyId: '',
        slot: '10:00 - 11:00',
      },
      contacts: { ...contacts, dni: '' },
      destination: 'Huancayo',
      validatedAt: now.getTime(),
    }),
  ).toMatchObject({ pickupSlot: '10:00 - 11:00' });
  expect(whatsappLinks('a'.repeat(1800), 'breve').href).toHaveLength(1800);
  expect(whatsappLinks('a'.repeat(1801), 'breve')).toEqual({
    href: 'breve',
    useIntro: true,
  });
});

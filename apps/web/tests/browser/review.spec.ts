import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { CatalogDocument } from '../../src/lib/catalog/document';
import { expect, test } from './fixture';

const catalog = {
  ...(JSON.parse(
    readFileSync(
      new URL('../../dist/catalog-fallback.json', import.meta.url),
      'utf8',
    ),
  ) as CatalogDocument),
  version: 55,
};
const captchaUrl =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const availability = {
  version: 55,
  pickupLocation: { name: 'Expresiones', address: 'Huancayo' },
  fields: [],
  dates: {
    pickup: [{ date: '2026-01-16', slots: ['09:00 - 10:00'] }],
    shalom: [{ date: '2026-01-17', slots: [] }],
  },
};
async function openReview(page: Page, method: 'pickup' | 'shalom') {
  await page.route('**/api/catalog', (route) =>
    route.fulfill({ json: catalog }),
  );
  await page.route('**/api/coordination', (route) =>
    route.fulfill({
      json: route.request().postDataJSON().selection
        ? { validated: true }
        : availability,
    }),
  );
  await page.goto('/producto/cinta-satinada-100m/?opcion=satin-01');
  await page.getByRole('button', { name: 'Añadir al carrito' }).click();
  await page.getByText('Añadido al carrito.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Ir al carrito' }).click();
  await page.getByRole('link', { name: 'Ver cotización' }).click();
  await page.getByRole('link', { name: 'Coordinar entrega' }).click();
  await page
    .getByRole('radio', {
      name: method === 'pickup' ? 'Recojo en Huancayo' : 'Envío por Shalom',
    })
    .check();
  await page.getByLabel('Nombre', { exact: true }).fill('María');
  await page.getByLabel('Apellidos').fill('Muñoz');
  await page.getByLabel('Teléfono').fill('900000000');
  await page.getByLabel('Notas (opcional)').fill('Para mi cumpleaños 🎉');
  if (method === 'shalom') {
    await page.getByLabel('DNI').fill('01234567');
    for (const name of [
      'Departamento',
      'Provincia',
      'Distrito',
      'Agencia Shalom',
    ])
      await page.getByRole('combobox', { name }).selectOption({ index: 1 });
  }
  await page
    .getByRole('combobox', { name: 'Fecha', exact: true })
    .selectOption({ index: 1 });
  if (method === 'pickup')
    await page
      .getByRole('combobox', { name: 'Horario de recojo' })
      .selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Continuar a revisión' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Revisar cotización',
  );
}

test('valida aceptación y guarda una cotización de recojo con salidas para WhatsApp y Share @e2e @a11y', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        throw new DOMException('Cancelado', 'AbortError');
      },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
  });
  const receipts: string[] = [];
  await page.route('**/api/consent', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { sitekey: '0xSynthetic' } });
    const input = route.request().postDataJSON();
    receipts.push(input.id);
    expect(input).toEqual({
      id: expect.any(String),
      context: 'checkout_coordination',
      token: 'qa',
      termsAccepted: true,
      privacyAccepted: true,
    });
    return route.fulfill({
      status: receipts.length === 1 ? 429 : 204,
      body: '',
    });
  });
  let widgets = 0;
  await page.route(captchaUrl, (route) => {
    widgets++;
    return route.fulfill({
      contentType: 'application/javascript',
      body: 'window.turnstile={render:(element,options)=>{options.callback("qa");return "qa"},remove:()=>{}};',
    });
  });
  await openReview(page, 'pickup');
  const save = page.getByRole('button', { name: 'Guardar cotización' });
  await expect(page.locator('#review-total')).toHaveText('S/ 29.00');
  await expect(page.getByText('Recojo gratis', { exact: true })).toBeVisible();
  await save.click();
  await expect(
    page.getByRole('checkbox', { name: /términos/iu }),
  ).toBeFocused();
  expect(widgets).toBe(0);
  const violations = (await new AxeBuilder({ page }).analyze()).violations;
  expect(
    violations.filter(
      ({ impact }) => impact === 'critical' || impact === 'serious',
    ),
  ).toEqual([]);
  await page.getByRole('checkbox', { name: /términos/iu }).check();
  await page.getByRole('checkbox', { name: /privacidad/iu }).check();
  await save.click();
  await expect(page.getByText(/límite de intentos/u)).toBeFocused();
  await save.click();
  await expect(
    page.getByRole('heading', { name: 'Cotización preparada' }),
  ).toBeVisible();
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toBe(receipts[1]);
  expect(widgets).toBe(1);
  const wa = new URL(
    (await page
      .getByRole('link', { name: 'Abrir WhatsApp' })
      .getAttribute('href'))!,
  );
  expect(wa.hostname).toBe('wa.me');
  await page.getByText('Ver y copiar mensaje', { exact: true }).click();
  const summary = page.getByLabel('Mensaje de cotización');
  expect(wa.searchParams.get('text')).toBe(await summary.inputValue());
  expect(await summary.inputValue()).toContain('María Muñoz');
  expect(await summary.inputValue()).toContain('cumpleaños 🎉');
  await page.getByRole('button', { name: 'Compartir mensaje' }).click();
  await expect(page.getByText(/El mensaje está seleccionado/u)).toHaveCount(0);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'share', {
      value: async (shared: ShareData) => {
        document.body.dataset['sharedQuote'] = shared.text;
      },
    }),
  );
  await page.getByRole('button', { name: 'Compartir mensaje' }).click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-shared-quote',
    await summary.inputValue(),
  );
  await expect(
    page.getByRole('link', { name: 'Abrir WhatsApp' }),
  ).not.toHaveAttribute('target', '_blank');

  await page.evaluate(() =>
    Object.defineProperty(navigator, 'share', { value: undefined }),
  );
  await page.getByRole('button', { name: 'Compartir mensaje' }).click();
  await expect(summary).toBeFocused();
  await expect(page.getByText(/El mensaje está seleccionado/u)).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Cotización preparada' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Abrir WhatsApp' }),
  ).toBeVisible();
});

test('Shalom suma el embalaje una vez y descarga ambos formatos solo al solicitarlos @e2e @visual', async ({
  page,
}, info) => {
  await page.route('**/api/consent', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { sitekey: '0xSynthetic' } })
      : route.fulfill({ status: 204 }),
  );
  await page.route(captchaUrl, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.turnstile={render:(element,options)=>{options.callback("qa");return "qa"},remove:()=>{}};',
    }),
  );
  const requested: string[] = [];
  await page.route('**/api/quote-file?**', (route) => {
    const format = new URL(route.request().url()).searchParams.get('format')!;
    const payload = route.request().postDataJSON();
    expect(payload.selection.method).toBe('shalom');
    expect(payload.contacts.dni).toBe('01234567');
    requested.push(format);
    return route.fulfill({
      body: Buffer.from('fixture'),
      contentType: 'application/octet-stream',
    });
  });
  await openReview(page, 'shalom');
  await expect(page.locator('#review-total')).toHaveText('S/ 34.00');
  await expect(
    page.getByText('Transporte y embalaje', { exact: true }),
  ).toHaveCount(1);
  await expect(page.getByText('01234567', { exact: true })).toBeVisible();
  expect(requested).toEqual([]);
  await page.getByRole('checkbox', { name: /términos/iu }).check();
  await page.getByRole('checkbox', { name: /privacidad/iu }).check();
  await page.getByRole('button', { name: 'Guardar cotización' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cotización preparada' }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath('revision-shalom.png'),
    fullPage: true,
  });
  for (const [name, format] of [
    ['PDF', 'pdf'],
    ['Excel', 'xlsx'],
  ] as const) {
    const event = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar ' + name }).click();
    expect((await event).suggestedFilename()).toMatch(
      new RegExp('^COT-.*\\.' + format + '$', 'u'),
    );
  }
  expect(requested).toEqual(['pdf', 'xlsx']);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  expect(await page.locator('#review-reference').textContent()).toContain(
    'S/ 34.00',
  );
  expect(await page.locator('#review-reference').textContent()).not.toMatch(
    /María|01234567|900000000/u,
  );
  await page.getByRole('button', { name: 'Borrar último recibo' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cotización preparada' }),
  ).toHaveCount(0);
});

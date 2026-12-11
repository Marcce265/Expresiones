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
async function openReview(
  page: Page,
  method: 'pickup' | 'shalom',
  note = 'Para mi cumpleaños 🎉',
  multipleVariants = false,
) {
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
  if (multipleVariants) {
    await page
      .getByLabel('Variante', { exact: true })
      .selectOption({ index: 2 });
    await page.getByRole('button', { name: 'Añadir al carrito' }).click();
    await page.getByText('Añadido al carrito.', { exact: true }).waitFor();
  }
  await page.getByRole('link', { name: 'Ir al carrito' }).click();
  await page.getByRole('link', { name: 'Continuar con la cotización' }).click();
  await page
    .getByRole('radio', {
      name: method === 'pickup' ? 'Recojo en Huancayo' : 'Envío por Shalom',
    })
    .check();
  await page.getByLabel('Nombre', { exact: true }).fill('María');
  await page.getByLabel('Apellidos').fill('Muñoz');
  await page.getByLabel('Teléfono').fill('900000000');
  await page.getByLabel('Notas (opcional)').fill(note);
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
  await expect(
    page.getByRole('heading', { level: 1, name: 'Revisar cotización' }),
  ).toHaveText('Revisión');
}

test('valida aceptación y guarda una cotización de recojo solo por WhatsApp @e2e @a11y', async ({
  page,
}) => {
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
  await openReview(
    page,
    'pickup',
    'Para mi cumpleaños 🎉. ' + '🌸'.repeat(200),
  );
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
    page.getByRole('link', { name: 'Enviar mensaje por WhatsApp' }),
  ).toBeVisible();
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toBe(receipts[1]);
  expect(widgets).toBe(1);
  const wa = new URL(
    (await page
      .getByRole('link', { name: 'Enviar mensaje por WhatsApp' })
      .getAttribute('href'))!,
  );
  expect(wa.hostname).toBe('wa.me');
  expect(wa.href.length).toBeGreaterThan(1800);
  expect(wa.searchParams.get('text')).toContain('🌸'.repeat(200));
  const summary = page.getByRole('region', { name: 'Mensaje de cotización' });
  await expect(summary).toContainText('María Muñoz');
  await expect(summary).toContainText('cumpleaños 🎉');
  expect(wa.searchParams.get('text')).toContain(await summary.textContent());
  await expect(
    page.getByRole('button', {
      name: /PDF|Excel|Copiar mensaje|Compartir mensaje/u,
    }),
  ).toHaveCount(0);
  await expect(page.locator('#review-actions details')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Enviar mensaje por WhatsApp' }),
  ).not.toHaveAttribute('target', '_blank');

  await page.reload();
  await expect(
    page.getByRole('link', { name: 'Enviar mensaje por WhatsApp' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Enviar mensaje por WhatsApp' }),
  ).toBeVisible();
});

test('revisión agrupa variantes de una familia y conserva cantidades y total @e2e', async ({
  page,
}) => {
  await openReview(page, 'pickup', 'Dos colores de la misma familia', true);
  await expect(page.locator('.review-family-title')).toHaveCount(1);
  await expect(page.locator('.review-family-title')).toContainText(
    'CINTA SATINADA 100 M',
  );
  const rows = page.locator('#review-items > li:not(.review-family-title)');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Cantidad: 1');
  await expect(rows.last()).toContainText('Cantidad: 1');
  expect(await rows.first().locator('strong').textContent()).not.toEqual(
    await rows.last().locator('strong').textContent(),
  );
  await expect(page.locator('#review-total')).toHaveText('S/ 58.00');
});

test('Shalom conserva el embalaje y comparte el mensaje completo solo por WhatsApp @e2e @visual', async ({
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
  page.on('request', (request) => {
    if (request.url().includes('/api/quote-file'))
      requested.push(request.url());
  });
  await openReview(page, 'shalom');
  await expect(page.locator('#review-total')).toHaveText('S/ 34.00');
  await expect(
    page.getByText('Transporte y embalaje', { exact: true }),
  ).toHaveCount(1);
  expect(requested).toEqual([]);
  await page.getByRole('checkbox', { name: /términos/iu }).check();
  await page.getByRole('checkbox', { name: /privacidad/iu }).check();
  await page.getByRole('button', { name: 'Guardar cotización' }).click();
  await expect(
    page.getByRole('link', { name: 'Enviar mensaje por WhatsApp' }),
  ).toBeVisible();
  const overview = (await page.locator('.review-overview').boundingBox())!;
  const sending = (await page.locator('.review-send').boundingBox())!;
  const content = (await page.locator('#quote-review').boundingBox())!;
  if (content.width >= 980) {
    expect(overview.x + overview.width).toBeLessThan(sending.x);
    expect(Math.abs(overview.y - sending.y)).toBeLessThanOrEqual(1);
  } else {
    expect(sending.y).toBeGreaterThanOrEqual(overview.y + overview.height);
  }
  await page.screenshot({
    path: info.outputPath('revision-shalom.png'),
    fullPage: true,
  });
  const whatsapp = new URL(
    (await page
      .getByRole('link', { name: 'Enviar mensaje por WhatsApp' })
      .getAttribute('href'))!,
  );
  expect(whatsapp.searchParams.get('text')).toContain('01234567');
  expect(whatsapp.searchParams.get('text')).toContain('S/ 34.00');
  await expect(
    page.getByRole('button', {
      name: /PDF|Excel|Copiar mensaje|Compartir mensaje/u,
    }),
  ).toHaveCount(0);
  expect(requested).toEqual([]);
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

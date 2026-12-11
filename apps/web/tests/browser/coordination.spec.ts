import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { CatalogDocument } from '../../src/lib/catalog/document';
import type { CoordinationOptions } from '../../src/lib/coordination/protocol';
import { expect, test } from './fixture';

const catalog = {
  ...(JSON.parse(
    readFileSync(
      new URL('../../dist/catalog-fallback.json', import.meta.url),
      'utf8',
    ),
  ) as CatalogDocument),
  version: 22,
};
const available: CoordinationOptions = {
  version: 22,
  pickupLocation: {
    name: 'Expresiones',
    address: 'Huancayo',
    latitude: -12.07,
    longitude: -75.21,
  },
  fields: [
    {
      id: 'code',
      label: 'Código de recojo',
      hint: 'Solo números',
      enabled: true,
      required: true,
      scope: 'pickup',
      multiline: false,
      inputType: 'numbersOnly',
    },
    {
      id: 'delivery-note',
      label: 'Referencia de envío',
      enabled: true,
      required: false,
      scope: 'shalom',
      multiline: true,
      inputType: 'any',
    },
  ],
  dates: {
    pickup: [{ date: '2026-01-16', slots: ['09:00 - 10:00'] }],
    shalom: [{ date: '2026-01-17', slots: [] }],
  },
};

async function open(page: Page) {
  await page.route('**/api/catalog', (route) =>
    route.fulfill({ json: catalog }),
  );
  await page.goto('/producto/cinta-satinada-100m/?opcion=satin-01');
  await page.getByRole('button', { name: 'Añadir al carrito' }).click();
  await expect(
    page.getByText('Añadido al carrito.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ir al carrito' }).click();
  await page.getByRole('link', { name: 'Continuar con la cotización' }).click();
}
async function contacts(page: Page) {
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  await page.getByLabel('Apellidos').fill('Muñoz');
  await page.getByLabel('Teléfono').fill('987654321');
}

test('recojo protege los datos, maneja teclado y errores y comprueba disponibilidad antes de revisar @e2e @a11y', async ({
  page,
}) => {
  const network: {
    selection?: { date: string; method: string; slot: string };
  }[] = [];
  const lazy: string[] = [];
  page.on('request', (request) => {
    if (
      /shalom\.json|\/map\.[\w-]+\.js|openstreetmap\.org/u.test(request.url())
    )
      lazy.push(request.url());
  });
  await page.route(
    'https://www.openstreetmap.org/export/embed.html?**',
    (route) =>
      route.fulfill({
        body: '<h1>Mapa de prueba</h1>',
        contentType: 'text/html',
      }),
  );
  let retries = 0;
  await page.route('**/api/coordination', (route) => {
    const payload = route.request().postDataJSON();
    expect(JSON.stringify(payload)).not.toMatch(
      /Ana|Muñoz|987654321|Código de recojo/u,
    );
    network.push(payload);
    if (!payload.selection) return route.fulfill({ json: available });
    if (retries++ === 0) return route.abort('internetdisconnected');
    if (retries === 2)
      return route.fulfill({
        status: 409,
        json: {
          message: 'El horario cambió. Elige otro.',
          options: {
            ...available,
            dates: {
              ...available.dates,
              pickup: [{ date: '2026-01-16', slots: ['10:00 - 11:00'] }],
            },
          },
        },
      });
    return route.fulfill({ json: { validated: true } });
  });
  await open(page);
  const button = page.getByRole('button', { name: 'Continuar a revisión' });
  await expect(button).toBeEnabled();
  const map = page.frameLocator('iframe[title="Mapa del lugar de entrega"]');
  await expect(map.getByRole('heading')).toHaveText('Mapa de prueba');
  expect(lazy.some((url) => /\/map\.[\w-]+\.js/u.test(url))).toBe(true);
  expect(lazy.some((url) => url.includes('shalom.json'))).toBe(false);
  await button.press('Enter');
  const alert = page.getByRole('alert');
  await expect(alert).toBeFocused();
  await expect(alert).toContainText('Elige una fecha disponible.');
  await expect(alert).toContainText('Código de recojo');
  expect(network).toHaveLength(1);

  await contacts(page);
  await page.getByLabel('Código de recojo').fill('123');
  const date = page.getByRole('combobox', { name: 'Fecha', exact: true });
  await date.press('ArrowDown');
  await expect(date).toHaveValue('2026-01-16');
  await expect(date.locator('option:checked')).toHaveText(
    /viernes.*16.*enero.*2026/iu,
  );
  await page.getByLabel('Horario de recojo').selectOption('09:00 - 10:00');
  await page.getByRole('button', { name: 'Ocultar mapa' }).click();
  await expect(
    page.locator('iframe[title="Mapa del lugar de entrega"]'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver mapa' }).click();
  await expect(map.getByRole('heading')).toHaveText('Mapa de prueba');
  await page.getByRole('button', { name: 'Ocultar mapa' }).click();

  await button.click();
  await expect(alert).toContainText('Comprueba tu conexión');
  await button.click();
  await expect(alert).toBeFocused();
  await expect(alert).toContainText('El horario cambió');
  await expect(page.getByLabel('Código de recojo')).toHaveValue('123');
  await expect(page).toHaveURL(/\/coordinar\//u);
  await page.getByLabel('Horario de recojo').selectOption('10:00 - 11:00');
  await button.click();
  await expect(page).toHaveURL(/\/revisar\//u);
  await expect(
    page.getByRole('region', { name: 'Entrega coordinada' }),
  ).toContainText('10:00 - 11:00');
  expect(network.at(-1)?.selection).toMatchObject({
    date: '2026-01-16',
    method: 'pickup',
    slot: '10:00 - 11:00',
  });
  await page.getByRole('link', { name: 'Editar coordinación' }).click();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Ana');
});

test('el formulario de recojo con campos adicionales pasa axe @a11y', async ({
  page,
}) => {
  await page.route('**/api/coordination', (route) =>
    route.fulfill({ json: available }),
  );
  await open(page);
  await expect(page.locator('#coordination form')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter(
      ({ impact }) => impact === 'critical' || impact === 'serious',
    ),
  ).toEqual([]);
});

test.describe('dispositivo en otra zona horaria', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('Shalom manual funciona con geolocalización denegada, directorio temporalmente caído y DNI @e2e', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          getCurrentPosition: (_onSuccess: unknown, onError: () => void) =>
            onError(),
        },
      });
    });
    let reads = 0;
    await page.route('**/data/shalom.json', (route) =>
      ++reads === 1 ? route.fulfill({ status: 503 }) : route.fallback(),
    );
    await page.route('**/api/coordination', (route) => {
      const payload = route.request().postDataJSON();
      if (!payload.selection) return route.fulfill({ json: available });
      expect(payload.selection).toMatchObject({
        method: 'shalom',
        date: '2026-01-17',
        slot: '',
      });
      expect(payload.selection.agencyId).toMatch(/^\d+$/u);
      expect(payload).not.toHaveProperty('dni');
      return route.fulfill({ json: { validated: true } });
    });
    await open(page);
    expect(reads).toBe(0);
    await page.getByRole('radio', { name: 'Envío por Shalom' }).check();
    await expect(page.getByLabel('Código de recojo')).toHaveCount(0);
    await expect(
      page.getByLabel('Referencia de envío (opcional)'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Reintentar agencias' }).click();
    const button = page.getByRole('button', { name: 'Usar mi ubicación' });
    await button.click();
    await expect(page.getByText(/Elige la agencia manualmente/u)).toBeVisible();
    for (const name of [
      'Departamento',
      'Provincia',
      'Distrito',
      'Agencia Shalom',
    ]) {
      await page
        .getByRole('combobox', { name, exact: true })
        .selectOption({ index: 1 });
    }
    const date = page.getByRole('combobox', { name: 'Fecha', exact: true });
    await date.selectOption('2026-01-17');
    await expect(date.locator('option:checked')).toHaveText(
      /sábado.*17.*enero.*2026/iu,
    );
    await contacts(page);
    const submit = page.getByRole('button', { name: 'Continuar a revisión' });
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('Escribe tu DNI.');
    await page.getByLabel('DNI').fill('12345678');
    await submit.click();
    await expect(page).toHaveURL(/\/revisar\//u);
    await expect(
      page.getByRole('region', { name: 'Entrega coordinada' }),
    ).toContainText('Envío por Shalom');
    expect(reads).toBe(2);
  });
});

test('la ubicación solo se consulta al pedirla y propone una agencia @e2e', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -12.07, longitude: -75.21 });
  await page.route('**/api/coordination', (route) =>
    route.fulfill({ json: available }),
  );
  await open(page);
  await page.getByRole('radio', { name: 'Envío por Shalom' }).check();
  await expect(page.getByLabel('Agencia Shalom')).toHaveValue('');
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(
    page.getByText('Agencia cercana sugerida. Puedes elegir otra.'),
  ).toBeVisible();
  await expect(page.getByLabel('Agencia Shalom')).not.toHaveValue('');
});

test('la revisión directa requiere coordinación y Shalom funciona sin API de ubicación @e2e', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: undefined });
  });
  await page.route('**/api/coordination', (route) =>
    route.fulfill({ json: available }),
  );
  await page.goto('/revisar/');
  await expect(
    page.getByRole('link', { name: 'Coordinar entrega' }),
  ).toBeVisible();
  await open(page);
  await page.getByRole('radio', { name: 'Envío por Shalom' }).check();
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(page.getByText(/ubicación no está disponible/u)).toBeVisible();
  await expect(page.getByLabel('Departamento')).toBeEnabled();
});

test('el formulario completo conserva orden y ancho en los cuatro tamaños @visual', async ({
  page,
}, testInfo) => {
  await page.route('**/api/coordination', (route) =>
    route.fulfill({ json: available }),
  );
  await open(page);
  await page.getByRole('radio', { name: 'Envío por Shalom' }).check();
  await expect(page.getByLabel('Departamento')).toBeEnabled();
  const sections = page.locator('form fieldset');
  const headings = [
    'Forma de entrega',
    'Tus datos de contacto',
    'Fecha de envío',
    'Detalles finales',
  ];
  await expect(sections).toHaveCount(headings.length);
  for (const [index, heading] of headings.entries()) {
    await expect(sections.nth(index)).toHaveAccessibleName(heading);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await page.screenshot({
    path: testInfo.outputPath('coordinacion-shalom.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

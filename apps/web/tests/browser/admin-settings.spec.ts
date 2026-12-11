import { serveAdminAssets } from './admin-assets';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import {
  onRequestGet,
  onRequestPost,
} from '../../functions/api/admin/settings';

const path = '/api/admin/settings';
const upstream = 'https://clvxfpvkufuixfraqwil.supabase.co';

async function panel(withMap = false) {
  const realFetch = globalThis.fetch;
  let version = 10;
  let failNext = false;
  let data: Record<string, unknown> = {
    whatsappNumber: '00000000000',
    texts: { 'home.title': 'Portada inicial' },
    pickupLocation: withMap
      ? {
          name: 'Expresiones QA',
          address: 'Dirección de prueba',
          latitude: -12.0729918,
          longitude: -75.2000781,
        }
      : {},
    checkoutFields: [],
  };
  let schedule: Record<string, unknown> = {
    deliveryWeekdays: { pickup: [3, 7], shalom: [1, 6] },
    pickupTimeSlots: ['12:00 - 13:00', '13:00 - 14:00'],
  };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== upstream) return realFetch(input, init);
    if (url.pathname === '/auth/v1/user')
      return Response.json({
        email: 'admin@example.invalid',
        factors: [
          {
            id: '123e4567-e89b-42d3-a456-426614174000',
            factor_type: 'totp',
            status: 'verified',
          },
        ],
      });
    if (url.pathname.endsWith('/can_admin_write')) return Response.json(true);
    if (url.pathname.endsWith('/admin_get_storefront_document_v1'))
      return Response.json({
        version,
        data:
          JSON.parse(String(init?.body)).target === 'capacity'
            ? schedule
            : data,
        images: [],
      });
    if (url.pathname.endsWith('/admin_list_audit_v1'))
      return Response.json([
        {
          id: 1,
          action: 'update',
          resource_type: 'site_settings',
          resource_label: 'Contenido y formulario de la tienda',
          actor_email: 'admin@example.invalid',
          changed_sections: ['configuración de la tienda'],
          created_at: '2026-12-05T17:00:00Z',
        },
      ]);
    if (url.pathname.endsWith('/admin_save_delivery_v1')) {
      const body = JSON.parse(String(init?.body));
      if (body.expected_version !== version)
        return Response.json({ code: '40001' }, { status: 409 });
      data = { ...data, ...body.settings_payload };
      schedule = { ...schedule, ...body.schedule_payload };
      return Response.json(++version);
    }
    if (!url.pathname.endsWith('/admin_save_storefront_document_v1'))
      throw new Error('RPC inesperada.');
    if (failNext) {
      failNext = false;
      throw new Error('Desconexión de prueba.');
    }
    const { payload, expected_version, target } = JSON.parse(
      String(init?.body),
    );
    if (version !== expected_version)
      return Response.json({ code: '40001' }, { status: 409 });
    const fields = payload.checkoutFields ?? [];
    if (
      new Set(fields.map(({ id }: { id: string }) => id.toLowerCase())).size !==
      fields.length
    )
      return Response.json(
        { code: '22023', message: 'Revisa los campos del formulario.' },
        { status: 400 },
      );
    if (
      target === 'capacity' &&
      payload.pickupTimeSlots.includes('23:00 - 01:00')
    )
      return Response.json(
        { code: '22023', message: 'Documento de horarios inválido.' },
        { status: 400 },
      );
    if (target === 'capacity') schedule = payload;
    else data = payload;
    return Response.json(++version);
  };
  const jwt =
    'fixture.' +
    Buffer.from(
      JSON.stringify({
        aal: 'aal2',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url') +
    '.fixture';
  const server = createServer(async (incoming, outgoing) => {
    const url = new URL(incoming.url!, 'http://' + incoming.headers.host);
    if (await serveAdminAssets(url.pathname, outgoing)) return;
    if (url.pathname !== path) {
      outgoing.writeHead(404).end();
      return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers))
      if (typeof value === 'string') headers.set(name, value);
    headers.set('cookie', 'exp-admin=' + jwt);
    const method = incoming.method ?? 'GET';
    try {
      const result = await (method === 'GET' ? onRequestGet : onRequestPost)({
        request: new Request(url, {
          headers,
          method,
          ...(method === 'POST'
            ? {
                body: Readable.toWeb(incoming) as ReadableStream<Uint8Array>,
                duplex: 'half',
              }
            : {}),
        }),
        env: {
          CATALOG_SUPABASE_URL: upstream,
          CATALOG_PUBLISHABLE_KEY: 'sb_publishable_fixture',
          CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
        },
        waitUntil() {},
      });
      outgoing
        .writeHead(result.status, Object.fromEntries(result.headers))
        .end(await result.text());
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (typeof address !== 'object' || address === null)
    throw new Error('El panel de prueba no arrancó.');
  return {
    base: `http://127.0.0.1:${address.port}${path}`,
    state: () => ({ data, schedule }),
    fail() {
      failNext = true;
    },
    async close() {
      globalThis.fetch = realFetch;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('publica ajustes y conserva un borrador si falla la red o cambia la revisión @e2e', async ({
  page,
  context,
}) => {
  const fixture = await panel();
  try {
    const other = await context.newPage();
    for (const tab of [page, other]) {
      await tab.goto(fixture.base);
      await tab.getByText('Editar textos', { exact: true }).first().click();
    }
    await page.getByLabel('Título de portada').fill('Flores frescas QA');
    await other.getByLabel('Título de portada').fill('Borrador alternativo');
    fixture.fail();
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('alert')).toContainText('reintentar');
    await page.getByText('Editar textos', { exact: true }).first().click();
    await expect(page.getByLabel('Título de portada')).toHaveValue(
      'Flores frescas QA',
    );
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('status')).toHaveText('Cambios publicados.');
    await other.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(other.getByRole('alert')).toContainText('otra sesión');
    await other.getByText('Editar textos', { exact: true }).first().click();
    await expect(other.getByLabel('Título de portada')).toHaveValue(
      'Borrador alternativo',
    );
  } finally {
    await fixture.close();
  }
});

test('rechaza duplicados en el formulario y horarios que cruzan medianoche @e2e', async ({
  page,
}) => {
  const fixture = await panel();
  try {
    await page.goto(fixture.base + '?section=checkout');
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Añadir campo' }).click();
      await page
        .getByLabel('Identificador')
        .nth(i)
        .fill(i ? 'OCASION' : 'ocasion');
      await page
        .getByLabel('Etiqueta')
        .nth(i)
        .fill('Ocasión ' + i);
    }
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('alert')).toContainText('Revisa los campos');
    await page.getByRole('button', { name: 'Quitar campo 2' }).click();
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('status')).toHaveText('Cambios publicados.');
    await page.getByRole('link', { name: 'Calendario y capacidad' }).click();
    await page.getByLabel('Tramos de recojo').fill('23:00 - 01:00');
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('alert')).toContainText('horarios inválido');
  } finally {
    await fixture.close();
  }
});

test('ajustes, calendario y auditoría pasan axe y caben en la pantalla @a11y', async ({
  page,
}, testInfo) => {
  const fixture = await panel();
  try {
    for (const section of [
      'settings',
      'checkout',
      'delivery',
      'capacity',
      'audit',
    ]) {
      await page.goto(fixture.base + '?section=' + section);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.filter(
          ({ impact }) => impact === 'serious' || impact === 'critical',
        ),
      ).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await page.screenshot({
      path: testInfo.outputPath('auditoria.png'),
      fullPage: true,
    });
  } finally {
    await fixture.close();
  }
});

test('el escaparate no solicita analítica, popularidad ni Realtime @e2e', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = [];
  page.on('websocket', (socket) => requests.push(socket.url()));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin !== new URL(baseURL!).origin ||
      /analytics|beacon|popularity|metrics|tracking/u.test(url.pathname)
    )
      requests.push(url.origin + url.pathname);
    if (url.origin === new URL(baseURL!).origin) await route.continue();
    else await route.abort();
  });
  await page.goto('/');
  const greeting = page.getByRole('dialog', { name: '¡Hola! Soy Jashy' });
  await greeting.getByRole('button', { name: 'Cerrar guía de Jashy' }).click();
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: /Más consultados/u }),
  ).toBeVisible();
  await page.goto('/ayuda/');
  await expect(
    page.getByRole('link', { name: 'Repetir guía de Jashy' }),
  ).toBeVisible();
  expect(requests).toEqual([]);
});

test('entrega reúne mapa, días, horarios y campos en una sola publicación @e2e', async ({
  page,
}, info) => {
  const fixture = await panel(true);
  try {
    await page.route(
      'https://www.openstreetmap.org/export/embed.html?*',
      (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html lang="es"><title>Mapa de prueba</title><body><p>Mapa simulado · sin red externa</p></body></html>',
        }),
    );
    const response = await page.goto(fixture.base + '?section=delivery');
    expect(response?.headers()['content-security-policy']).toContain(
      'frame-src https://www.openstreetmap.org',
    );
    await expect(
      page.getByRole('heading', { name: 'Entrega y formulario' }),
    ).toBeVisible();
    await expect(
      page.locator('iframe[title="Mapa del punto de recojo"]'),
    ).toHaveAttribute('src', /marker=-12\.0729918%2C-75\.2000781/u);
    await expect(
      page.getByRole('link', { name: 'Abrir mapa en OpenStreetMap' }),
    ).toBeVisible();
    await expect(page.getByLabel('Inicio de recojo el Lunes')).toBeHidden();
    await page
      .getByLabel('Dirección del local')
      .fill('Dirección de prueba editada');
    await expect(page.locator('[data-map-address]')).toHaveText(
      'Dirección de prueba editada',
    );
    const pickup = page
      .getByRole('region', { name: 'Días de entrega' })
      .locator('label')
      .filter({ has: page.locator('input[name=pickup][value="3"]') });
    await expect(pickup.locator('input')).toBeChecked();
    const wednesday = page.locator('[data-pickup-day="3"] summary');
    await expect(wednesday).toContainText('12:00 – 14:00');
    await expect(page.getByLabel('Inicio de recojo el Miércoles')).toBeHidden();
    await wednesday.press('Enter');
    await page.getByLabel('Inicio de recojo el Miércoles').fill('15:30');
    await page.getByLabel('Fin de recojo el Miércoles').fill('14:00');
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('alert')).toContainText('inicio y fin válido');
    await expect(page.getByLabel('Dirección del local')).toHaveValue(
      'Dirección de prueba editada',
    );
    await expect(page.getByLabel('Inicio de recojo el Miércoles')).toHaveValue(
      '15:30',
    );
    await page.getByLabel('Fin de recojo el Miércoles').fill('17:00');
    await page.getByRole('button', { name: 'Agregar campo' }).click();
    await page.getByLabel('Identificador').fill('referencia');
    await page.getByLabel('Etiqueta').fill('Referencia');
    await page.getByRole('button', { name: 'Publicar cambios' }).click();
    await expect(page.getByRole('status')).toHaveText('Cambios publicados.');
    expect(fixture.state()).toMatchObject({
      data: {
        pickupLocation: { address: 'Dirección de prueba editada' },
        checkoutFields: [{ id: 'referencia' }],
      },
      schedule: {
        deliveryWeekdays: { pickup: [3, 7], shalom: [1, 6] },
        pickupTimeSlotsByWeekday: { '3': ['15:30 - 16:30', '16:30 - 17:00'] },
      },
    });
    await expect(wednesday).toContainText('15:30 – 17:00');
    await wednesday.press('Enter');
    await expect(page.getByLabel('Fin de recojo el Miércoles')).toHaveValue(
      '17:00',
    );
    await wednesday.press('Enter');
    await page.screenshot({
      path: info.outputPath('entrega.png'),
      fullPage: true,
    });
  } finally {
    await fixture.close();
  }
});

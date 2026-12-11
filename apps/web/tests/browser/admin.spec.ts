import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixture';
import { dashboardPage } from '../../functions/admin/dashboard-view';

const path = '/api/admin/session';
const heading = 'Modo administrador';
const factor = '22fd9a4b-d367-47ad-9f2f-fa77b21da707';

async function simulated(context: BrowserContext, initial = 'login') {
  let step = initial;
  let rejectNextCover = false;
  let coverWrite = Buffer.alloc(0);
  let dashboard = {
    version: 12,
    productCount: 49,
    email: 'admin@example.invalid',
    cover: {
      description:
        'Administra el catálogo, el carrito, las entregas y el contenido de la tienda desde un solo lugar.',
      eyebrow: 'Portada pública',
      title: 'Encuentra lo que necesitas',
      subtitle:
        'Materiales, colores y acabados para crear detalles que expresan más.',
      image: null as string | null,
    },
  };
  await context.route(/\/api\/admin\/dashboard(?:\?|$)/u, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (step !== 'ready')
      return route.fulfill({ status: 303, headers: { location: '/admin/' } });
    if (route.request().method() === 'POST') {
      coverWrite = Buffer.from(
        route.request().postDataBuffer() ?? Buffer.alloc(0),
      );
      if (rejectNextCover) {
        rejectNextCover = false;
        return route.fulfill({
          status: 409,
          json: { message: 'Otra sesión cambió el escaparate.' },
        });
      }
      dashboard = {
        ...dashboard,
        version: dashboard.version + 1,
        cover: { ...dashboard.cover, title: 'Portada sintética editada' },
      };
    }
    if (query.get('view') === 'panel') {
      const html = dashboardPage(dashboard, [], {
        saved: query.get('saved') === '1',
      });
      return route.fulfill({
        status: html.status,
        headers: Object.fromEntries(html.headers),
        body: await html.text(),
      });
    }
    return route.fulfill({ json: dashboard });
  });
  await context.route('**' + path, async (route) => {
    const { action, password, code, current } =
      route.request().postDataJSON() ?? {};
    let message;
    if (action === 'logout') step = 'login';
    if (action === 'login') {
      if (password === 'Incorrecta')
        message = 'No pudimos iniciar sesión con esos datos.';
      else step = 'enroll';
    }
    if (action === 'enroll') {
      step = 'verify';
      await route.fulfill({
        json: {
          step,
          factor,
          secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          image: 'data:image/svg+xml;base64,PHN2Zy8+',
        },
      });
      return;
    }
    if (action === 'verify') {
      if (code === '123456') step = 'ready';
      else message = 'El código venció, ya se usó o es incorrecto.';
    }
    if (action === 'password') {
      if (!current) message = 'La contraseña actual es incorrecta.';
      else if (password === 'sololetrasinsuficiente')
        message = 'Usa una contraseña nueva de 14 caracteres o más.';
      else {
        step = 'login';
        message = 'Contraseña actualizada. Ingresa con la nueva.';
      }
    }
    await route.fulfill({
      json: { step, ...(step === 'verify' ? { factor } : {}), message },
    });
  });
  return {
    conflict: () => {
      rejectNextCover = true;
    },
    upload: () => coverWrite,
    expire: () => {
      step = 'login';
    },
  };
}

async function identify(page: Page, password: string) {
  await page.getByLabel('Correo administrativo').fill('admin@example.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

test('admin inicia sesión, inscribe TOTP, reanuda el reto y sale en dos pestañas @e2e', async ({
  context,
  page,
}) => {
  await simulated(context);
  await page.goto('/admin/?redirect=https://externo.invalid');
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0);
  await identify(page, 'Incorrecta');
  await expect(page.getByRole('status')).toContainText(
    'No pudimos iniciar sesión',
  );
  await identify(page, 'Sintetica!');
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0);
  await page.getByRole('button', { name: 'Generar código QR' }).click();
  await expect(
    page.getByRole('heading', { name: 'Verifica tu identidad' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(
    page.getByRole('img', {
      name: 'Código QR para vincular tu aplicación autenticadora',
    }),
  ).toBeVisible();
  expect(
    await page
      .locator('.admin-card')
      .evaluate((element) => element.scrollWidth),
  ).toBeLessThanOrEqual(272);
  await page.reload();
  const code = page.getByLabel('Código del autenticador');
  await code.fill('000000');
  await page.getByRole('button', { name: 'Verificar código' }).click();
  await expect(page.getByRole('status')).toContainText('El código venció');
  await code.fill('123456');
  await page.getByRole('button', { name: 'Verificar código' }).click();
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();

  const other = await context.newPage();
  await other.goto('/admin/');
  await expect(other.getByRole('heading', { name: heading })).toBeVisible();
  await other.getByLabel('Cuenta administrativa').click();
  await other.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(other.getByLabel('Correo administrativo')).toBeVisible();
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0);
});

test('admin recupera la vista de acceso al expirar durante un cambio de contraseña @e2e', async ({
  context,
  page,
}) => {
  const server = await simulated(context, 'ready');
  await page.goto('/admin/?view=cuenta');
  await page.getByText('Cambiar contraseña', { exact: true }).click();
  const current = page.getByLabel('Contraseña actual');
  const next = page.getByLabel('Contraseña nueva');
  await current.fill('ClaveSintetica1!');
  await next.fill('sololetrasinsuficiente');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Usa una contraseña nueva',
  );
  await current.fill('ClaveSintetica1!');
  await next.fill('OtraClaveSintetica2!');
  server.expire();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByLabel('Correo administrativo')).toBeVisible();
  await expect(next).toHaveCount(0);
});

async function auditAdmin(page: Page) {
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(report.violations).toEqual([]);
}

test('el reto TOTP pasa axe @a11y', async ({ context, page }) => {
  await simulated(context, 'verify');
  await page.goto('/admin/');
  await expect(
    page.locator('input[autocomplete="one-time-code"]'),
  ).toBeVisible();
  await auditAdmin(page);
});

test('la sesión activa y el formulario de contraseña pasan axe @a11y', async ({
  context,
  page,
}) => {
  await simulated(context, 'ready');
  await page.goto('/admin/?view=cuenta');
  await page.getByText('Cambiar contraseña', { exact: true }).click();
  await auditAdmin(page);
});

test('el tablero permite editar portada y conserva el borrador si cambia la revisión @e2e', async ({
  context,
  page,
}, testInfo) => {
  await context.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async (input, init) => {
      if (
        init?.body instanceof FormData &&
        String(input).endsWith('/api/admin/dashboard')
      ) {
        const image = init.body.get('image');
        if (image instanceof Blob) {
          const header = await image.slice(0, 12).text();
          sessionStorage.setItem(
            'portada-test',
            JSON.stringify({
              type: image.type,
              riff: header.startsWith('RIFF'),
              webp: header.endsWith('WEBP'),
            }),
          );
        }
      }
      return send(input, init);
    };
  });
  const server = await simulated(context, 'ready');
  await page.goto('/admin/');
  await expect(page.getByText('49 productos.', { exact: false })).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Navegación administrativa' })
      .getByRole('link', { name: 'Catálogo' }),
  ).toHaveAttribute('href', '/api/admin/catalog');
  await page.screenshot({ path: testInfo.outputPath('tablero.png') });
  const open = page
    .getByRole('button', { name: 'Editar portada', exact: true })
    .first();
  await open.click();
  const editor = page.getByRole('dialog', { name: 'Editar portada e inicio' });
  const title = editor.getByLabel('Título de la portada pública');
  await expect(title).toHaveValue('Encuentra lo que necesitas');
  await page.screenshot({ path: testInfo.outputPath('editar-portada.png') });
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(open).toBeFocused();
  const search = page.getByRole('searchbox');
  await search.fill('PORTADA');
  await search.press('Enter');
  await title.fill('Portada sintética editada');
  server.conflict();
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor.getByRole('alert')).toContainText('Otra sesión');
  await expect(title).toHaveValue('Portada sintética editada');
  await editor.getByLabel('Cambiar imagen de portada').setInputFiles({
    name: 'portada.png',
    mimeType: 'image/png',
    buffer: await readFile(
      new URL('../fixtures/imaging/transparencia.png', import.meta.url),
    ),
  });
  await expect(editor.getByRole('img')).toHaveAttribute('src', /^blob:/u);
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText('Portada actualizada.');
  await expect(
    page.getByRole('heading', { name: 'Portada sintética editada' }),
  ).toBeVisible();
  expect(
    server.upload().includes(Buffer.from('Content-Type: image/webp')),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem('portada-test') ?? '{}'),
    ),
  ).toEqual({ type: 'image/webp', riff: true, webp: true });
  expect(
    server.upload().includes(Buffer.from('Portada sintética editada')),
  ).toBe(true);
});

test('el tablero y el editor de portada pasan axe y no desbordan @a11y', async ({
  context,
  page,
}) => {
  await simulated(context, 'ready');
  await page.goto('/admin/');
  const open = page
    .getByRole('button', { name: 'Editar portada', exact: true })
    .first();
  await expect(open).toBeEnabled();
  await auditAdmin(page);
  await open.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await auditAdmin(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
});

import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixture';

const path = '/api/admin/session';
const heading = 'Sesión administrativa verificada';
const factor = '22fd9a4b-d367-47ad-9f2f-fa77b21da707';

async function simulated(context: BrowserContext, initial = 'login') {
  let step = initial;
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
  await other.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(other.getByLabel('Correo administrativo')).toBeVisible();
  await expect(page.getByRole('heading', { name: heading })).toHaveCount(0);
});

test('admin recupera la vista de acceso al expirar durante un cambio de contraseña @e2e', async ({
  context,
  page,
}) => {
  const server = await simulated(context, 'ready');
  await page.goto('/admin/');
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
  await page.goto('/admin/');
  await page.getByText('Cambiar contraseña', { exact: true }).click();
  await auditAdmin(page);
});

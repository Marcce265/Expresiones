import { expect, test } from './fixture';
import { pages } from './pages';

test('Inicio, administración y recarga directa @e2e', async ({ page }) => {
  expect((await page.goto('/'))?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { level: 1, name: pages[0].heading }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Administración', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/$/u);
  await expect(page.getByText('Panel administrativo')).toBeVisible();
  expect((await page.reload())?.status()).toBe(200);
  await expect(page.getByLabel('Correo administrativo')).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', { level: 1, name: pages[0].heading }),
  ).toBeVisible();
});

test('El teclado permite saltar al contenido y manejar el diálogo @e2e', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Saltar al contenido' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const launcher = page.getByRole('link', { name: 'Abrir guía de Jashy' });
  await launcher.focus();
  await launcher.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Cerrar guía de Jashy' }),
  ).toBeFocused();
  const next = dialog.getByRole('button', { name: 'Siguiente' });
  await expect(next).toBeEnabled();
  await next.press('Enter');
  await expect(dialog.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Atrás' }).press('Enter');
  await expect(
    dialog.getByRole('heading', { name: '¡Hola! Soy Jashy' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(launcher).toBeFocused();
});

test('La búsqueda muestra resultados y un estado vacío accesible @e2e', async ({
  page,
}) => {
  await page.goto('/');
  const search = page.getByRole('searchbox');
  await search.fill('no-existe-nunca');
  await search.press('Enter');
  await expect(page.getByText('No encontramos resultados')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('0 resultados');
  await search.fill('verde militar');
  await search.press('Enter');
  const option = page
    .getByRole('article', { name: '' })
    .filter({ hasText: 'VERDE MILITAR' });
  await expect(option).toBeVisible();
  await expect(option.getByText('S/ 5.00')).toBeVisible();
  await option.getByRole('link', { name: 'Ver VERDE MILITAR' }).click();
  await expect(
    page.getByRole('heading', { name: 'VERDE MILITAR', level: 1 }),
  ).toBeVisible();
});

test('Los errores del panel se anuncian y enlazan al campo @e2e', async ({
  page,
}) => {
  await page.goto('/admin/');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const errors = page.getByRole('alert');
  await expect(errors).toBeFocused();
  await errors.getByRole('link', { name: 'Ingresa un correo válido.' }).click();
  await expect(page.getByLabel('Correo administrativo')).toBeFocused();
  const toggle = page.getByRole('button', { name: 'Mostrar contraseña' });
  await toggle.click();
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveAttribute(
    'type',
    'text',
  );
});

test('Una ruta inexistente conserva el estado HTTP 404 @e2e', async ({
  page,
}) => {
  expect((await page.goto('/ruta-sin-pagina/'))?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: pages[0].heading }),
  ).toBeVisible();
});

test('Las páginas permiten reflujo y texto al 200% @e2e', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const { path, heading } of pages) {
    await page.goto(path);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expect(
      page.getByRole('heading', { level: 1, name: heading }),
    ).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);
  }
});

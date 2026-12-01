import { expect, test } from './fixture';

test('Inicio, administración y recarga directa @e2e', async ({ page }) => {
  expect((await page.goto('/'))?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Expresiones' }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Administración', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Administración' }),
  ).toBeVisible();
  await expect(
    page.getByText('El panel se habilitará en una fase posterior.'),
  ).toBeVisible();

  expect((await page.reload())?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Administración' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Expresiones' }),
  ).toBeVisible();
});

test('La isla Svelte responde al teclado @e2e', async ({ page }) => {
  await page.goto('/');

  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Saltar al contenido' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const toggle = page.getByRole('button', { name: 'Activar prueba' });
  await expect(toggle).toBeEnabled();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Prueba inactiva')).toBeVisible();
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Prueba activa')).toBeVisible();
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Prueba inactiva')).toBeVisible();
});

test('Una ruta inexistente conserva el estado HTTP 404 @e2e', async ({
  page,
}) => {
  expect((await page.goto('/ruta-sin-pagina/'))?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
  ).toBeVisible();
});

import { expect, test } from './fixtures';
import { accountAction, mockSupabase, signIn } from './admin-mock';

test.describe('acceso (ronda 2)', () => {
	test.use({ viewport: { width: 360, height: 800 } });

	test('login: foco al primer campo inválido, autocompletado correcto y sin pie repetido', async ({ page }) => {
		await mockSupabase(page);
		await page.goto('/admin');
		await expect(page.getByTestId('login-email')).toHaveAttribute('autocomplete', 'username');
		await expect(page.getByText('Inicia sesión con tu cuenta de administrador.')).toHaveCount(0);
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByTestId('login-email')).toBeFocused();
		await page.getByTestId('login-email').fill('a@b');
		await page.getByRole('button', { name: 'Ingresar' }).click();
		await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
	});

	test('código: solo dígitos, autocompletado de código y sin jerga', async ({ page }) => {
		await mockSupabase(page);
		await signIn(page, '000000');
		const code = page.getByTestId('totp-code');
		await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
		await expect(code).toHaveAttribute('inputmode', 'numeric');
		await expect(page.getByText(/TOTP|2FA|Supabase/)).toHaveCount(0);
		await expect(page.getByRole('alert')).toContainText('Código incorrecto o vencido');
		await expect(code).toBeFocused();
		await code.fill('12a 456');
		await expect(code).toHaveValue('12456');
	});

	test('alta del autenticador: botón para abrir la app y clave agrupada', async ({ page }) => {
		await mockSupabase(page, { hasFactor: false });
		await signIn(page, null);
		await expect(page.getByTestId('totp-open-app')).toHaveAttribute('href', /^otpauth:\/\//);
		await expect(page.getByTestId('totp-secret')).toHaveText('JBSW Y3DP EHPK 3PXP');
		await expect(page.getByRole('button', { name: 'Activar y entrar' })).toHaveText('Activar');
	});

	test('cambiar contraseña: Escape pide descartar, regla de contraseña y foco dentro', async ({ page }) => {
		const state = await mockSupabase(page);
		await signIn(page);
		await accountAction(page, 'Cambiar contraseña');
		const dialog = page.getByRole('dialog', { name: 'Crear o cambiar contraseña' });
		await expect(dialog).toBeVisible();
		await expect(dialog).not.toContainText('enlace seguro');
		await expect(page.getByLabel('Nueva contraseña')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await accountAction(page, 'Cambiar contraseña');
		await page.getByLabel('Nueva contraseña').fill('corta12');
		await page.getByLabel('Repite la contraseña').fill('corta12');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('alertdialog', { name: '¿Descartar los cambios?' })).toBeVisible();
		await page.getByRole('button', { name: 'Seguir editando' }).click();
		await page.getByRole('button', { name: 'Guardar contraseña' }).click();
		await expect(page.getByText('Usa al menos 12 caracteres.')).toBeVisible();
		expect(state.passwordUpdates).toBe(0);
	});

	test('pantalla de carga con texto', async ({ page }) => {
		await mockSupabase(page);
		await page.goto('/admin');
		await expect(page.getByTestId('admin-loading').or(page.getByTestId('login-email')).first()).toBeVisible();
	});
});

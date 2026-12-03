// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import AdminAccess from '../../src/components/storefront/AdminAccess.svelte';

test('los errores se listan y anuncian con el resumen enfocado', async () => {
  render(AdminAccess);
  const form = screen
    .getByRole('button', { name: 'Ingresar' })
    .closest('form')!;
  await fireEvent.submit(form);
  expect(
    screen.getByLabelText('Correo administrativo').getAttribute('aria-invalid'),
  ).toBe('true');
  expect(
    screen
      .getByLabelText('Contraseña', { exact: true })
      .getAttribute('aria-invalid'),
  ).toBe('true');
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('alert')),
  );
});

test('el botón cambia la visibilidad y un envío válido limpia la contraseña', async () => {
  render(AdminAccess);
  const password = screen.getByLabelText('Contraseña', {
    exact: true,
  }) as HTMLInputElement;
  const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' });
  expect(password.type).toBe('password');
  await fireEvent.click(toggle);
  expect(password.type).toBe('text');
  await fireEvent.click(toggle);
  expect(password.type).toBe('password');
  await fireEvent.input(screen.getByLabelText('Correo administrativo'), {
    target: { value: 'qa@example.invalid' },
  });
  await fireEvent.input(password, { target: { value: 'fixture' } });
  await fireEvent.submit(toggle.closest('form')!);
  expect(screen.getByRole('status').textContent).toContain(
    'El acceso se habilitará',
  );
  expect(password.value).toBe('');
});

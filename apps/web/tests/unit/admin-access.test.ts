// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AdminAccess from '../../src/components/storefront/AdminAccess.svelte';

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_endpoint, request) =>
      Response.json(
        request
          ? { message: 'No pudimos iniciar sesión con esos datos.' }
          : { step: 'login' },
      ),
    ),
  ),
);
afterEach(() => vi.unstubAllGlobals());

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
  expect((await screen.findByRole('status')).textContent).toContain(
    'No pudimos iniciar sesión',
  );
  expect(password.value).toBe('');
});

test('inscribe un factor, anuncia el rechazo y limpia los datos al cerrar', async () => {
  const code = '123456';
  const factor = '22fd9a4b-d367-47ad-9f2f-fa77b21da707';
  const secret = 'JBSWY3DPEHPK3PXP';
  const send = vi.fn(async (_path, request?: RequestInit) => {
    if (!request) return Response.json({ step: 'enroll' });
    const { action } = JSON.parse(String(request.body));
    if (action === 'enroll')
      return Response.json({
        step: 'verify',
        factor,
        secret,
        image: 'data:image/svg+xml;base64,PHN2Zy8+',
      });
    if (action === 'verify')
      return Response.json({ message: 'Código incorrecto.' }, { status: 422 });
    return Response.json({ step: 'login' });
  });
  vi.stubGlobal('fetch', send);
  const { unmount } = render(AdminAccess);
  await fireEvent.click(
    await screen.findByRole('button', { name: 'Generar código QR' }),
  );
  const field = (await screen.findByLabelText(
    'Código del autenticador',
  )) as HTMLInputElement;
  expect(screen.getByRole('img').getAttribute('src')).toMatch(/^data:/u);
  expect(screen.getByText(secret)).toBeTruthy();
  await fireEvent.input(field, { target: { value: code } });
  await fireEvent.submit(field.form!);
  expect(JSON.parse(String(send.mock.lastCall?.[1]?.body))).toEqual({
    action: 'verify',
    factor,
    code,
  });
  expect((await screen.findByRole('status')).textContent).toBe(
    'Código incorrecto.',
  );
  expect(field.value).toBe('');
  await fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByLabelText('Correo administrativo')).toBeTruthy();
  expect(screen.queryByText(secret)).toBeNull();
  unmount();
});

test('una sesión activa cambia la contraseña y cierra aunque el proveedor falle', async () => {
  window.history.replaceState(null, '', '/admin/?view=cuenta');
  const send = vi.fn(async (_path, request?: RequestInit) => {
    if (!request) return Response.json({ step: 'ready' });
    return Response.json({ message: 'Acceso indisponible.' }, { status: 503 });
  });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('BroadcastChannel', undefined);
  window.dispatchEvent(new StorageEvent('storage', { key: 'irrelevante' }));
  render(AdminAccess);
  const current = (await screen.findByLabelText(
    'Contraseña actual',
  )) as HTMLInputElement;
  await fireEvent.input(current, { target: { value: 'SyntheticPassword1!' } });
  await fireEvent.input(screen.getByLabelText('Contraseña nueva'), {
    target: { value: 'SyntheticPassword2!' },
  });
  await fireEvent.submit(current.form!);
  expect(JSON.parse(String(send.mock.lastCall?.[1]?.body))).toMatchObject({
    action: 'password',
  });
  expect((await screen.findByRole('status')).textContent).toBe(
    'Acceso indisponible.',
  );
  expect(screen.queryByLabelText('Contraseña nueva')).toBeNull();
  window.dispatchEvent(
    new StorageEvent('storage', { key: 'expresiones-admin-session' }),
  );
  expect(await screen.findByLabelText('Contraseña actual')).toBeTruthy();
});

test('un error de red conserva el acceso cerrado con mensaje al iniciar sesión', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(AdminAccess);
  const email = screen.getByLabelText(
    'Correo administrativo',
  ) as HTMLInputElement;
  await fireEvent.input(email, { target: { value: 'qa@example.com' } });
  await fireEvent.input(screen.getByLabelText('Contraseña', { exact: true }), {
    target: { value: 'fixture' },
  });
  await fireEvent.submit(email.form!);
  expect((await screen.findByRole('status')).textContent).toContain(
    'temporalmente indisponible',
  );
});

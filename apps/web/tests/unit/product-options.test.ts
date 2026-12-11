// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { atom } from 'nanostores';
import { expect, test, vi } from 'vitest';
import ProductOptions from '../../src/components/storefront/ProductOptions.svelte';
import { fallbackCatalog } from '../../src/lib/catalog/build-snapshot';

const base = fallbackCatalog.products!.find(
  ({ id }) => id === 'cinta-satinada-100m',
)!;

test('añade la variante y personalización de la ficha, y anuncia un fallo recuperable', async () => {
  const variant = base.variants[1]!;
  const item = { ...base, category: 'bouquets' as const, variants: [variant] };
  const add = vi
    .fn()
    .mockRejectedValueOnce(new Error('Bloqueado'))
    .mockResolvedValueOnce('Añadido al carrito.');
  render(ProductOptions, {
    props: {
      model: atom(item),
      initialOption: variant.id,
      select: vi.fn(),
      add,
    },
  });
  await fireEvent.input(screen.getByRole('spinbutton'), {
    target: { value: '4' },
  });
  await fireEvent.input(screen.getByLabelText('Personalización (opcional)'), {
    target: { value: '  Para María  ' },
  });
  const button = screen.getByRole('button', {
    name: /^Añadir al carrito · S\//u,
  });
  await fireEvent.click(button);
  expect(
    await screen.findByText(
      'El carrito no pudo actualizarse. Intenta nuevamente.',
    ),
  ).toBeTruthy();
  await fireEvent.click(button);
  expect(
    await screen.findByRole('link', { name: 'Ir al carrito' }),
  ).toBeTruthy();
  expect(add).toHaveBeenLastCalledWith({
    variantId: variant.id,
    quantity: 4,
    customization: 'Para María',
  });
});

test('la ficha actualiza variante, escalas, stock, total y personalización sin perder la cantidad', async () => {
  const [white, cream] = base.variants;
  const item = {
    ...base,
    category: 'personalized_gifts' as const,
    variants: [white!, { ...cream!, stock: 14, priceOverrideCents: 3400 }],
  };
  const model = atom(item);
  const select = vi.fn();
  render(ProductOptions, {
    props: { model, initialOption: white!.id, select },
  });
  const quantity = screen.getByRole('spinbutton', {
    name: 'Cantidad',
  }) as HTMLInputElement;
  const variants = screen.getByLabelText('Variante');
  expect(quantity.value).toBe('1');
  expect(
    screen
      .getByRole('button', { name: 'Restar una unidad' })
      .hasAttribute('disabled'),
  ).toBe(true);
  await fireEvent.change(variants, { target: { value: cream!.id } });
  expect(select).toHaveBeenCalledWith(cream!.id);
  expect(screen.getByText('S/ 34.00')).toBeTruthy();
  await fireEvent.click(
    screen.getByRole('button', { name: 'Sumar una unidad' }),
  );
  await fireEvent.click(
    screen.getByRole('button', { name: 'Restar una unidad' }),
  );
  expect(quantity.value).toBe('1');
  await fireEvent.input(quantity, { target: { value: '12' } });
  expect(screen.getByText(/Total S\/ 324\.00/u)).toBeTruthy();
  await fireEvent.input(screen.getByLabelText('Personalización (opcional)'), {
    target: { value: '  Feliz cumpleaños, Ana  ' },
  });
  const href = screen
    .getByRole('link', { name: 'Consultar por WhatsApp' })
    .getAttribute('href')!;
  expect(new URL(href).searchParams.get('text')).toContain(
    'Cantidad: 12. Personalización: Feliz cumpleaños, Ana',
  );
  await fireEvent.input(quantity, { target: { value: '999' } });
  await fireEvent.blur(quantity);
  expect(quantity.value).toBe('500');
  expect(
    screen.getByText('Consulta disponibilidad para esta cantidad.'),
  ).toBeTruthy();
  model.set({ ...item, variants: [{ ...white!, stock: 800 }] });
  await waitFor(() =>
    expect((variants as HTMLSelectElement).value).toBe(white!.id),
  );
});

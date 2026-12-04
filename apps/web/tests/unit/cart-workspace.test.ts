// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/svelte';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import CartWorkspace from '../../src/components/storefront/CartWorkspace.svelte';
import { emptyDraft } from '../../src/lib/cart/draft';
import { fallbackCatalog } from '../../src/lib/catalog/build-snapshot';
import type { CatalogStatus } from '../../src/lib/catalog/browser';
import type { CatalogDocument } from '../../src/lib/catalog/document';
import { addSelection, cartStore } from '../../src/stores/cart';

const network = vi.hoisted(() => ({
  refresh: vi.fn(async () => undefined),
  publish: vi.fn() as (document: CatalogDocument) => void,
  status: vi.fn() as (state: CatalogStatus) => void,
}));
vi.mock('../../src/lib/catalog/browser', () => ({
  createCatalogClient: (
    publish: typeof network.publish,
    status: typeof network.status,
  ) => {
    network.publish = publish;
    network.status = status;
    return { refresh: network.refresh };
  },
}));

const ribbon = fallbackCatalog.products!.find(
  ({ id }) => id === 'cinta-satinada-100m',
)!;
const option = ribbon.variants[0]!;
const line = { variantId: option.id, quantity: 1, customization: 'Para Diana' };
const catalog = (revision: number, values = [ribbon]) => {
  network.publish({ version: revision, items: [], products: values });
  network.status('ready');
};
const total = () => document.querySelector('[data-cart-total]')?.textContent;

vi.stubGlobal('indexedDB', new IDBFactory());
vi.stubGlobal('BroadcastChannel', undefined);

beforeEach(async () => {
  await cartStore().apply(() => emptyDraft);
});
afterEach(cleanup);

test('revisa cantidad, quita una línea y vacía el carrito desde el diálogo', async () => {
  render(CartWorkspace, { props: { mode: 'carrito' } });
  expect(screen.getByText('Tu carrito está vacío.')).toBeTruthy();
  const notice = await addSelection(ribbon, line);
  expect(notice).toBe('Añadido al carrito.');
  expect(
    await addSelection(ribbon, { ...line, variantId: 'inexistente' }),
  ).toContain('No se pudo añadir.');
  await waitFor(() => expect(total()).toBe('S/ 29.00'));
  await addSelection(ribbon, { ...line, customization: '' });
  catalog(1);
  const quantity = screen.getByRole('spinbutton', {
    name: /cantidad.*diana/iu,
  });
  await fireEvent.change(quantity, { target: { value: '999' } });
  expect(
    screen.getByText('Ingresa entre 1 y 500 unidades por línea.'),
  ).toBeTruthy();
  await fireEvent.change(quantity, { target: { value: '11' } });
  await waitFor(() => expect(total()).toBe('S/ 324.00'));
  await fireEvent.click(
    screen.getByRole('button', { name: /quitar.*diana/iu }),
  );
  await waitFor(() => expect(total()).toBe('S/ 29.00'));
  const modal = document.querySelector('dialog')!;
  modal.showModal = () => {
    modal.open = true;
  };
  modal.close = () => {
    modal.open = false;
  };
  const focus = vi.spyOn(modal.querySelector('button')!, 'focus');
  await fireEvent.click(screen.getByRole('button', { name: 'Vaciar carrito' }));
  expect(focus).toHaveBeenCalledTimes(1);
  await fireEvent.click(
    screen.getByRole('button', { name: 'Conservar productos' }),
  );
  expect(modal.open).toBe(false);
  await fireEvent.click(screen.getByRole('button', { name: 'Vaciar carrito' }));
  await fireEvent.click(
    screen
      .getByRole('dialog')
      .querySelector<HTMLButtonElement>('.store-button')!,
  );
  await waitFor(() =>
    expect(screen.getByText('Tu carrito está vacío.')).toBeTruthy(),
  );
});

test('conserva precios sin conexión y actualiza la cotización solo con permiso', async () => {
  await addSelection(ribbon, line);
  render(CartWorkspace, { props: { mode: 'cotizacion' } });
  catalog(1);
  expect(
    await screen.findByRole('link', { name: 'Coordinar entrega' }),
  ).toBeTruthy();
  network.status('offline');
  expect(
    await screen.findByText(/Se muestran los precios guardados/u),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Coordinar entrega' })).toBeNull();
  catalog(2, [{ ...ribbon, basePriceCents: 3799 }]);
  expect(await screen.findByText(/29\.00 → S\/ 37\.99/u)).toBeTruthy();
  expect(total()).toBe('S/ 29.00');
  await fireEvent.click(
    screen.getByRole('button', { name: 'Aceptar precios y datos actuales' }),
  );
  await waitFor(() => expect(total()).toBe('S/ 37.99'));
  catalog(3, []);
  await fireEvent.click(
    await screen.findByRole('button', {
      name: /Quitar 1 línea no disponible/u,
    }),
  );
  await waitFor(() =>
    expect(screen.getByText('Tu carrito está vacío.')).toBeTruthy(),
  );
});

test('recupera líneas antiguas sin precio y pide revisar el stock', async () => {
  await cartStore().apply(() => ({
    ...emptyDraft,
    lines: [{ ...line, productId: ribbon.id, quantity: 2 }],
  }));
  render(CartWorkspace, { props: { mode: 'carrito' } });
  expect(screen.getByText('Precio por verificar')).toBeTruthy();
  catalog(1, [{ ...ribbon, variants: [{ ...option, stock: 1 }] }]);
  expect(await screen.findByText(/Precio actual S\/ 29\.00/u)).toBeTruthy();
  expect(screen.getByText(/Revisa la cantidad disponible/u)).toBeTruthy();
  const input = screen.getByRole('spinbutton');
  await fireEvent.change(input, { target: { value: '3' } });
  expect(
    await screen.findByText(/No se pudo cambiar la cantidad/u),
  ).toBeTruthy();
  await fireEvent.click(
    screen.getByRole('button', { name: 'Aceptar precios y datos actuales' }),
  );
  await waitFor(() => expect(total()).toBe('S/ 58.00'));
});

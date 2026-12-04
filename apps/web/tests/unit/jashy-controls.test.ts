// @vitest-environment jsdom
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { expect, test, vi } from 'vitest';
import JashyControls from '../../src/components/storefront/JashyControls.svelte';

test('la guía avanza, vuelve, termina y reinicia al cerrar', async () => {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <p class="guide-step">Jashy · Guía 1/2</p>
    <h2 id="jashy-title">Hola</h2><p class="guide-message">Inicio</p>
    <img class="guide-portrait" src="/jashy.webp" alt="">
    <button data-guide-back hidden>Atrás</button><button data-guide-next disabled>Siguiente</button>
    <template>
      <span data-title="Hola" data-message="Inicio" data-portrait="/jashy.webp"></span>
      <span data-title="Catálogo" data-message="Busca material" data-portrait="/libro.webp"></span>
    </template>`;
  const close = vi.fn(() => dialog.dispatchEvent(new Event('close')));
  dialog.close = close;
  document.body.append(dialog);
  const { unmount } = render(JashyControls, { target: dialog });
  const next = dialog.querySelector<HTMLButtonElement>('[data-guide-next]')!;
  const back = dialog.querySelector<HTMLButtonElement>('[data-guide-back]')!;
  const title = dialog.querySelector('h2')!;
  try {
    expect(next.disabled).toBe(false);
    await fireEvent.click(next);
    await waitFor(() => expect(title.textContent).toBe('Catálogo'));
    expect(back.hidden).toBe(false);
    expect(next.textContent).toBe('Listo');
    await fireEvent.click(back);
    expect(title.textContent).toBe('Hola');
    expect(document.activeElement).toBe(next);
    await fireEvent.click(next);
    await fireEvent.click(next);
    expect(close).toHaveBeenCalledTimes(1);
    expect(title.textContent).toBe('Hola');
    unmount();
    await fireEvent.click(next);
    expect(title.textContent).toBe('Hola');
  } finally {
    dialog.remove();
  }
});

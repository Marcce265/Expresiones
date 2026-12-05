import { prepareImages } from './process';

const form = document.querySelector<HTMLFormElement>('[data-image-upload]');
if (form) {
  const file = form.querySelector<HTMLInputElement>('input[type=file]')!;
  const status = form.querySelector<HTMLElement>('[role=status]')!;
  const button = form.querySelector<HTMLButtonElement>('button')!;
  button.disabled = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const selected = file.files?.[0];
    if (!selected) return;
    button.disabled = true;
    file.disabled = true;
    status.textContent = 'Preparando los dos WebP…';
    try {
      const { detail, thumbnail } = await prepareImages(selected);
      const size = new Uint8Array(4);
      new DataView(size.buffer).setUint32(0, thumbnail.size);
      status.textContent = 'Guardando la imagen…';
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob([size, thumbnail, detail]),
      });
      if (response.redirected)
        throw new Error('Vuelve a iniciar sesión para terminar.');
      const result = (await response.json()) as { message?: string };
      if (!response.ok)
        throw new Error(result.message ?? 'La imagen no pudo guardarse.');
      const path = new URL(location.href);
      path.searchParams.set('saved', '1');
      location.replace(path);
    } catch (error) {
      status.textContent =
        error instanceof Error ? error.message : 'La imagen no pudo guardarse.';
    } finally {
      button.disabled = false;
      file.disabled = false;
    }
  });
}

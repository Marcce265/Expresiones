import { normalizeSearchText } from '../../lib/domain/search';

const dialog = document.querySelector<HTMLDialogElement>(
  '[data-cover-dialog]',
)!;
const form = dialog.querySelector<HTMLFormElement>('[data-cover-form]')!;
const file = form.querySelector<HTMLInputElement>('input[type=file]')!;
const preview = form.querySelector<HTMLImageElement>('img')!;
const finish = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
const selection = form.querySelector<HTMLElement>('[data-selected]')!;
const error = form.querySelector<HTMLElement>('[role=alert]')!;
const notice = form.querySelector<HTMLElement>('[role=status]')!;
const initialImage = preview.src;
const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
let objectUrl: string | undefined;
let pending = false;

function message(target: HTMLElement, text: string) {
  target.hidden = !text;
  target.textContent = text;
}

function revokePreview() {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
}

function clearSelection() {
  file.value = '';
  revokePreview();
  preview.src = initialImage;
  selection.hidden = true;
}

for (const picture of document.querySelectorAll<HTMLImageElement>(
  'img[data-fallback]',
)) {
  const fallback = picture.dataset['fallback'];
  const recover = () => {
    if (fallback && picture.getAttribute('src') !== fallback)
      picture.src = fallback;
  };
  picture.addEventListener('error', recover);
  if (picture.complete && !picture.naturalWidth) recover();
}

let opener: HTMLElement | undefined;
function open(trigger?: HTMLElement) {
  opener = trigger;
  dialog.showModal();
}
for (const button of document.querySelectorAll<HTMLButtonElement>(
  '[data-open-cover]',
)) {
  button.addEventListener('click', () => open(button));
}
for (const button of dialog.querySelectorAll<HTMLButtonElement>(
  '[data-close-cover]',
)) {
  button.addEventListener('click', () => {
    if (!pending) dialog.close();
  });
}
dialog.addEventListener('cancel', (event) => {
  if (pending) event.preventDefault();
});
dialog.addEventListener('close', () => {
  clearSelection();
  form.reset();
  message(error, '');
  opener?.focus();
});
if (dialog.hasAttribute('data-show')) open();

file.addEventListener('change', () => {
  revokePreview();
  message(error, '');
  const selected = file.files?.[0];
  if (!selected) {
    clearSelection();
    return;
  }
  if (
    !allowedTypes.includes(selected.type) ||
    !selected.size ||
    selected.size > 8 * 1024 * 1024
  ) {
    clearSelection();
    message(error, 'Selecciona una imagen JPEG, PNG o WebP de hasta 8 MiB.');
    return;
  }
  objectUrl = URL.createObjectURL(selected);
  preview.src = objectUrl;
  selection.querySelector('span')!.textContent = selected.name;
  selection.hidden = false;
});
selection.querySelector('button')?.addEventListener('click', clearSelection);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending) return;
  const fields = new FormData(form);
  const selected = file.files?.[0];
  const controls = form.querySelectorAll<
    HTMLButtonElement | HTMLFieldSetElement | HTMLInputElement
  >('button, fieldset, input[type=file]');
  pending = true;
  for (const control of controls) control.disabled = true;
  message(error, '');
  message(
    notice,
    selected ? 'Preparando la imagen WebP…' : 'Publicando la portada…',
  );
  try {
    if (selected) {
      const { prepareCoverImage } = await import('./cover');
      const image = await prepareCoverImage(selected);
      if (image.type !== 'image/webp')
        throw new Error('El navegador no generó un WebP.');
      fields.set('image', image, 'portada.webp');
      message(notice, 'Publicando la portada…');
    }
    const response = await fetch(form.action, { method: 'POST', body: fields });
    const result = (await response.json()) as { message?: string };
    if (!response.ok)
      throw new Error(result.message ?? 'No se pudo publicar la portada.');
    location.replace('/api/admin/dashboard?view=panel&saved=1');
  } catch (problem) {
    message(
      error,
      problem instanceof Error
        ? problem.message
        : 'No se pudo publicar la portada.',
    );
  } finally {
    pending = false;
    for (const control of controls) control.disabled = false;
    finish.disabled = false;
    message(notice, '');
  }
});

const search = document.querySelector<HTMLFormElement>('.panel-search')!;
search.addEventListener('submit', (event) => {
  const value = search.querySelector('input')!;
  const query = normalizeSearchText(value.value);
  if (/\b(portada|inicio)\b/u.test(query)) {
    event.preventDefault();
    open(value);
    return;
  }
  const section =
    /\b(fecha|fechas|entrega|horario|horarios|calendario|capacidad)\b/u.test(
      query,
    )
      ? 'capacity'
      : /\b(formulario|carrito|recojo|shalom)\b/u.test(query)
        ? 'delivery'
        : /\b(auditoria|historial)\b/u.test(query)
          ? 'audit'
          : null;
  if (!section) return;
  event.preventDefault();
  location.assign('/api/admin/settings?section=' + section);
});

const syncKey = 'expresiones-admin-session';
let checking = false;
async function checkSession() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    const response = await fetch('/api/admin/session');
    if (
      response.ok &&
      ((await response.json()) as { step?: string }).step !== 'ready'
    )
      location.replace('/admin/');
  } catch {
    // The protected endpoints validate the session again on every request.
  } finally {
    checking = false;
  }
}
if (typeof BroadcastChannel === 'function') {
  const channel = new BroadcastChannel(syncKey);
  channel.onmessage = () => void checkSession();
}
addEventListener('storage', (event) => {
  if (event.key === syncKey) void checkSession();
});
addEventListener('focus', () => void checkSession());
addEventListener('pageshow', () => void checkSession());

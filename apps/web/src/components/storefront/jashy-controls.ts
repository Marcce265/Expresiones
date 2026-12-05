export function mountGuide(guide: HTMLDialogElement) {
  const steps = guide
    ?.querySelector('template')
    ?.content.querySelectorAll<HTMLElement>('span');
  const counter = guide.querySelector('.guide-step');
  const title = guide.querySelector('#jashy-title');
  const message = guide.querySelector('.guide-message');
  const portrait = guide.querySelector<HTMLImageElement>('.guide-portrait');
  const back = guide.querySelector<HTMLButtonElement>('[data-guide-back]');
  const next = guide.querySelector<HTMLButtonElement>('[data-guide-next]');
  if (
    !steps?.length ||
    !counter ||
    !title ||
    !message ||
    !portrait ||
    !back ||
    !next
  )
    return;
  const elements = { steps, counter, title, message, portrait, back, next };
  next.disabled = false;
  let index = 0;

  function show(step: number) {
    const { steps, counter, title, message, portrait, back, next } = elements;
    const current = steps[step];
    if (!current) return;
    index = step;
    counter.textContent = `Jashy · Guía ${index + 1}/${steps.length}`;
    title.textContent = current.dataset['title'] ?? '';
    message.textContent = current.dataset['message'] ?? '';
    const src = current.dataset['portrait'];
    if (src && portrait.getAttribute('src') !== src) portrait.src = src;
    back.hidden = step === 0;
    next.textContent = step + 1 === steps.length ? 'Listo' : 'Siguiente';
  }

  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  back.addEventListener(
    'click',
    () => {
      show(index - 1);
      if (!index) next.focus();
    },
    { signal },
  );
  next.addEventListener(
    'click',
    () => {
      if (index + 1 === steps.length) guide.close();
      else show(index + 1);
    },
    { signal },
  );
  guide.addEventListener('close', () => show(0), { signal });
  return () => lifecycle.abort();
}

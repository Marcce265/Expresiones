export const guideSeenKey = 'flutter.expresiones.guide.onboarding_seen.v2';
const mutedKey = 'flutter.expresiones.guide.assistant_muted.v1';

export function mountGuide(guide: HTMLDialogElement) {
  const steps = [
    ...guide.querySelector('template')!.content.children,
  ] as HTMLElement[];
  const counter = guide.querySelector('.guide-step')!;
  const title = guide.querySelector<HTMLElement>('#jashy-title')!;
  const message = guide.querySelector('.guide-message')!;
  const portrait = guide.querySelector<HTMLImageElement>('.guide-portrait')!;
  const back = guide.querySelector<HTMLButtonElement>('[data-guide-back]')!;
  const next = guide.querySelector<HTMLButtonElement>('[data-guide-next]')!;
  next.disabled = false;
  const section = guide.querySelector<HTMLTemplateElement>(
    '[data-guide-context]',
  )?.content.firstElementChild as HTMLElement | undefined;
  const launcher = document.querySelector<HTMLElement>('.jashy-launcher');
  const repeat = document.querySelector('[data-jashy="full"] span');
  const lifecycle = new AbortController();
  const options = { signal: lifecycle.signal };
  let active = steps;
  let index = 0;

  function show(step: number) {
    const current = active[step];
    if (!current) return;
    index = step;
    counter.textContent = `Jashy · Guía ${index + 1}/${active.length}`;
    title.textContent = current.dataset['title'] ?? '';
    message.textContent = current.dataset['message'] ?? '';
    portrait.src = current.dataset['portrait']!;
    back.hidden = step === 0;
    next.textContent = step + 1 === active.length ? 'Listo' : 'Siguiente';
  }

  function open(context: boolean, focusHeading = false) {
    if (guide.open) return;
    active = context && section ? [section] : steps;
    guide.returnValue = '';
    show(0);
    guide.showModal();
    if (focusHeading) title.focus({ preventScroll: true });
    if (active.length > 1) remember(guideSeenKey, 'true');
  }
  function renderMute(muted: boolean) {
    if (launcher) launcher.hidden = muted;
    if (repeat)
      repeat.textContent = muted
        ? 'Activar guía de Jashy'
        : 'Repetir guía de Jashy';
  }
  function remember(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* El control sigue funcionando durante esta visita. */
    }
  }
  function setMute(muted: boolean) {
    renderMute(muted);
    remember(mutedKey, String(muted));
  }
  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const trigger = event.target.closest<HTMLElement>('[data-jashy]');
      if (!trigger) return;
      event.preventDefault();
      const context = trigger.dataset['jashy'] === 'context';
      if (!context) setMute(false);
      open(context);
    },
    options,
  );
  back.addEventListener(
    'click',
    () => {
      show(index - 1);
      if (!index) next.focus();
    },
    options,
  );
  next.addEventListener(
    'click',
    () => {
      if (index + 1 === active.length) guide.close();
      else show(index + 1);
    },
    options,
  );
  guide.addEventListener(
    'submit',
    (event) => {
      if (
        event.submitter instanceof HTMLButtonElement &&
        event.submitter.value === 'dismiss'
      )
        setMute(true);
    },
    options,
  );
  guide.addEventListener('close', () => show(0), options);
  try {
    const muted = localStorage.getItem(mutedKey) === 'true';
    renderMute(muted);
    if (
      guide.hasAttribute('data-welcome') &&
      !muted &&
      localStorage.getItem(guideSeenKey) !== 'true'
    )
      open(false, true);
  } catch {
    /* La guía manual permanece disponible. */
  }
  return () => lifecycle.abort();
}

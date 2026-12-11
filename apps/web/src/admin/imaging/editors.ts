const editor = document.querySelector<HTMLDialogElement>(
  '[data-product-editor]',
);
if (editor) {
  const close = editor.querySelector<HTMLAnchorElement>('[data-editor-close]');
  editor.removeAttribute('open');
  editor.showModal();
  (
    editor.querySelector<HTMLElement>('[role=alert]') ??
    editor.querySelector('h1')
  )?.focus();
  editor.addEventListener('cancel', (event) => {
    event.preventDefault();
    close?.click();
  });
}

const grid = document.querySelector<HTMLElement>('[data-variant-grid]');
if (grid) {
  const form = grid.closest('form');
  let dragged: HTMLElement | null = null;
  const target = (event: Event) =>
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-variant-card]')
      : null;
  grid.addEventListener('dragstart', (event) => {
    if (
      !(event.target instanceof Element) ||
      !event.target.closest('[data-variant-grip]')
    )
      return;
    dragged = target(event);
    if (dragged && event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(
        'text/plain',
        dragged.dataset['variantCard'] ?? '',
      );
      dragged.classList.add('variant-dragging');
    }
  });
  grid.addEventListener('dragover', (event) => {
    if (dragged && target(event) !== dragged) event.preventDefault();
  });
  function move(from: HTMLElement, to: HTMLElement) {
    if (from === to) return;
    const submit = form?.querySelector<HTMLButtonElement>('[data-drop-submit]');
    if (submit) {
      submit.value =
        'move-variant.' +
        from.dataset['variantCard'] +
        '.' +
        to.dataset['variantCard'];
      form?.requestSubmit(submit);
    }
  }
  grid.addEventListener('drop', (event) => {
    const destination = target(event);
    if (!dragged || !destination || destination === dragged) return;
    event.preventDefault();
    move(dragged, destination);
  });
  grid.addEventListener('dragend', () => {
    dragged?.classList.remove('variant-dragging');
    dragged = null;
  });
  let touch:
    | {
        card: HTMLElement;
        x: number;
        y: number;
        start: number;
        moving: boolean;
      }
    | undefined;
  grid.addEventListener(
    'touchstart',
    (event) => {
      const finger = event.touches[0];
      const card = target(event);
      if (
        !finger ||
        event.touches.length !== 1 ||
        !card ||
        !(event.target instanceof Element) ||
        !event.target.closest('[data-variant-grip]')
      ) {
        touch = undefined;
        return;
      }
      touch = {
        card,
        x: finger.clientX,
        y: finger.clientY,
        start: event.timeStamp,
        moving: false,
      };
    },
    { passive: true },
  );
  grid.addEventListener(
    'touchmove',
    (event) => {
      const finger = event.touches[0];
      if (!finger || !touch) return;
      if (!touch.moving && event.timeStamp - touch.start < 350) {
        if (Math.hypot(touch.x - finger.clientX, touch.y - finger.clientY) > 8)
          touch = undefined;
        return;
      }
      if (!event.cancelable) return;
      event.preventDefault();
      touch.moving = true;
      touch.card.classList.add('variant-dragging');
    },
    { passive: false },
  );
  const clearTouch = () => {
    touch?.card.classList.remove('variant-dragging');
    touch = undefined;
  };
  grid.addEventListener('touchend', (event) => {
    const finger = event.changedTouches[0];
    if (finger && touch?.moving) {
      const destination = document
        .elementFromPoint(finger.clientX, finger.clientY)
        ?.closest<HTMLElement>('[data-variant-card]');
      if (destination) move(touch.card, destination);
    }
    clearTouch();
  });
  grid.addEventListener('touchcancel', clearTouch);
  const anchor = document.querySelector<HTMLElement>('[data-variant-focus]');
  if (anchor && !document.querySelector('[role=alert]')) {
    anchor.focus();
  }
}

const delivery = document.querySelector<HTMLFormElement>('.delivery-form');
if (delivery) {
  const days = [
    ...delivery.querySelectorAll<HTMLInputElement>('input[name=pickup]'),
  ];
  const hours = [
    ...delivery.querySelectorAll<HTMLFieldSetElement>('[data-pickup-day]'),
  ];
  const update = () => {
    for (const field of hours) {
      const selected = days.some(
        (day) => day.checked && day.value === field.dataset['pickupDay'],
      );
      field.hidden = !selected;
      field.disabled = !selected;
    }
  };
  for (const day of days) day.addEventListener('change', update);
  update();
  for (const field of hours) {
    const [from, to] =
      field.querySelectorAll<HTMLInputElement>('input[type=time]');
    const range = field.querySelector('[data-hours-range]');
    field.addEventListener('input', () => {
      if (from?.value && to?.value && range)
        range.textContent = `${from.value} – ${to.value}`;
    });
  }
  const address = delivery.querySelector<HTMLInputElement>(
    'input[name=address]',
  );
  const label = delivery.querySelector<HTMLElement>('[data-map-address]');
  if (label && address)
    address.addEventListener('input', () => {
      label.textContent = address.value;
    });
}

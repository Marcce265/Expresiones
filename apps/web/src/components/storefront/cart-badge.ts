import { CART_BADGE_KEY, CART_DRAFT_KEY } from '../../lib/cart/keys';
const badges = document.querySelectorAll<HTMLElement>('[data-cart-badge]');
const render = (units: unknown) => {
  const count =
    typeof units === 'number' && Number.isSafeInteger(units)
      ? Math.min(20_000, Math.max(0, units))
      : 0;
  for (const badge of badges) {
    badge.textContent = count > 99 ? '99+' : count ? String(count) : '';
    badge.hidden = count === 0;
    const link = badge.closest('a') ?? badge.previousElementSibling;
    if (count)
      link?.setAttribute(
        'aria-description',
        `${count} ${count === 1 ? 'unidad' : 'unidades'}`,
      );
    else link?.removeAttribute('aria-description');
  }
};
const load = () =>
  void import('../../stores/cart')
    .then(({ cartStore }) => cartStore().refresh())
    .catch(() => undefined);
try {
  const count = localStorage.getItem(CART_BADGE_KEY);
  render(Number(count));
  if (count === null && localStorage.getItem('flutter.expresiones.quote.v1'))
    load();
} catch {
  load();
}
if (typeof BroadcastChannel === 'function')
  new BroadcastChannel(CART_DRAFT_KEY).onmessage = ({ data }) => render(data);
window.addEventListener('storage', (event) => {
  if (event.key === CART_BADGE_KEY) render(Number(event.newValue));
});
window.addEventListener('cart-units', (event) =>
  render((event as CustomEvent<unknown>).detail),
);
window.setTimeout(load, 8000);

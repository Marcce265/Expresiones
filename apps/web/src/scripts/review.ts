import { quoteFor, type CartDraft } from '../lib/cart/draft';
import { priceText } from '../lib/catalog/product-view';
import { coordinationRequest, lookup } from '../lib/coordination/request';
import { dateLabel, handoff, type Handoff } from '../lib/coordination/session';
import { quoteAmounts } from '../lib/domain/pricing';
import {
  deliveryLabel,
  quoteId,
  quoteMessage,
  whatsappIntro,
  whatsappQuoteUrl,
} from '../lib/domain/quote';
import { quoteDetails, whatsappLinks } from '../lib/review/details';
import { contactUrl } from '../lib/routes';
import { cartStore } from '../stores/cart';

const find = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById('review-' + id) as T;
const element = (tag: string, value: string) =>
  Object.assign(document.createElement(tag), { textContent: value });
function startReview() {
  const consent = find<HTMLFormElement>('consent');
  const message = find<HTMLTextAreaElement>('message');
  const receiptKey = 'expresiones.recibo.v1';
  let current: Handoff | null;
  let draft: CartDraft;
  let busy = false;
  let consentId: string;
  let activeId = '';
  let accepted = false;

  function status(value: string) {
    const output = find('status');
    output.textContent = value;
    if (value) output.focus();
  }

  function stored(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function showReceipt() {
    const value = stored(receiptKey);
    let label = '';
    try {
      const receipt = JSON.parse(value ?? 'null') as {
        id: string;
        date: string;
        total: string;
        method: string;
      } | null;
      if (receipt)
        label = [receipt.id, receipt.date, receipt.method, receipt.total].join(
          ' · ',
        );
    } catch {
      /* Ignore a damaged local receipt. */
    }
    find('receipt').hidden = !label;
    find('reference').textContent = label;
  }

  function actions(show: boolean) {
    find('actions').hidden = !show;
    consent.hidden = show;
  }

  function render(saved: Handoff) {
    const details = quoteDetails(saved);
    const { resolved } = quoteFor(draft);
    const sums = quoteAmounts(resolved, details.deliveryMethod);
    const shalom = details.deliveryMethod === 'shalom';
    const created = new Date(saved.validatedAt);
    activeId = quoteId(created);
    find('items').replaceChildren(
      ...resolved.map(
        ({ line, displayName, unitPriceCents, product, totalCents }) => {
          const item = document.createElement('li');
          item.append(
            element('strong', displayName),
            element('span', priceText(totalCents)),
            element(
              'small',
              `${line.quantity} × ${product.unitLabel} · ${priceText(unitPriceCents)} c/u`,
            ),
          );
          if (line.customization)
            item.append(element('small', line.customization));
          return item;
        },
      ),
    );
    find('subtotal').textContent = priceText(sums.subtotalCents);
    find('charge-label').textContent = shalom
      ? 'Transporte y embalaje'
      : 'Entrega';
    find('charge').textContent = shalom
      ? priceText(sums.transportAndPackingCents)
      : 'Recojo gratis';
    find('total').textContent = priceText(sums.totalCents);
    find('freight').hidden = !shalom;
    const info = [
      ['Entrega', deliveryLabel(details)],
      ['Nombres y apellidos', details.name],
      ['Teléfono', details.phone],
      ['DNI', details.dni],
      ['Lugar', saved.destination],
      ['Dirección de agencia', details.agency?.address],
      ['Fecha', dateLabel(saved.selection.date)],
      ['Horario de recojo', details.pickupSlot],
      ...Object.entries(details.customFields ?? {}),
      ['Notas', details.note],
    ];
    find('details').replaceChildren(
      ...info.flatMap(([label, value]) =>
        label && value ? [element('dt', label), element('dd', value)] : [],
      ),
    );
    message.value = quoteMessage(activeId, resolved, details);
    const phone = saved.whatsappNumber ?? contactUrl.split('/').at(-1)!;
    const fallback =
      whatsappQuoteUrl(phone, whatsappIntro(activeId, details)) ?? contactUrl;
    const link = whatsappLinks(
      whatsappQuoteUrl(phone, message.value) ?? fallback,
      fallback,
    );
    find<HTMLAnchorElement>('whatsapp').href = link.href;
    find('long').hidden = !link.useIntro;
    try {
      const previous = sessionStorage.getItem(
        'expresiones.consent.' + saved.validatedAt,
      );
      accepted = previous?.startsWith('ok:') === true;
      consentId = previous?.replace(/^ok:/u, '') || crypto.randomUUID();
    } catch {
      accepted = false;
      consentId = crypto.randomUUID();
    }
    actions(accepted);
  }

  cartStore().state.subscribe((state) => {
    draft = state.draft;
    const saved = handoff();
    current =
      state.persistence !== 'loading' && saved?.cart === JSON.stringify(draft)
        ? saved
        : null;
    find('current').hidden = !current;
    find('missing').hidden = Boolean(current);
    if (current) render(current);
    showReceipt();
  });

  consent.onsubmit = async (event) => {
    event.preventDefault();
    if (!current || busy || accepted || !consent.reportValidity()) return;
    const saved = current;
    const key = 'expresiones.consent.' + saved.validatedAt;
    const button = consent.querySelector('button')!;
    button.disabled = busy = true;
    status('Comprobando disponibilidad y consentimiento…');
    try {
      const { data, ok } = await lookup(draft, saved.selection);
      if (!ok || !data.validated)
        throw new Error(
          data.message ?? 'Verifica los datos de entrega de nuevo.',
        );
      const { recordConsent } = await import('../lib/review/consent');
      const requestId = consentId;
      try {
        sessionStorage.setItem(key, requestId);
      } catch {
        /* The request ID remains in memory. */
      }
      await recordConsent(find('challenge'), requestId);
      if (
        current?.cart !== saved.cart ||
        current.validatedAt !== saved.validatedAt
      )
        throw new Error(
          'Tu cotización cambió. Revisa los datos antes de compartir.',
        );
      accepted = true;
      actions(true);
      try {
        sessionStorage.setItem(key, 'ok:' + requestId);
      } catch {
        /* The current page retains acceptance. */
      }
      try {
        localStorage.setItem(
          receiptKey,
          JSON.stringify({
            id: activeId,
            date: dateLabel(saved.selection.date),
            method: deliveryLabel(quoteDetails(saved)),
            total: find('total').textContent,
          }),
        );
      } catch {
        /* Compartir sigue disponible en la página actual. */
      }
      showReceipt();
      status('Tu cotización está lista para compartir.');
    } catch (error) {
      status(
        error instanceof Error
          ? error.message
          : 'No pudimos guardar la cotización. Inténtalo de nuevo.',
      );
    } finally {
      button.disabled = busy = false;
    }
  };

  find('clear').onclick = () => {
    try {
      localStorage.removeItem(receiptKey);
    } catch {
      /* Almacenamiento bloqueado. */
    }
    showReceipt();
    status('Se borró el último recibo de este navegador.');
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.value);
      status('Mensaje copiado.');
    } catch {
      message.focus();
      message.select();
      find('status').textContent =
        'El mensaje está seleccionado. Cópialo con el menú del navegador.';
    }
  }

  find('copy').onclick = copy;
  find('share').onclick = async () => {
    try {
      await navigator.share({ title: activeId, text: message.value });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError'))
        await copy();
    }
  };

  for (const format of ['pdf', 'xlsx']) {
    const button = find<HTMLButtonElement>(format);
    button.onclick = async () => {
      if (!current || !accepted) return;
      const saved = current;
      const filename = activeId + '.' + format;
      button.disabled = true;
      try {
        const response = await fetch('/api/quote-file?format=' + format, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify({
            ...coordinationRequest(draft, saved.selection),
            issuedAt: saved.validatedAt,
            contacts: saved.contacts,
            customization: draft.lines.map(
              ({ customization }) => customization,
            ),
          }),
        });
        if (!response.ok || current?.validatedAt !== saved.validatedAt)
          throw new Error();
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 15_000);
        status('Descarga preparada.');
      } catch {
        status(
          'No pudimos preparar el archivo. Verifica tu conexión y la disponibilidad de la cotización.',
        );
      } finally {
        button.disabled = false;
      }
    };
  }
}

if (document.getElementById('quote-review')) startReview();

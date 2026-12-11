import { createCatalogClient } from '../lib/catalog/browser';
import type { CatalogProduct } from '../lib/domain/catalog';
import { quoteFor, type CartDraft } from '../lib/cart/draft';
import { priceText } from '../lib/catalog/product-view';
import { lookup } from '../lib/coordination/request';
import { dateLabel, handoff, type Handoff } from '../lib/coordination/session';
import { groupQuoteLines, quoteAmounts } from '../lib/domain/pricing';
import {
  deliveryLabel,
  quoteId,
  quoteMessage,
  whatsappQuoteUrl,
} from '../lib/domain/quote';
import { quoteDetails } from '../lib/review/details';
import { contactUrl } from '../lib/routes';
import { cartStore } from '../stores/cart';

const find = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById('review-' + id) as T;
const element = (tag: string, value: string) =>
  Object.assign(document.createElement(tag), { textContent: value });
function startReview() {
  const consent = find<HTMLFormElement>('consent');
  const message = find('message');
  const map = find<HTMLIFrameElement>('map');
  const icons = document.querySelector<HTMLTemplateElement>('#review-icons')!;
  const receiptKey = 'expresiones.recibo.v1';
  let current: Handoff | null;
  let draft: CartDraft;
  let busy = false;
  let consentId: string;
  let activeId = '';
  let accepted = false;

  let photos = new Map<string, CatalogProduct>();
  function renderPhotos() {
    for (const image of document.querySelectorAll<HTMLImageElement>(
      '[data-review-product]',
    )) {
      const product = photos.get(image.dataset['reviewProduct']!);
      const variant = product?.variants.find(
        ({ id }) => id === image.dataset['reviewVariant'],
      );
      const src = variant?.thumbnailUrl ?? product?.thumbnailUrl;
      if (src && image.getAttribute('src') !== src) image.src = src;
      image.hidden = !src || image.dataset['failedSource'] === src;
    }
  }
  const catalog = createCatalogClient(
    (document) => {
      photos = new Map(
        document.products?.map((product) => [product.id, product]) ?? [],
      );
      renderPhotos();
    },
    () => {},
  );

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
    find('receipt').hidden = Boolean(current) || !label;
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
      ...groupQuoteLines(resolved).flatMap((group) => {
        const grouped = group.length > 1;
        const shared =
          grouped &&
          group.every((row) => row.unitPriceCents === group[0]!.unitPriceCents);
        const rows = group.map(
          ({
            line,
            displayName,
            unitPriceCents,
            product,
            totalCents,
            variant,
          }) => {
            const item = document.createElement('li');
            const photo = document.createElement('img');
            photo.width = photo.height = 40;
            photo.alt = '';
            photo.loading = 'lazy';
            photo.hidden = true;
            photo.addEventListener('error', () => {
              photo.hidden = true;
              photo.dataset['failedSource'] = photo.getAttribute('src') ?? '';
            });
            photo.dataset['reviewProduct'] = product.id;
            photo.dataset['reviewVariant'] = line.variantId ?? '';
            const picture = document.createElement('span');
            picture.className = 'review-photo';
            picture.append(photo);
            const description = document.createElement('div');
            description.className = 'review-line-copy';
            description.append(
              element(
                'strong',
                grouped
                  ? (variant?.name ?? 'Presentación estándar')
                  : displayName,
              ),
            );
            if (!shared)
              description.append(
                element(
                  'small',
                  `${priceText(unitPriceCents)} por ${product.unitLabel.toLowerCase()}`,
                ),
              );
            if (line.customization)
              description.append(element('small', line.customization));
            description.append(element('small', `Cantidad: ${line.quantity}`));
            item.append(
              picture,
              description,
              element('span', priceText(totalCents)),
            );
            return item;
          },
        );
        rows.at(-1)?.classList.add('review-family-end');
        if (!grouped) return rows;
        const heading = document.createElement('li');
        heading.className = 'review-family-title';
        heading.append(element('strong', group[0]!.product.name));
        if (shared)
          heading.append(
            element(
              'small',
              `${priceText(group[0]!.unitPriceCents)} por ${group[0]!.product.unitLabel.toLowerCase()}`,
            ),
          );
        return [heading, ...rows];
      }),
    );
    renderPhotos();
    void catalog.refresh();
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
      ['Nombres y apellidos', details.name, 'contact'],
      ['Teléfono', details.phone, 'phone'],
      ['Entrega', deliveryLabel(details), shalom ? 'truck' : 'bag'],
      [
        'Agencia Shalom',
        details.agency
          ? `${details.agency.name} · ${details.agency.locality}\n${details.agency.address}`
          : '',
        'pin',
      ],
      ['Fecha deseada', dateLabel(saved.selection.date), 'calendar'],
      ['Horario de recojo', details.pickupSlot, 'clock'],
      ...Object.entries(details.customFields ?? {}).map(([label, value]) => [
        label,
        value,
        'box',
      ]),
      ['Nota', details.note, 'box'],
    ];
    find('details').replaceChildren(
      ...info.flatMap(([label, value, icon]) => {
        if (!label || !value) return [];
        const title = element('dt', label);
        const detail = document.createElement('dd');
        if (label === 'Nota') {
          title.className = 'review-note-title';
          detail.textContent = value;
        } else {
          title.className = 'visually-hidden';
          const row = document.createElement('div');
          row.className = 'review-detail-row';
          const graphic = icons.content
            .querySelector(`[data-detail-icon="${icon}"]`)!
            .cloneNode(true);
          const text =
            label === 'Nombres y apellidos' ||
            label === 'Fecha deseada' ||
            !['Teléfono', 'Entrega', 'Agencia Shalom'].includes(label)
              ? `${label}: ${value}`
              : value;
          row.append(graphic, element('span', text));
          detail.append(row);
          if (label === 'Agencia Shalom') detail.append(map);
        }
        return [title, detail];
      }),
    );
    const fullMessage = quoteMessage(activeId, resolved, details);
    const [heading, ...preview] = fullMessage.split('\n');
    find('message-title').textContent = heading!;
    message.textContent = preview.join('\n').trimStart();
    const coordinates = details.agency?.coordinates;
    map.hidden = !coordinates;
    if (coordinates) {
      void import('../lib/coordination/map').then(({ mapSource }) => {
        const src = mapSource(coordinates[0], coordinates[1], 0.33);
        if (
          current?.validatedAt === saved.validatedAt &&
          map.getAttribute('src') !== src
        )
          map.src = src;
      });
    } else map.removeAttribute('src');
    const phone = saved.whatsappNumber ?? contactUrl.split('/').at(-1)!;
    find<HTMLAnchorElement>('whatsapp').href =
      whatsappQuoteUrl(phone, fullMessage) ?? contactUrl;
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
}

if (document.getElementById('quote-review')) startReview();

import { mount } from 'svelte';
import { atom } from 'nanostores';
import ProductOptions from './ProductOptions.svelte';
import { isPublicProduct } from '../../lib/catalog/document';
import type { QuoteLine } from '../../lib/domain/pricing';
import { productRenderKey, productView } from '../../lib/catalog/product-view';

const details = document.querySelector<HTMLElement>('[data-product-details]');
const raw = document.querySelector('[data-detail-data]')?.textContent;
const controls = details?.querySelector('[data-product-options]');
const figure = details?.querySelector<HTMLElement>('[data-product-photo]');
const label = details?.querySelector<HTMLElement>('[data-product-label]');
const family = details?.querySelector('[data-product-family]');
const trail = document.querySelector('[data-crumb]');
const description = details?.querySelector('[data-product-description]');
const descriptionPanel = description?.parentElement;

if (raw && details && controls && figure && label) {
  const product: unknown = JSON.parse(raw);
  const initial = details.dataset['initialOption'] || null;
  if (
    isPublicProduct(product) &&
    product.id === details.dataset['itemId'] &&
    productRenderKey(product, initial) === details.dataset['renderKey']
  ) {
    const model = atom(product);
    const destination = new URL(location.href);
    const requested = destination.searchParams.get('opcion') ?? initial;
    const selected = productView(product, requested).variant?.id ?? null;
    let optionId = selected;
    const update = (option: string | null, updateHistory: boolean) => {
      const view = productView(model.get(), option);
      optionId = view.variant?.id ?? null;
      label.textContent = view.label;
      if (trail) trail.textContent = view.label;
      let image = figure.querySelector('img');
      if (view.photo) {
        if (!image) {
          image = document.createElement('img');
          image.width = image.height = 1200;
          image.decoding = 'async';
          figure.append(image);
        }
        image.alt = view.label;
        image.onerror = () => {
          image?.remove();
          figure.dataset['missing'] = 'true';
        };
        image.onload = () => {
          delete figure.dataset['missing'];
          if (image) image.hidden = false;
        };
        if (image.getAttribute('src') !== view.photo) {
          image.hidden = true;
          image.src = view.photo;
        }
        figure.hidden = false;
      } else {
        image?.remove();
        figure.hidden = true;
      }
      if (updateHistory) {
        if (option) destination.searchParams.set('opcion', option);
        else destination.searchParams.delete('opcion');
        history.replaceState(null, '', destination);
      }
    };
    if (selected !== initial) update(selected, false);
    else {
      const image = figure.querySelector('img');
      image?.addEventListener(
        'error',
        () => {
          image.remove();
          figure.dataset['missing'] = 'true';
        },
        { once: true },
      );
    }
    controls.replaceChildren();
    mount(ProductOptions, {
      target: controls,
      props: {
        model,
        initialOption: selected,
        select: (option: string | null) => update(option, true),
        add: async (line: Omit<QuoteLine, 'productId'>) => {
          const { addSelection } = await import('../../stores/cart');
          return addSelection(model.get(), line);
        },
      },
    });
    let version = Number(details.dataset['catalogVersion']);
    const start = window.setTimeout(() => {
      void import('../../lib/catalog/browser').then(
        ({ createCatalogClient }) => {
          const client = createCatalogClient((catalog) => {
            if (catalog.version <= version) return;
            const incoming = catalog.products?.find(
              ({ id }) => id === product.id,
            );
            if (!catalog.products) return;
            version = catalog.version;
            details.hidden = !incoming;
            if (!incoming) {
              label.textContent = 'Producto no disponible';
              details.before(label);
              return;
            }
            if (family) {
              family.textContent = incoming.name;
              if (!details.contains(label)) family.after(label);
            }
            if (description) description.textContent = incoming.description;
            if (descriptionPanel)
              descriptionPanel.hidden = !incoming.description;
            model.set(incoming);
            update(optionId, false);
          });
          const refresh = () => {
            if (!document.hidden) void client.refresh();
          };
          window.addEventListener('focus', refresh);
          window.addEventListener('online', refresh);
          window.setInterval(refresh, 5000);
          refresh();
        },
      );
    }, 1500);
    window.addEventListener('pagehide', () => window.clearTimeout(start), {
      once: true,
    });
  }
}

<svelte:options runes={true} />

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    createCatalogClient,
    type CatalogStatus,
  } from '../../lib/catalog/browser';
  import { priceText } from '../../lib/catalog/product-view';
  import {
    cartLineKey,
    cartQuantity,
    MAX_LINE_QUANTITY,
  } from '../../lib/domain/cart';
  import type { CatalogProduct } from '../../lib/domain/catalog';
  import type { QuoteLine } from '../../lib/domain/pricing';
  import {
    discardLine,
    emptyDraft,
    groupCartLines,
    quoteFor,
    reviewDraft,
    reviseQuantity,
    type CartDraft,
  } from '../../lib/cart/draft';
  import { productPath } from '../../lib/routes';
  import { cartStore } from '../../stores/cart';

  let { mode }: { mode: 'carrito' | 'cotizacion' } = $props();
  let draft = $state.raw<CartDraft>(emptyDraft);
  let persistence = $state<'loading' | 'disk' | 'memory'>('loading');
  let source = $state<CatalogStatus>('loading');
  let live = $state<ReadonlyMap<string, CatalogProduct>>(new Map());
  let version = $state(0);
  const copy = JSON.parse(
    document
      .querySelector('[data-order-copy]')
      ?.getAttribute('data-order-copy') || '{}',
  ) as Record<string, string | undefined>;
  let feedback = $state('');
  let confirmation: HTMLDialogElement;
  let keepProducts: HTMLButtonElement;
  let heading: HTMLHeadingElement;
  const prices = $derived(quoteFor(draft));
  const rows = $derived(
    new Map(prices.resolved.map((row) => [cartLineKey(row.line), row])),
  );
  const review = $derived(
    source === 'ready' && version > 0 ? reviewDraft(draft, live) : null,
  );
  const blockers = $derived(
    review?.changes.filter(({ type }) => type === 'stock') ?? [],
  );
  const changes = $derived(
    review?.changes.filter(({ type }) => type !== 'stock') ?? [],
  );
  const removed = $derived(
    changes.filter(({ type }) => type === 'unavailable').length,
  );
  const families = $derived(groupCartLines(draft.lines));

  onMount(() => {
    const repository = cartStore();
    const network = createCatalogClient(
      (document) => {
        version = document.version;
        live = new Map(document.products?.map((item) => [item.id, item]) ?? []);
      },
      (state) => {
        source = state;
      },
    );
    const refresh = () => {
      if (draft.lines.length && !document.hidden) void network.refresh();
    };
    const stop = repository.state.subscribe((value) => {
      draft = value.draft;
      persistence = value.persistence;
      refresh();
    });
    const events = new AbortController();
    const { signal } = events;
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh, { signal });
    window.addEventListener('online', refresh, { signal });
    document.addEventListener('visibilitychange', refresh, { signal });
    return () => {
      stop();
      events.abort();
      window.clearInterval(timer);
    };
  });

  function label(line: QuoteLine) {
    const found = rows.get(cartLineKey(line));
    const remote = live.get(line.productId);
    return (
      found?.variant?.name ||
      found?.product.name ||
      remote?.variants.find(({ id }) => id === line.variantId)?.name ||
      remote?.name ||
      line.productId.replaceAll('-', ' ')
    );
  }

  async function setQuantity(line: QuoteLine, input: HTMLInputElement) {
    const value = input.valueAsNumber;
    if (!Number.isInteger(value) || value < 1 || value > MAX_LINE_QUANTITY) {
      input.value = String(line.quantity);
      feedback = `Ingresa entre 1 y ${MAX_LINE_QUANTITY} unidades por línea.`;
      return;
    }
    if (value === line.quantity) return;
    const product = source === 'ready' ? live.get(line.productId) : undefined;
    if (
      source === 'ready' &&
      version > 0 &&
      !product &&
      value > line.quantity
    ) {
      input.value = String(line.quantity);
      feedback = 'Este producto ya no está disponible.';
      return;
    }
    const changed = await cartStore().apply((stored) =>
      reviseQuantity(stored, line, value, product),
    );
    if (!changed)
      input.value = String(
        cartStore()
          .state.get()
          .draft.lines.find((item) => cartLineKey(item) === cartLineKey(line))
          ?.quantity ?? line.quantity,
      );
    feedback = changed
      ? 'Cantidad actualizada.'
      : 'No se pudo cambiar la cantidad. Comprueba la disponibilidad.';
  }

  async function remove(line: QuoteLine) {
    await cartStore().apply((stored) => discardLine(stored, line));
    feedback = 'Producto quitado del carrito.';
    await tick();
    heading.focus();
  }

  async function clear() {
    confirmation.close();
    await cartStore().apply(() => emptyDraft);
    feedback = 'Carrito vacío.';
    await tick();
    heading.focus();
  }

  function askToClear() {
    confirmation.showModal();
    keepProducts.focus();
  }

  async function confirmChanges() {
    if (!review || !changes.length) return;
    const versionAtApproval = version;
    const selected = JSON.stringify(draft);
    const accepted = review.proposed;
    const changed = await cartStore().apply((stored) =>
      version === versionAtApproval &&
      source === 'ready' &&
      JSON.stringify(stored) === selected
        ? accepted
        : stored,
    );
    feedback = changed
      ? 'Cotización actualizada.'
      : 'El carrito o el catálogo cambió. Revisa el nuevo detalle.';
    await tick();
    heading.focus();
  }
</script>

<section class="cart-workspace" aria-labelledby="cart-heading">
  <h2 id="cart-heading" tabindex="-1" bind:this={heading}>
    {mode === 'carrito' ? 'Tus productos' : 'Resumen de productos'}
  </h2>
  <p role="status" class="cart-feedback">{feedback}</p>
  {#if persistence === 'loading'}
    <p>Cargando el carrito…</p>
  {:else}
    {#if persistence === 'memory'}<p class="cart-notice">
        El navegador no pudo guardar el carrito. Los cambios se conservan
        mientras esta página siga abierta.
      </p>{/if}
    {#if draft.lines.length === 0}
      <p>{copy['quote.emptyTitle'] || 'Tu carrito está vacío.'}</p>
      <p class="copy-note">{copy['quote.emptyBody']}</p>
      <a href="/catalogo/" class="store-button">Ver catálogo</a>
    {:else}
      {#if source === 'error' || source === 'offline'}<p class="cart-notice">
          Se muestran los precios guardados. El catálogo se verificará al
          recuperar la conexión.
        </p>{/if}
      {#if changes.length || blockers.length}
        <section class="cart-notice" aria-labelledby="changes-heading">
          <h3 id="changes-heading">
            {copy['quote.noticeTitle'] || 'Revisa los cambios del catálogo'}
          </h3>
          <p class="copy-note">{copy['quote.noticeBody']}</p>
          <ul>
            {#each review?.changes ?? [] as change (`${cartLineKey(change.line)}:${change.type}`)}
              <li>
                <strong>{label(change.line)}</strong>
                {#if change.type === 'unavailable'}<span>
                    · Ya no está disponible.
                  </span>
                {:else if change.type === 'stock'}<span>
                    · Revisa la cantidad disponible.
                  </span>
                {:else if change.type === 'restored'}<span>
                    · Precio actual {priceText(change.next!)} por unidad.
                  </span>
                {:else if change.previous === change.next}<span>
                    · Cambiaron los datos o las escalas.
                  </span>
                {:else}<span>
                    · {priceText(change.previous!)} → {priceText(change.next!)} por
                    unidad.
                  </span>{/if}
              </li>
            {/each}
          </ul>
          {#if changes.length}
            <button class="store-button" type="button" onclick={confirmChanges}>
              {removed
                ? `Quitar ${removed} ${removed === 1 ? 'línea no disponible' : 'líneas no disponibles'} y actualizar`
                : 'Aceptar precios y datos actuales'}
            </button>
          {/if}
        </section>
      {/if}
      <div class="cart-columns">
        <div>
          {#each families as [id, lines] (id)}
            <section
              class="cart-family"
              aria-label={rows.get(cartLineKey(lines[0]!))?.product.name ?? id}
            >
              <h3>
                <a href={productPath(id)}>
                  {rows.get(cartLineKey(lines[0]!))?.product.name ??
                    live.get(id)?.name ??
                    id.replaceAll('-', ' ')}
                </a>
              </h3>
              <ul>
                {#each lines as line (cartLineKey(line))}
                  {@const row = rows.get(cartLineKey(line))}
                  <li class="cart-line">
                    <div>
                      {#if line.variantId}<strong>{label(line)}</strong>{/if}
                      {#if line.customization}<p>{line.customization}</p>{/if}
                      {#if row}<p>
                          {priceText(row.unitPriceCents)} por unidad · {row.priceTierLabel}
                        </p>
                      {:else}<p>Precio por verificar</p>{/if}
                    </div>
                    <div class="cart-line-controls">
                      {#if mode === 'carrito'}
                        <label>
                          Cantidad <input
                            aria-label={`Cantidad de ${label(line)}${line.customization ? ` · ${line.customization}` : ''}`}
                            type="number"
                            min="1"
                            max={MAX_LINE_QUANTITY}
                            step="1"
                            value={line.quantity}
                            onchange={(event) =>
                              void setQuantity(line, event.currentTarget)}
                            onkeydown={(event) => {
                              if (event.key === 'Enter')
                                event.currentTarget.blur();
                            }}
                          />
                        </label>
                        <button
                          class="quick-chip"
                          type="button"
                          aria-label={`Quitar ${label(line)}${line.customization ? ` · ${line.customization}` : ''}`}
                          onclick={() => void remove(line)}
                        >
                          Quitar
                        </button>
                      {:else}<p>
                          {line.quantity}
                          {line.quantity === 1 ? 'unidad' : 'unidades'}
                        </p>{/if}
                      {#if row}<strong>{priceText(row.totalCents)}</strong>{/if}
                    </div>
                  </li>
                {/each}
              </ul>
            </section>
          {/each}
          {#if mode === 'carrito'}<button
              class="quick-chip"
              type="button"
              onclick={askToClear}
            >
              Vaciar carrito
            </button>{/if}
        </div>
        <aside class="cart-total" aria-label="Totales de la cotización">
          <p>
            {cartQuantity(draft.lines)}
            {cartQuantity(draft.lines) === 1 ? 'unidad' : 'unidades'}
          </p>
          <p>
            <strong>Total estimado</strong>
            <span data-cart-total>
              {prices.total === null
                ? 'Por verificar'
                : priceText(prices.total)}
            </span>
          </p>
          <p class="copy-note">{copy['quote.priceNote']}</p>
          {#if mode === 'carrito'}<a href="/cotizacion/" class="store-button">
              Ver cotización
            </a>
          {:else}
            <a href="/carrito/">Editar carrito</a>
            {#if source === 'ready' && version > 0 && !changes.length && !blockers.length && prices.total !== null}<a
                href="/coordinar/"
                class="store-button"
              >
                Coordinar entrega
              </a>{/if}
          {/if}
        </aside>
      </div>
    {/if}
  {/if}
  <dialog
    bind:this={confirmation}
    class="cart-dialog"
    aria-labelledby="clear-heading"
  >
    <h3 id="clear-heading">¿Vaciar el carrito?</h3>
    <p>Se quitarán todos los productos de esta cotización.</p>
    <div class="cart-dialog-actions">
      <button
        class="quick-chip"
        type="button"
        bind:this={keepProducts}
        onclick={() => confirmation.close()}
      >
        Conservar productos
      </button>
      <button class="store-button" type="button" onclick={() => void clear()}>
        Vaciar carrito
      </button>
    </div>
  </dialog>
</section>

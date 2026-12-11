<svelte:options runes={true} />

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Snippet } from 'svelte';
  import {
    createCatalogClient,
    type CatalogStatus,
  } from '../../lib/catalog/browser';
  import { priceText } from '../../lib/catalog/product-view';
  import { cartLineKey, MAX_LINE_QUANTITY } from '../../lib/domain/cart';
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

  let { mode, steps }: { mode: 'carrito' | 'cotizacion'; steps?: Snippet } =
    $props();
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

  function changeExplanation(change: (typeof changes)[number]) {
    if (change.type === 'unavailable') return 'Ya no está disponible.';
    if (change.type === 'stock') return 'Revisa la cantidad disponible.';
    if (change.type === 'restored')
      return `Precio actual ${priceText(change.next!)} por unidad.`;
    if (change.previous === change.next)
      return 'Cambiaron los datos o las escalas.';
    return `${priceText(change.previous!)} → ${priceText(change.next!)} por unidad.`;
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

  function changeBy(
    line: QuoteLine,
    button: HTMLButtonElement,
    difference: number,
  ) {
    const input = button.parentElement!.querySelector('input')!;
    input.valueAsNumber = line.quantity + difference;
    void setQuantity(line, input);
  }

  async function remove(line: QuoteLine) {
    await cartStore().apply((stored) => discardLine(stored, line));
    feedback = 'Producto quitado del carrito.';
    await tick();
    heading.focus();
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
      <a href="/catalogo/" class="store-button cart-explore">
        Explorar catálogo
      </a>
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
                <span>· {changeExplanation(change)}</span>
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
        {#if mode === 'carrito'}
          <p class="cart-count">
            {draft.lines.length}
            {draft.lines.length === 1 ? 'producto' : 'productos'}
          </p>
        {/if}
        <div class="cart-order">
          <p class="cart-order-title" aria-hidden="true">Tu pedido</p>
          {#each families as [id, lines] (id)}
            <section
              class="cart-family"
              aria-label={rows.get(cartLineKey(lines[0]!))?.product.name ?? id}
            >
              <ul>
                {#each lines as line (cartLineKey(line))}
                  {@const row = rows.get(cartLineKey(line))}
                  {@const liveProduct = live.get(id)}
                  {@const lineLabel =
                    label(line) +
                    (line.customization ? ` · ${line.customization}` : '')}
                  {@const href =
                    productPath(id) +
                    (line.variantId
                      ? `?opcion=${encodeURIComponent(line.variantId)}`
                      : '')}
                  {@const thumbnail =
                    liveProduct?.variants.find(
                      ({ id }) => id === line.variantId,
                    )?.thumbnailUrl ?? liveProduct?.thumbnailUrl}
                  <li class="cart-line">
                    <div class="cart-photo">
                      {#if thumbnail}<img
                          src={thumbnail}
                          width="52"
                          height="52"
                          alt=""
                          loading="lazy"
                        />{/if}
                    </div>
                    <div class="cart-line-copy">
                      <a {href}>
                        {row?.displayName ?? label(line)}
                      </a>
                      {#if line.customization}<p>{line.customization}</p>{/if}
                      {#if row}<p>
                          {priceText(row.unitPriceCents)} por {row.product.unitLabel.toLowerCase()}
                        </p>
                      {:else}<p>Precio por verificar</p>{/if}
                      {#if mode === 'carrito'}
                        <div class="cart-quantity">
                          <button
                            type="button"
                            aria-label="Restar una unidad"
                            disabled={line.quantity <= 1}
                            onclick={(event) =>
                              changeBy(line, event.currentTarget, -1)}
                          >
                            −
                          </button>
                          <input
                            aria-label={`Cantidad de ${lineLabel}`}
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
                          <button
                            type="button"
                            aria-label="Sumar una unidad"
                            disabled={line.quantity >= MAX_LINE_QUANTITY}
                            onclick={(event) =>
                              changeBy(line, event.currentTarget, 1)}
                          >
                            +
                          </button>
                        </div>
                      {:else}
                        <p>
                          {line.quantity}
                          {line.quantity === 1 ? 'unidad' : 'unidades'}
                        </p>
                      {/if}
                    </div>
                    <div class="cart-line-end">
                      {#if row}<strong>{priceText(row.totalCents)}</strong>{/if}
                      {#if mode === 'carrito'}
                        <button
                          class="cart-remove"
                          type="button"
                          aria-label={`Quitar ${lineLabel}`}
                          onclick={() => void remove(line)}
                        ></button>
                      {/if}
                    </div>
                  </li>
                {/each}
              </ul>
            </section>
          {/each}
          <p class="cart-subtotal">
            <span>Subtotal</span>
            <strong data-cart-total>
              {prices.total === null
                ? 'Por verificar'
                : priceText(prices.total)}
            </strong>
          </p>
        </div>
        <aside class="cart-total" aria-label="Siguiente paso de la cotización">
          {@render steps?.()}
          {#if source === 'ready' && version > 0 && !changes.length && !blockers.length && prices.total !== null}
            <a href="/coordinar/" class="store-button">
              {mode === 'carrito'
                ? 'Continuar con la cotización'
                : 'Coordinar entrega'}
            </a>
          {:else if mode === 'carrito'}
            <button type="button" class="store-button" disabled>
              Continuar con la cotización
            </button>
          {/if}
          <a
            class="cart-browse"
            href={mode === 'carrito' ? '/catalogo/' : '/carrito/'}
          >
            {mode === 'carrito' ? 'Agregar más productos' : 'Editar carrito'}
          </a>
        </aside>
      </div>
    {/if}
  {/if}
</section>

<svelte:options runes={true} />

<script lang="ts">
  import { untrack } from 'svelte';
  import type { ReadableAtom } from 'nanostores';
  import type { CatalogProduct } from '../../lib/domain/catalog';
  import { MAX_LINE_QUANTITY } from '../../lib/domain/cart';
  import { sanitizeText } from '../../lib/domain/validation';
  import { variantDisplayName } from '../../lib/domain/search';
  import { priceText, productView } from '../../lib/catalog/product-view';
  import { contactUrl } from '../../lib/routes';
  import type { QuoteLine } from '../../lib/domain/pricing';

  interface Props {
    model: ReadableAtom<CatalogProduct>;
    initialOption: string | null;
    select: (option: string | null) => void;
    add?: (line: Omit<QuoteLine, 'productId'>) => Promise<string>;
  }
  let { model, initialOption, select, add }: Props = $props();
  let initial = $derived($model);
  let option = $state(untrack(() => initialOption));
  let quantity = $state<number | undefined>(1);
  let customization = $state('');
  let adding = $state(false);
  let added = $state('');
  let units = $derived(
    Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.trunc(quantity ?? 1))),
  );
  let view = $derived(productView(initial, option, units));
  let note = $derived(
    sanitizeText(customization, { maxLength: 160, neutralizeFormula: false }),
  );
  let whatsapp = $derived(
    `${contactUrl}?text=${encodeURIComponent(`Hola, quisiera consultar por ${view.label}${view.sku ? ` (${view.sku})` : ''}. Cantidad: ${units}.${note ? ` Personalización: ${note}` : ''}`)}`,
  );
  const stockLabels = {
    in_stock: 'Disponible',
    low_stock: 'Pocas unidades',
    out_of_stock: 'Agotado',
    made_to_order: 'A pedido',
    check_availability: 'Consultar disponibilidad',
  };

  async function addCurrent(quote = false) {
    if (!add || adding) return;
    adding = true;
    try {
      added = await add({
        variantId: view.variant?.id ?? null,
        quantity: units,
        customization: note,
      });
      if (quote && added === 'Añadido al carrito.')
        location.assign('/carrito/');
    } catch {
      added = 'El carrito no pudo actualizarse. Intenta nuevamente.';
    } finally {
      adding = false;
    }
  }
</script>

<p aria-live="polite" class="current-price">
  <strong>{priceText(view.cents)}</strong> <span>por {initial.unitLabel}</span>
  {#if units > 1}<span class="visually-hidden">
      Total {priceText(view.total)}
    </span>{/if}
</p>
{#if view.stockStatus}<p class="product-stock">
    <span aria-hidden="true">✓</span>
    {stockLabels[view.stockStatus]}{view.stock !== null &&
    view.stock !== undefined &&
    view.stockStatus !== 'out_of_stock'
      ? ` · ${view.stock}`
      : ''}
  </p>{/if}
{#if view.tiers.length}
  <div class="product-tier-card">
    <strong aria-hidden="true">Ahorra por mayor</strong>
    <table class="product-tiers">
      <caption class="visually-hidden">Precios por volumen</caption>
      <thead class="visually-hidden">
        <tr><th scope="col">Desde</th><th scope="col">Precio unitario</th></tr>
      </thead>
      <tbody>
        {#each view.tiers as tier (tier.minQuantity)}
          <tr>
            <td>{tier.minQuantity} {initial.unitLabel}:</td><td>
              {priceText(tier.unitPriceCents)} c/u
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
{#if !view.available}<p role="status">
    Consulta disponibilidad para esta cantidad.
  </p>{/if}
{#if initial.category === 'personalized_gifts' || initial.category === 'bouquets'}
  <label for="personalizar-producto">Personalización (opcional)</label>
  <textarea
    id="personalizar-producto"
    maxlength="160"
    rows="2"
    bind:value={customization}></textarea>
{/if}
<div class="product-buy-row">
  <label class="visually-hidden" for="cantidad-producto">Cantidad</label>
  <div class="product-quantity">
    <button
      type="button"
      aria-label="Restar una unidad"
      disabled={units <= 1}
      onclick={() => {
        quantity = units - 1;
      }}
    >
      −
    </button>
    <input
      id="cantidad-producto"
      type="number"
      min="1"
      max={MAX_LINE_QUANTITY}
      step="1"
      bind:value={quantity}
      onblur={() => {
        quantity = units;
      }}
    />
    <button
      type="button"
      aria-label="Sumar una unidad"
      disabled={units >= MAX_LINE_QUANTITY}
      onclick={() => {
        quantity = units + 1;
      }}
    >
      +
    </button>
  </div>
  {#if add}
    <button
      class="product-buy-now"
      type="button"
      disabled={!view.available || adding}
      onclick={() => addCurrent(true)}
    >
      Cotizar ahora
    </button>
  {/if}
</div>
{#if add}
  <button
    class="store-button product-add"
    type="button"
    aria-label="Añadir al carrito"
    disabled={!view.available || adding}
    onclick={() => addCurrent()}
  >
    Añadir al carrito · {priceText(view.total)}
  </button>
  <p class="cart-add-status" role="status">{added}</p>
  {#if added.startsWith('Añadido')}<a href="/carrito/">Ir al carrito</a>{/if}
{/if}
{#if initial.variants.length}
  <label for="opcion-producto">Variante</label>
  <select
    id="opcion-producto"
    value={view.variant?.id}
    onchange={(event) => {
      option = event.currentTarget.value;
      select(option);
    }}
  >
    {#each initial.variants as variant (variant.id)}
      {#if variant.isActive}<option value={variant.id}>
          {variantDisplayName(variant)}
        </option>{/if}
    {/each}
  </select>
{/if}
{#if view.sku}<p class="product-sku">SKU {view.sku}</p>{/if}
<a class="product-contact" href={whatsapp}>Consultar por WhatsApp</a>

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
{#if view.sku}<p>SKU {view.sku}</p>{/if}
{#if view.stockStatus}<p>
    {stockLabels[view.stockStatus]}{view.stock !== null &&
    view.stock !== undefined &&
    view.stockStatus !== 'out_of_stock'
      ? ` · ${view.stock}`
      : ''}
  </p>{/if}
<label for="cantidad-producto">Cantidad</label>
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
{#if initial.category === 'personalized_gifts' || initial.category === 'bouquets'}
  <label for="personalizar-producto">Personalización (opcional)</label>
  <textarea
    id="personalizar-producto"
    maxlength="160"
    rows="2"
    bind:value={customization}></textarea>
{/if}
<p aria-live="polite" class="current-price">
  <strong>{priceText(view.cents)}</strong> · Por {initial.unitLabel}
  {#if units > 1}<br />Total {priceText(view.total)}{/if}
</p>
{#if view.tiers.length}
  <table class="product-tiers">
    <caption>Precios por volumen</caption>
    <thead>
      <tr><th scope="col">Desde</th><th scope="col">Precio unitario</th></tr>
    </thead>
    <tbody>
      {#each view.tiers as tier (tier.minQuantity)}
        <tr>
          <td>{tier.minQuantity}{tier.label ? ` · ${tier.label}` : ''}</td><td>
            {priceText(tier.unitPriceCents)}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}
{#if !view.available}<p role="status">
    Consulta disponibilidad para esta cantidad.
  </p>{/if}
{#if add}
  <div class="product-buy-actions">
    <button
      class="product-buy-now"
      type="button"
      disabled={!view.available || adding}
      onclick={() => addCurrent(true)}
    >
      Cotizar ahora
    </button>
    <button
      class="store-button"
      type="button"
      disabled={!view.available || adding}
      onclick={() => addCurrent()}
    >
      Añadir al carrito
    </button>
  </div>
  <p class="cart-add-status" role="status">{added}</p>
  {#if added.startsWith('Añadido')}<a href="/carrito/">Ir al carrito</a>{/if}
{/if}
<a class="product-contact" href={whatsapp}>Consultar por WhatsApp</a>

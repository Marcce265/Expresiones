import type { CatalogProduct } from '../domain/catalog';
import { canRequest, unitPriceFor } from '../domain/pricing';
import { variantDisplayName } from '../domain/search';

export function productView(
  product: CatalogProduct,
  requested: string | null,
  quantity = 1,
) {
  const variant =
    product.variants.find(
      (option) => option.isActive && option.id === requested,
    ) ??
    product.variants.find((option) => option.isActive) ??
    null;
  const cents = unitPriceFor(product, quantity, variant?.id ?? null);
  return {
    variant,
    cents,
    total: cents * quantity,
    photo:
      variant?.imageUrl ??
      variant?.thumbnailUrl ??
      product.imageUrl ??
      product.thumbnailUrl,
    preview: variant?.thumbnailUrl ?? product.thumbnailUrl,
    label: variant ? variantDisplayName(variant) : product.name,
    available: canRequest(product, quantity, variant?.id ?? null),
    tiers: variant?.priceTiers.length ? variant.priceTiers : product.priceTiers,
    sku: variant?.sku ?? product.sku,
    stock: variant?.stock ?? product.stock,
    stockStatus: variant?.stockStatus ?? product.stockStatus,
  };
}

export function priceText(cents: number) {
  return `S/ ${(cents / 100).toFixed(2)}`;
}

export function productJson(product: CatalogProduct | null) {
  return JSON.stringify(product).replaceAll('<', '\\u003c');
}

export function productRenderKey(
  product: CatalogProduct,
  option: string | null,
) {
  const view = productView(product, option);
  const input = JSON.stringify([
    product.id,
    view.variant?.id,
    view.photo,
    view.cents,
    view.label,
  ]);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) {
    hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16);
}

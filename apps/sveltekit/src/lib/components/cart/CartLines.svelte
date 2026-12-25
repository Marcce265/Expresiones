<script lang="ts">
	import Contar from '#lib/components/Contar.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import { productLook } from '#lib/components/productLook.ts';
	import QuantityInput from '#lib/components/QuantityInput.svelte';
	import Trazo from '#lib/components/Trazo.svelte';
	import { bulkGoal, bulkGroup } from '#lib/cart/bulk.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { fullPriceCents } from '#lib/catalog/bulk-savings.ts';
	import { lineUnitWord } from '#lib/catalog/sale-unit.ts';
	import { nombre } from '#lib/catalog/texto.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { tileHref } from '#lib/catalog/view.ts';
	import { pastelPhoto } from '#lib/catalog/pastel.ts';
	import { familyCoverImage, formatSoles, productImageCropBottom, productImageFit } from '#lib/catalog/visual.ts';
	import { cartLineKey, MAX_LINE_QUANTITY } from '#lib/domain/cart.ts';
	import { canRequest, groupQuoteLines, usesPresentations, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';
	import { variantDisplayName } from '#lib/domain/search.ts';
	import { acomoda, calmado } from '#lib/ui/motion.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	interface Props {
		resolved: readonly ResolvedQuoteLine[];
		productsById: ReadonlyMap<string, CatalogProduct>;
	}
	let { resolved, productsById }: Props = $props();

	// Los colores de un mismo producto van juntos: comparten precio y meta de descuento.
	const lines = $derived(groupQuoteLines(resolved).flat());
	const rows = $derived(
		lines.map((line, index) => {
			const product = productsById.get(line.product.id)!;
			const variant = product.variants.find((item) => item.id === line.variant?.id) ?? null;
			const packed = usesPresentations(product);
			const group = bulkGroup(line);
			const lastOfGroup = !lines.slice(index + 1).some((item) => bulkGroup(item) === group);
			return {
				key: cartLineKey(line.line),
				line,
				product,
				variant,
				title: nombre(line.product.name),
				option: [variant ? nombre(variantDisplayName(variant)) : '', packed ? nombre(line.product.unitLabel) : ''].filter(Boolean).join(', '),
				unit: lineUnitWord(product, line.line.variantId, packed ? 'paquete' : line.product.unitLabel.toLowerCase()),
				baseCents: fullPriceCents(product, line.line.variantId),
				goal: lastOfGroup ? bulkGoal(line) : null
			};
		})
	);

	function change(line: ResolvedQuoteLine, quantity: number): void {
		const next = Math.min(MAX_LINE_QUANTITY, quantity);
		if (next > line.line.quantity && !canRequest(line.product, next, line.line.variantId)) {
			notices.show('No hay tantas unidades disponibles.', { tone: 'info' });
			return;
		}
		cartStore.setQuantity(line.line, line.product, next);
	}
	function leave(_: Element) {
		return calmado()
			? { duration: 100, css: (t: number) => `opacity:${t}` }
			: { duration: 170, css: (t: number, u: number) => `opacity:${t};transform:translateX(${u * 30}px)` };
	}

	/** Cuando el precio unitario baja, se ilumina un momento. */
	function drops(node: HTMLElement, cents: number) {
		let before = cents;
		return {
			update(now: number) {
				if (now < before) {
					node.animate([{ backgroundColor: 'transparent' }, { backgroundColor: '#fbe3a3', offset: 0.15 }, { backgroundColor: '#fbe3a3', offset: 0.55 }, { backgroundColor: 'transparent' }], {
						duration: 1100,
						easing: 'ease'
					});
				}
				before = now;
			}
		};
	}
</script>

<ul data-testid="cart-lines">
	{#each rows as row (row.key)}
		{@const { line, product, variant } = row}
		{@const cheaper = line.unitPriceCents < row.baseCents}
		<li data-testid="cart-line" animate:acomoda out:leave>
			<a class="foto" href={tileHref({ product, variant })} tabindex="-1" aria-hidden="true">
				<ProductVisual
					src={variant?.thumbUrl ?? variant?.detailUrl ?? pastelPhoto(product, 480) ?? familyCoverImage(product)}
					label=""
					fit={productImageFit(product, variant)}
					cropBottom={productImageCropBottom(product, variant)}
					colorHex={variant?.colorHex ?? null}
					category={product.category}
					look={productLook(product)}
				/>
			</a>
			<div class="que">
				<h3><a href={tileHref({ product, variant })}>{row.title}</a></h3>
				{#if row.option}<small>{row.option}</small>{/if}
				{#if line.line.customization.trim() !== ''}<small>{line.line.customization.trim()}</small>{/if}
				<small class="num" data-testid="line-unit-price">
					<span use:drops={line.unitPriceCents}>{#if cheaper}<s aria-label={`Antes ${formatSoles(row.baseCents)}`}>{formatSoles(row.baseCents)}</s>{' '}{/if}<span class={[cheaper && 'baja']}>{formatSoles(line.unitPriceCents)}</span> por {row.unit}</span>
					{#if cheaper}<em>−{Math.round((1 - line.unitPriceCents / row.baseCents) * 100)}%</em>{/if}
				</small>
			</div>
			<Contar cents={line.totalCents} class="t" data-testid="line-total" />
			<QuantityInput
				compact
				value={line.line.quantity}
				label={`Cantidad de ${row.title}${row.option ? `, ${row.option}` : ''}`}
				onChange={(value) => change(line, value)}
				onDecrease={() => (line.line.quantity > 1 ? change(line, line.line.quantity - 1) : cartStore.remove(line.line))}
				onIncrease={line.line.quantity < MAX_LINE_QUANTITY && canRequest(line.product, line.line.quantity + 1, line.line.variantId)
					? () => change(line, line.line.quantity + 1)
					: null}
			/>
			<button type="button" class="quita" aria-label={`Quitar ${row.title}${row.option ? `, ${row.option}` : ''}`} title="Quitar" onclick={() => cartStore.remove(line.line)}>
				<Trazo name="x" size={20} />
			</button>
			{#if row.goal}<div class="meta"><Meta goal={row.goal} /></div>{/if}
		</li>
	{/each}
</ul>

<style>
	li {
		display: grid;
		grid-template-columns: 76px minmax(0, 1fr) auto;
		gap: 4px 14px;
		padding: 18px 0;
		border-bottom: 1px solid var(--linea);
		background: var(--marfil);
	}
	.foto {
		position: relative;
		grid-row: 1 / 3;
		width: 76px;
		height: 76px;
		overflow: hidden;
		border-radius: 18px;
	}
	h3 {
		font-size: 17px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		font-size: 15px;
		line-height: 1.45;
		color: var(--suave);
	}
	small s,
	.baja {
		white-space: nowrap;
	}
	.baja {
		font-weight: 800;
		color: var(--vino);
	}
	em {
		display: inline-block;
		padding: 0 9px;
		border-radius: 999px;
		font-weight: 700;
		background: var(--rebajafondo);
		color: var(--rebaja);
		font-style: normal;
		white-space: nowrap;
	}
	li > :global(.t) {
		font: 650 19px/1.3 var(--font-display);
		text-align: right;
	}
	li > :global(.pasos) {
		grid-column: 2;
		margin-top: 6px;
	}
	.quita {
		display: grid;
		place-items: center;
		align-self: end;
		justify-self: end;
		width: 44px;
		height: 44px;
		margin-right: -12px;
		color: var(--suave);
	}
	.meta {
		grid-column: 1 / -1;
		margin-top: 8px;
	}
	@media (hover: hover) {
		h3 a:hover {
			text-decoration: underline;
			text-underline-offset: 4px;
		}
		.quita:hover {
			color: var(--vino);
		}
	}
</style>

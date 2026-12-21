<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ProductVisual from '#lib/components/ProductVisual.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import LeafletMap from '#lib/components/checkout/LeafletMap.svelte';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, normalizedWhatsappNumber, settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { lineUnitWord } from '#lib/catalog/sale-unit.ts';
	import type { CatalogProduct, CatalogVariant } from '#lib/catalog/types.ts';
	import { productImageCropBottom, productImageFit, formatSoles } from '#lib/catalog/visual.ts';
	import { draftToDetails } from '#lib/checkout/draft.ts';
	import { formatLongDate } from '#lib/checkout/schedule.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { deliveryLabel, quoteMessage, whatsappQuoteUrl } from '#lib/domain/quote.ts';
	import { supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
	import {
		buildQuotePayload,
		QUOTE_NOT_SAVED,
		quoteSignature,
		readSavedQuote,
		submitQuote,
		writeSavedQuote,
		type SavedQuote
	} from '#lib/quote/submit.ts';
	import {
		groupQuoteLines,
		quoteAmounts,
		resolveQuoteLines,
		sharesQuoteUnitPrice,
		type ResolvedQuoteLine
	} from '#lib/domain/pricing.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	let ready = $state(false);
	let sending = $state(false);
	let saved = $state<SavedQuote | null>(null);

	function session(): Storage | null {
		try {
			return window.sessionStorage;
		} catch {
			return null;
		}
	}

	onMount(() => {
		cartStore.start();
		checkoutStore.start();
		saved = readSavedQuote(session());
		ready = true;
	});

	const catalog = $derived(catalogStore.catalog);
	const settings = $derived(catalog?.settings ?? emptySettings);
	const draft = $derived(checkoutStore.draft);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const lines = $derived<ResolvedQuoteLine[]>(resolveQuoteLines(cartStore.lines, productsById));
	const families = $derived(groupQuoteLines(lines));
	const details = $derived(draftToDetails(draft));
	const amounts = $derived(quoteAmounts(lines, draft.deliveryMethod));
	const payload = $derived(buildQuotePayload(lines.map((item) => item.line), details));
	const signature = $derived(quoteSignature(payload));
	// El código solo existe cuando la base ya guardó esta misma cotización (mismo carrito y mismos datos).
	const code = $derived(saved !== null && saved.signature === signature ? saved.code : null);
	const heading = $derived(code ? `Resumen de cotización - ${code}` : 'Resumen de cotización');
	// La vista previa omite el encabezado (primera línea y el espacio que le sigue).
	const preview = $derived(quoteMessage(code ?? '', lines, details, code ?? undefined).split('\n').slice(2).join('\n'));
	const shalom = $derived(draft.deliveryMethod === 'shalom');
	const hasAgency = $derived(shalom && draft.shalomAgencyId !== '');

	// Sin cotización o sin datos enviados no hay nada que revisar.
	$effect(() => {
		if (!ready || !cartStore.ready || !checkoutStore.ready) return;
		if (cartStore.lines.length === 0 && (catalog !== null || catalogStore.status === 'error')) {
			void goto('/carrito', { replaceState: true });
		} else if (draft.name === '' || draft.termsAcceptedAt === null) {
			void goto('/coordinar', { replaceState: true });
		}
	});

	function unitPriceText(line: ResolvedQuoteLine): string {
		const unit = lineUnitWord(productsById.get(line.product.id), line.line.variantId, line.product.unitLabel.toLowerCase());
		const tier = line.appliedPriceTierLabel?.toLowerCase();
		const price = `${formatSoles(line.unitPriceCents)} por ${unit}`;
		return tier ? `${price} · ${tier}` : price;
	}
	function visualOf(line: ResolvedQuoteLine): { product: CatalogProduct | null; variant: CatalogVariant | null } {
		const product = productsById.get(line.product.id) ?? null;
		const variant = product?.variants.find((item) => item.id === line.variant?.id) ?? null;
		return { product, variant };
	}
	function image(line: ResolvedQuoteLine): string | null {
		const { product, variant } = visualOf(line);
		return variant?.thumbUrl ?? variant?.detailUrl ?? product?.thumbUrl ?? product?.detailUrl ?? null;
	}

	const fail = (message: string): void => notices.show(message, { tone: 'error' });

	/**
	 * `onSendWhatsapp`: guarda la cotización en la base (que recalcula los precios), y solo entonces abre
	 * WhatsApp con el código que devolvió. La ventana se abre en el clic para que el celular no la bloquee.
	 */
	async function send(): Promise<void> {
		if (sending) return;
		sending = true;
		// Se abre ya, de forma síncrona con el clic; si el navegador la bloquea, se usa la misma pestaña al final.
		let win: Window | null = null;
		try {
			win = window.open('', '_blank');
			if (win !== null) win.opener = null;
		} catch {
			win = null;
		}
		const closeWindow = (): void => {
			try {
				win?.close();
			} catch {
				// Ya cerrada.
			}
		};
		try {
			const previous = saved !== null && saved.signature === signature && saved.totals.totalCents === amounts.totalCents ? saved : null;
			let serverCode = previous?.code ?? null;
			if (serverCode === null) {
				const result = await submitQuote(payload, { url: supabaseUrl, key: supabasePublishableKey });
				if (!result.ok) {
					closeWindow();
					fail(result.message);
					return;
				}
				if (result.totals.totalCents !== amounts.totalCents) {
					closeWindow();
					fail('Los precios se actualizaron. Revisa tu carrito antes de enviar.');
					void catalogStore.reload();
					return;
				}
				serverCode = result.code;
				saved = { signature, code: result.code, totals: result.totals };
				writeSavedQuote(session(), saved);
			}
			const url = whatsappQuoteUrl(normalizedWhatsappNumber(settings), quoteMessage(serverCode, lines, details, serverCode));
			if (url === null) {
				closeWindow();
				fail('No pudimos abrir WhatsApp. Inténtalo nuevamente.');
				return;
			}
			checkoutStore.recordQuoteSent(lines.map((item) => ({ productSlug: item.product.id, quantity: item.line.quantity })));
			if (win !== null) win.location.href = url;
			else window.location.href = url;
		} catch {
			closeWindow();
			fail(QUOTE_NOT_SAVED);
		} finally {
			sending = false;
		}
	}

	let width = $state(0);
	const wide = $derived(width >= 980);
	const answers = $derived(
		Object.entries(draft.customFields).filter(
			([label, value]) =>
				value.trim() !== '' &&
				!['nombre', 'nombres', 'apellido', 'apellidos', 'nombre completo', 'nombres y apellidos'].includes(label.trim().toLowerCase())
		)
	);
</script>

<svelte:head>
	<title>Revisión · Expresiones</title>
</svelte:head>

{#snippet row(icon: 'person_outline_rounded' | 'phone_outlined' | 'storefront_outlined' | 'local_shipping_outlined' | 'location_on_outlined' | 'calendar_today_outlined' | 'assignment_outlined', label: string)}
	<div class="flex items-start">
		<Icon name={icon} size={20} class="text-rose/70" />
		<p class="ml-[10px] min-w-0 flex-1 text-[12px] leading-[1.5] whitespace-pre-line">{label}</p>
	</div>
{/snippet}

<div class="mx-auto w-full max-w-storefront px-5 pt-3 pb-12" data-testid="review" data-clarity-mask="true">
	<Breadcrumb
		items={[{ label: 'Carrito', href: '/carrito' }, { label: 'Datos', href: '/coordinar' }, { label: 'Revisión' }]}
		onBack={() => goBack('/coordinar')}
	/>
	{#if ready && catalog && lines.length > 0 && draft.name !== ''}
		<div class="mt-6" bind:clientWidth={width}>
			<div class={['flex gap-[18px]', wide ? 'flex-row items-start gap-7' : 'flex-col']}>
				<div class={wide ? 'min-w-0 flex-[7_1_0%]' : ''}>
					<section class="surface-relief rounded-[22px] p-[18px]" data-testid="review-summary">
						<h2 class="text-[14px] leading-[1.32] font-semibold">Productos y subtotal</h2>
						<div class="mt-1">
							{#each families as family (`${family[0]!.product.id}:${family[0]!.product.unitLabel}`)}
								{@const first = family[0]!}
								{@const grouped = family.length > 1}
								{@const shared = grouped && sharesQuoteUnitPrice(family)}
								<div>
									{#if grouped}
										<p class="mt-[10px] text-[12px] font-semibold">{first.product.name}</p>
										{#if shared}<p class="text-body-sm text-muted">{unitPriceText(first)}</p>{/if}
										<div class="h-1"></div>
									{/if}
									{#each family as item (item.line.productId + '::' + (item.line.variantId ?? '') + '::' + item.line.customization)}
										{@const visual = visualOf(item)}
										<div class="flex items-start py-2" data-testid="review-line">
											<div class="relative h-10 w-10 shrink-0 overflow-hidden rounded-[10px]">
												<ProductVisual
													src={image(item)}
													label={item.displayName}
													fit={visual.product ? productImageFit(visual.product, visual.variant) : 'cover'}
													cropBottom={visual.product ? productImageCropBottom(visual.product, visual.variant) : 0}
													colorHex={visual.variant?.colorHex ?? null}
													category={visual.product?.category}
												/>
											</div>
											<div class="mx-2 min-w-0 flex-1">
												<p class="text-[12px] leading-[1.24] font-semibold">
													{grouped ? ((item.variant as { name: string } | null)?.name ?? 'Presentación estándar') : item.displayName}
												</p>
												{#if !shared}<p class="mt-[3px] text-body-sm text-muted">{unitPriceText(item)}</p>{/if}
												{#if item.line.customization.trim() !== ''}
													<p class="text-body-sm text-muted">{item.line.customization.trim()}</p>
												{/if}
												<p class="mt-1 text-body-sm text-muted">Cantidad: {item.line.quantity}</p>
											</div>
											<p class="font-display text-[12px] leading-[1.2] font-semibold">{formatSoles(item.totalCents)}</p>
										</div>
										<hr class="h-px border-0 bg-[#e6d8cf]" />
									{/each}
								</div>
							{/each}
						</div>
						<div class="mt-2">
							<div class="flex items-center py-[3px]">
								<span class="flex-1 text-[12px] font-semibold">Subtotal de productos</span>
								<span class="text-body-sm" data-testid="review-subtotal">{formatSoles(amounts.subtotalCents)}</span>
							</div>
							<div class="flex items-center py-[3px]">
								<span class="flex-1 text-body-sm">{shalom ? 'Transporte y embalaje' : 'Entrega'}</span>
								<span class="text-body-sm" data-testid="review-transport">{shalom ? formatSoles(amounts.transportAndPackingCents) : 'Recojo gratis'}</span>
							</div>
							<hr class="my-[6px] h-px border-0 bg-[#e6d8cf]" />
							<div class="flex items-center py-[3px]">
								<span class="flex-1 text-[12px] font-semibold">Total</span>
								<span class="font-display text-[14px] leading-[1.2] font-semibold" data-testid="review-total">{formatSoles(amounts.totalCents)}</span>
							</div>
						</div>
					</section>

					<section class="surface-relief mt-[14px] rounded-[22px] p-[22px]" data-testid="review-coordination">
						<div class="flex items-center">
							<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-soft text-rose-deep"><Icon name="person_pin_circle_outlined" size={22} /></span>
							<div class="ml-3 min-w-0">
								<h2 class="text-[14px] leading-[1.32] font-semibold">{settingsText(settings, StorefrontText.reviewContactTitle)}</h2>
								<p class="text-body-sm text-muted">{settingsText(settings, StorefrontText.reviewContactBody)}</p>
							</div>
						</div>
						<hr class="my-[18px] h-px border-0 bg-[#e6d8cf]" />
						<div class="flex flex-col gap-3">
							{@render row('person_outline_rounded', `Nombres y apellidos: ${draft.name}`)}
							{@render row('phone_outlined', draft.phone)}
							{@render row(shalom ? 'local_shipping_outlined' : 'storefront_outlined', deliveryLabel(details))}
							{#if hasAgency}
								{@render row('location_on_outlined', `${draft.shalomAgencyName} · ${draft.shalomAgencyLocality}\n${draft.shalomAgencyAddress}`)}
								{#if draft.shalomAgencyLatitude !== null && draft.shalomAgencyLongitude !== null}
									<div class="mt-1">
										<LeafletMap
											mode="shalom"
											height={250}
											selected={{
												id: draft.shalomAgencyId,
												name: draft.shalomAgencyName,
												locality: draft.shalomAgencyLocality,
												latitude: draft.shalomAgencyLatitude,
												longitude: draft.shalomAgencyLongitude
											}}
										/>
									</div>
								{/if}
							{/if}
							{@render row(
								'calendar_today_outlined',
								draft.desiredDate === null ? 'Fecha deseada: no registrada' : `Fecha deseada: ${formatLongDate(draft.desiredDate)}`
							)}
							{#each answers as [label, value] (label)}
								{@render row('assignment_outlined', `${label}: ${value.trim()}`)}
							{/each}
						</div>
						{#if draft.note.trim() !== ''}
							<hr class="my-4 h-px border-0 bg-[#e6d8cf]" />
							<p class="text-label-lg">Nota</p>
							<p class="mt-[5px] text-body-md whitespace-pre-line" data-testid="review-note">{draft.note.trim()}</p>
						{/if}
					</section>
				</div>

				<div class={wide ? 'min-w-0 flex-[5_1_0%]' : ''}>
					<section class="surface-relief rounded-[22px] p-[22px]" data-testid="review-send">
						<h2 class="text-[14px] leading-[1.32] font-semibold" data-testid="review-heading">{heading}</h2>
							{#if code === null}
								<p class="mt-1 text-body-sm text-muted" data-testid="review-code-hint">Al enviar se genera tu código de verificación</p>
							{/if}
						<div class="mt-[14px] max-h-[320px] overflow-y-auto surface-sunken rounded-[18px] p-4">
							<p class="text-[12px] leading-[1.5] whitespace-pre-wrap select-text" data-testid="review-message">{preview}</p>
						</div>
						<button type="button" class="btn-filled mt-4 w-full disabled:bg-[#e6d8cf] disabled:text-muted disabled:shadow-none" disabled={sending} onclick={send} data-testid="send-whatsapp">
							<Icon name="chat_outlined" size={24} />{sending ? 'Guardando tu cotización…' : 'Enviar mensaje por WhatsApp'}
						</button>
						<a
							href="/carrito"
							class="mt-4 flex min-h-11 w-full items-center justify-center gap-2 surface-relief rounded-full px-4 py-[10px] text-[13.5px] font-semibold text-rose-deep"
							data-testid="edit-cart"
							onclick={(event) => {
								event.preventDefault();
								void goto('/carrito');
							}}
						>
							<Icon name="edit_outlined" size={18} />Editar carrito
						</a>
					</section>
				</div>
			</div>
		</div>
	{:else}
		<div class="mt-6 h-[180px] animate-pulse rounded-card surface-sunken" aria-hidden="true"></div>
	{/if}
</div>

<div class="h-6"></div>
<StoreFooter />

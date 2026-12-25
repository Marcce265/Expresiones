<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import CheckoutHead from '#lib/components/checkout/CheckoutHead.svelte';
	import Gracias from '#lib/components/checkout/Gracias.svelte';
	import OrderSummary from '#lib/components/checkout/OrderSummary.svelte';
	import LeafletMap from '#lib/components/checkout/LeafletMap.svelte';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, normalizedWhatsappNumber, settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { draftToDetails } from '#lib/checkout/draft.ts';
	import { formatTitleCase } from '#lib/checkout/shalom.ts';
	import { formatLongDate } from '#lib/checkout/schedule.ts';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { deliveryLabel, quoteMessage, whatsappQuoteUrl } from '#lib/domain/quote.ts';
	import { supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
	import {
		buildQuotePayload,
		QUOTE_NOT_SAVED,
		quoteSignature,
		readDoneQuote,
		readSavedQuote,
		submitQuote,
		writeDoneQuote,
		writeSavedQuote,
		type DoneQuote,
		type SavedQuote
	} from '#lib/quote/submit.ts';
	import { quoteAmounts, resolveQuoteLines, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';
	import { shalomCostFrom } from '#lib/domain/shipping.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	let ready = $state(false);
	let sending = $state(false);
	let saved = $state<SavedQuote | null>(null);
	/** El pedido ya enviado: su carrito se vació y no se puede volver a mandar. */
	let sent = $state.raw<DoneQuote | null>(null);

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
		// Si WhatsApp ocupó esta misma pestaña, al volver se ve el «¡Gracias!»; con otro carrito empieza un pedido nuevo.
		if (cartStore.lines.length === 0) sent = readDoneQuote(session());
		else writeDoneQuote(session(), null);
		ready = true;
	});

	const catalog = $derived(catalogStore.catalog);
	const settings = $derived(catalog?.settings ?? emptySettings);
	const draft = $derived(checkoutStore.draft);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const lines = $derived<ResolvedQuoteLine[]>(resolveQuoteLines(cartStore.lines, productsById));
	const details = $derived(draftToDetails(draft));
	const shalomCost = $derived(shalomCostFrom(catalog?.availability));
	const amounts = $derived(quoteAmounts(lines, draft.deliveryMethod, shalomCost));
	const payload = $derived(buildQuotePayload(lines.map((item) => item.line), details));
	const signature = $derived(quoteSignature(payload));
	// El código solo existe cuando la base ya guardó esta misma cotización (mismo carrito y mismos datos).
	const code = $derived(saved !== null && saved.signature === signature ? saved.code : null);
	const heading = $derived(code ? `Resumen de cotización - ${code}` : 'Resumen de cotización');
	// La vista previa omite el encabezado (primera línea y el espacio que le sigue).
	const preview = $derived(quoteMessage(code ?? '', lines, details, code ?? undefined, shalomCost).split('\n').slice(2).join('\n'));
	const shalom = $derived(draft.deliveryMethod === 'shalom');
	const hasAgency = $derived(shalom && draft.shalomAgencyId !== '');

	// Sin cotización o sin datos enviados no hay nada que revisar.
	$effect(() => {
		if (!ready || !cartStore.ready || !checkoutStore.ready || sent !== null) return;
		if (cartStore.lines.length === 0 && (catalog !== null || catalogStore.status === 'error')) {
			void goto('/carrito', { replace: true });
		} else if (draft.name === '' || draft.termsAcceptedAt === null) {
			void goto('/coordinar', { replace: true });
		}
	});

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
			const message = quoteMessage(serverCode, lines, details, serverCode, shalomCost);
			const url = whatsappQuoteUrl(normalizedWhatsappNumber(settings), message);
			if (url === null) {
				closeWindow();
				fail('No pudimos abrir WhatsApp. Inténtalo nuevamente.');
				return;
			}
			const done: DoneQuote = { name: draft.name, code: serverCode, url, again: draft.quotedAt !== null };
			checkoutStore.recordQuoteSent(lines.map((item) => ({ productSlug: item.product.id, quantity: item.line.quantity })));
			writeDoneQuote(session(), done);
			sent = done;
			// Un pedido, una cotización: el carrito se vacía aquí para que no se pueda mandar dos veces.
			cartStore.clear();
			if (win !== null) win.location.href = url;
			else window.location.href = url;
		} catch {
			closeWindow();
			fail(QUOTE_NOT_SAVED);
		} finally {
			sending = false;
		}
	}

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

{#snippet dato(label: string, value: string)}
	<div><dt>{label}</dt><dd>{value}</dd></div>
{/snippet}

{#if sent}
	<Gracias name={sent.name} code={sent.code} whatsappUrl={sent.url} again={sent.again} />
{:else}
	<div class="pagina" data-testid="review" data-clarity-mask="true">
		<CheckoutHead step={3} title="Revisa tu pedido" fallback="/coordinar" />
		{#if ready && catalog && lines.length > 0 && draft.name !== ''}
			<div class="cols">
				<div class="izq">
					<section data-testid="review-coordination">
						<div class="cab">
							<h2 class="subtitulo">{settingsText(settings, StorefrontText.reviewContactTitle)}</h2>
							<a class="enl" href="/coordinar" data-testid="edit-coordination">Cambiar</a>
						</div>
						<p class="apunte">{settingsText(settings, StorefrontText.reviewContactBody)}</p>
						<dl>
							{@render dato('Nombre', draft.name)}
							{@render dato('Celular', draft.phone)}
							{@render dato('Entrega', deliveryLabel(details))}
							{#if hasAgency}{@render dato('Agencia', formatTitleCase(`${draft.shalomAgencyName} · ${draft.shalomAgencyLocality}`) + `\n${formatTitleCase(draft.shalomAgencyAddress)}`)}{/if}
							{@render dato('Fecha', draft.desiredDate === null ? 'No registrada' : formatLongDate(draft.desiredDate))}
							{#each answers as [label, value] (label)}{@render dato(label, value.trim())}{/each}
							{#if draft.note.trim() !== ''}
								<div><dt>Nota</dt><dd data-testid="review-note">{draft.note.trim()}</dd></div>
							{/if}
						</dl>
						{#if hasAgency && draft.shalomAgencyLatitude !== null && draft.shalomAgencyLongitude !== null}
							<div class="mapa">
								<LeafletMap
									mode="shalom"
									height={320}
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
					</section>
					<section class="mensaje">
						<h2 class="subtitulo" data-testid="review-heading">{heading}</h2>
						<p class="apunte" data-testid="review-code-hint">{code === null ? 'Este es el mensaje que nos enviarás. Tu código se genera al enviar.' : 'Este es el mensaje que nos enviarás.'}</p>
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<div class="chat" tabindex="0" role="region" aria-label="Mensaje que se envía"><p data-testid="review-message">{preview}</p></div>
					</section>
				</div>
				<div class="der" data-testid="review-summary">
					<OrderSummary {lines} {productsById} method={draft.deliveryMethod} {shalomCost}>
						<div class="enviar" data-testid="review-send">
							<button type="button" class={['boton', sending && 'espera2']} disabled={sending} onclick={send} data-testid="send-whatsapp">
								{sending ? 'Guardando tu cotización…' : 'Enviar mensaje por WhatsApp'}
							</button>
							<a href="/carrito" class="enl" data-testid="edit-cart">Editar carrito</a>
						</div>
					</OrderSummary>
				</div>
			</div>
		{:else}
			<div class="espera cargando" aria-hidden="true"></div>
		{/if}
	</div>
{/if}

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.35fr) minmax(300px, 1fr);
		align-items: start;
		gap: 14px;
		margin-top: 20px;
	}
	.izq {
		display: grid;
		gap: 14px;
		min-width: 0;
	}
	.izq section {
		min-width: 0;
		padding: clamp(22px, 3vw, 38px);
		border-radius: var(--r);
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	.der {
		height: 100%;
	}
	.cab {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
	}
	dl {
		margin-top: 14px;
		border-top: 1px solid var(--linea);
	}
	dl div {
		display: grid;
		grid-template-columns: 150px minmax(0, 1fr);
		gap: 16px;
		padding: 11px 0;
		border-bottom: 1px solid var(--linea);
	}
	dt {
		color: var(--suave);
	}
	dd {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.mapa {
		margin-top: 18px;
	}
	.chat {
		max-height: 320px;
		margin-top: 16px;
		padding: 16px 18px;
		overflow-y: auto;
		border-radius: 20px 20px 20px 5px;
		background: #e7f3df;
		font-size: 15px;
		line-height: 1.5;
	}
	.chat p {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		user-select: text;
	}
	.enviar {
		display: grid;
		margin-top: 18px;
	}
	.enviar .enl {
		justify-self: center;
		margin-top: 6px;
	}
	.espera2:disabled {
		background: var(--vino);
		color: #fff;
		animation: store-respira 1.2s ease-in-out infinite;
	}
	.cargando {
		height: 320px;
		margin-top: 40px;
	}
	@media (max-width: 900px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
			margin-top: 16px;
		}
		/* En el celular: datos, pedido con el botón y, al final, el mensaje. */
		.izq {
			display: contents;
		}
		.mensaje {
			order: 2;
		}
		dl div {
			grid-template-columns: 104px minmax(0, 1fr);
		}
	}
</style>

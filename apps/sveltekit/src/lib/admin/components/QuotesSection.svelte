<script lang="ts">
	import { onMount } from 'svelte';
	import { catalogImageUrl } from '#lib/catalog/images.ts';
	import type { OpsDb } from '../ops.ts';
	import { humanError } from '../errors.ts';
	import { notify } from '../notify.ts';
	import {
		NOTE_MAX,
		findQuoteByCode,
		formatLimaDateTime,
		formatLongDay,
		formatSoles,
		groupItems,
		itemCode,
		loadQuoteCounts,
		loadQuotes,
		mapUrl,
		normalizeQuoteCode,
		productCount,
		productCountText,
		quoteFilters,
		quoteWhatsappUrl,
		relativeTime,
		saveQuoteStatus,
		statusActions,
		statusLabel,
		telUrl,
		unitText,
		validateNote,
		type Quote,
		type QuoteFilter,
		type QuoteItem,
		type StatusAction
	} from '../quotes.ts';
	import { sheet } from './ee/sheet.ts';
	import EeIcon from './ee/EeIcon.svelte';
	import Photo, { toneFor } from './ee/Photo.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';

	interface Props {
		db: OpsDb;
		supabaseUrl: string;
	}
	let { db, supabaseUrl }: Props = $props();

	let filter = $state<QuoteFilter>('pendiente');
	let quotes = $state<Quote[] | null>(null);
	let hasMore = $state(false);
	let loadingMore = $state(false);
	let listError = $state<string | null>(null);
	let counts = $state<Record<QuoteFilter, number> | null>(null);
	let request = 0;

	let codeInput = $state('');
	let searching = $state(false);
	let searchMessage = $state<string | null>(null);

	let open = $state<Quote | null>(null);
	let note = $state('');
	let problem = $state<string | null>(null);
	let saving = $state(false);
	let changed = false;
	let asking = $state<StatusAction | null>(null);
	let photo = $state<{ src: string | null; thumb: string | null; title: string; sub: string } | null>(null);
	const now = $derived(new Date());

	const url = (path: string | null) => catalogImageUrl(path, supabaseUrl);

	async function load(reset = true) {
		const mine = reset ? ++request : request;
		if (reset) {
			listError = null;
			quotes = null;
		} else loadingMore = true;
		try {
			const page = await loadQuotes(db, filter, reset ? 0 : (quotes?.length ?? 0));
			if (mine !== request) return;
			quotes = reset ? page.quotes : [...(quotes ?? []), ...page.quotes.filter((item) => !(quotes ?? []).some((known) => known.id === item.id))];
			hasMore = page.hasMore;
		} catch (caught) {
			if (mine !== request) return;
			const message = humanError(caught, 'leer las cotizaciones');
			if (reset || quotes === null) listError = message;
			else notify.error(message);
		} finally {
			if (!reset) loadingMore = false;
		}
	}
	async function loadCounts() {
		try {
			counts = await loadQuoteCounts(db);
		} catch {
			// Los números son una ayuda: si no llegan, la lista sigue funcionando.
		}
	}
	function choose(next: QuoteFilter) {
		if (next === filter && quotes !== null) return;
		filter = next;
		void load(true);
	}
	onMount(() => {
		void load(true);
		void loadCounts();
	});

	function show(item: Quote) {
		open = item;
		note = item.statusNote ?? '';
		problem = null;
	}
	function close() {
		// Si cambió algún estado, la lista se lee de nuevo para que cada cotización quede en su filtro.
		if (changed) {
			changed = false;
			void load(true);
		}
		open = null;
		asking = null;
		photo = null;
	}

	async function search(event: SubmitEvent) {
		event.preventDefault();
		if (searching) return;
		searchMessage = null;
		const code = normalizeQuoteCode(codeInput);
		if (code === null) {
			searchMessage = codeInput.trim() === '' ? 'Escribe el código que te mandó el cliente. Se ve así: COT-AB12-CD34.' : 'Ese código no tiene el formato correcto. Se ve así: COT-AB12-CD34. Revisa que no falte ninguna letra.';
			return;
		}
		searching = true;
		try {
			const found = await findQuoteByCode(db, code);
			if (found) {
				codeInput = code;
				show(found);
			} else searchMessage = 'No encontramos ese código. Pídele al cliente que lo revise; si no aparece, la cotización no salió de la tienda.';
		} catch (caught) {
			searchMessage = humanError(caught, 'buscar la cotización');
		} finally {
			searching = false;
		}
	}

	async function copyCode() {
		if (!open) return;
		try {
			await navigator.clipboard.writeText(open.code);
			notify.success('Código copiado.');
		} catch {
			notify.error('No se pudo copiar. Mantén presionado el código para copiarlo.');
		}
	}

	function ask(action: StatusAction) {
		problem = validateNote(note);
		if (problem) return;
		if (action.confirm) asking = action;
		else void apply(action);
	}
	async function apply(action: StatusAction) {
		if (!open || saving) return;
		asking = null;
		problem = validateNote(note);
		if (problem) return;
		saving = true;
		try {
			const saved = await saveQuoteStatus(db, open.id, action.to, note);
			open = saved;
			note = saved.statusNote ?? '';
			changed = true;
			void loadCounts();
			notify.success(`Cotización ${statusLabel[saved.status].toLowerCase()}.`);
		} catch (caught) {
			problem = humanError(caught, 'guardar el estado');
			notify.error(problem);
		} finally {
			saving = false;
		}
	}

	function lookOf(item: QuoteItem) {
		return { thumb: url(item.thumbPath ?? item.detailPath), big: url(item.detailPath ?? item.thumbPath) };
	}
	function enlarge(item: QuoteItem) {
		const look = lookOf(item);
		photo = { src: look.big, thumb: look.thumb, title: item.familyName, sub: [item.variantName, itemCode(item)].filter(Boolean).join(' · ') };
	}
	const shipsByShalom = (quote: Quote) => quote.delivery.method === 'shalom';
	const emptyList = $derived(quotes !== null && quotes.length === 0);
</script>

<div class="ee-page" data-testid="admin-quotes">
	<header class="module-header">
		<div>
			<div class="kicker">Lo que pidieron por WhatsApp</div>
			<h1 class="admin-section-title" tabindex="-1">Cotizaciones</h1>
		</div>
	</header>

	<form class="block quote-find" onsubmit={search} novalidate>
		<label for="quote-code" class="quote-find-label">Escribe el código que te mandó el cliente</label>
		<div class="quote-find-row">
			<div class="search quote-search">
				<EeIcon name="search" />
				<input
					id="quote-code"
					type="text"
					inputmode="text"
					autocomplete="off"
					autocapitalize="characters"
					spellcheck="false"
					placeholder="COT-AB12-CD34"
					data-testid="quote-code-input"
					aria-describedby={searchMessage ? 'quote-find-message' : undefined}
					aria-invalid={searchMessage ? 'true' : undefined}
					bind:value={codeInput}
					oninput={() => (searchMessage = null)}
				/>
			</div>
			<button type="submit" class="solid quote-find-button" disabled={searching} data-testid="quote-search">{searching ? 'Buscando…' : 'Buscar'}</button>
		</div>
		{#if searchMessage}
			<p class="error quote-find-message" id="quote-find-message" role="alert" data-testid="quote-search-message">{searchMessage}</p>
		{:else}
			<p class="caption">Puedes escribirlo en minúsculas, con espacios o sin «COT».</p>
		{/if}
	</form>

	<div class="filters claims-filters quote-filters" role="group" aria-label="Filtrar las cotizaciones">
		{#each quoteFilters as option (option.key)}
			<button type="button" class="chip" aria-pressed={filter === option.key} data-testid="quote-filter-{option.key}" onclick={() => choose(option.key)}>{option.label}{#if counts} <b>{counts[option.key]}</b>{/if}</button>
		{/each}
	</div>

	{#if listError && quotes === null}
		<div class="stack">
			<div class="block" role="alert" data-testid="quotes-error">
				<h2>No se pudieron cargar las cotizaciones</h2>
				<p class="caption">{listError}</p>
				<button type="button" class="lift full" onclick={() => void load(true)}>Reintentar</button>
			</div>
		</div>
	{:else if quotes === null}
		<div class="stack"><div class="block"><p class="caption" role="status">Cargando las cotizaciones…</p></div></div>
	{:else}
		<div class="stack quote-list" data-testid="quote-list">
			{#each quotes as item (item.id)}
				{@const groups = groupItems(item.items)}
				{@const shown = groups.slice(0, 3)}
				<button type="button" class="block quote-row" data-testid="quote-row" data-status={item.status} aria-label="Abrir la cotización {item.code} de {item.customer.name}" onclick={() => show(item)}>
					<span class="quote-row-top">
						<span class="quote-thumbs" aria-hidden="true">
							{#each shown as group (group.key)}
								{@const first = group.lines[0]}
								<span class="quote-thumb"><Photo src={lookOf(first).thumb} label={group.name} decorative tone={toneFor(group.key)} /></span>
							{/each}
							{#if groups.length > shown.length}<span class="quote-more">+{groups.length - shown.length}</span>{/if}
						</span>
						<span class="claim-status quote-status" data-status={item.status}>{statusLabel[item.status]}</span>
					</span>
					<b class="claim-code quote-row-code">{item.code}</b>
					<span class="claim-name">{item.customer.name}</span>
					<span class="caption">{relativeTime(item.createdAt, now)}</span>
					<span class="claim-foot">
						<span class="quote-total">{formatSoles(item.totalCents)}</span>
						<span class="claim-due">{productCountText(productCount(item))}</span>
					</span>
				</button>
			{:else}
				<div class="block" data-testid="quotes-empty">
					<h2>{counts && counts.todas > 0 ? 'No hay cotizaciones aquí' : 'Aún no hay cotizaciones'}</h2>
					<p class="caption">
						{counts && counts.todas > 0 ? 'Prueba con otro filtro para ver las demás.' : 'Cuando un cliente envíe una cotización por WhatsApp, aparecerá en esta lista.'}
					</p>
					{#if counts && counts.todas > 0 && filter !== 'todas'}<button type="button" class="lift full" onclick={() => choose('todas')}>Ver todas</button>{/if}
				</div>
			{/each}
			{#if hasMore && !emptyList}
				<button type="button" class="lift full" disabled={loadingMore} data-testid="quotes-more" onclick={() => void load(false)}>{loadingMore ? 'Cargando…' : 'Ver más'}</button>
			{/if}
		</div>
	{/if}
</div>

{#snippet line(item: QuoteItem, solo: boolean)}
	{@const look = lookOf(item)}
	<li class="quote-line" data-testid="quote-line">
		<button type="button" class="quote-photo" aria-label="Ver la foto de {item.familyName}{item.variantName ? ' ' + item.variantName : ''} en grande" data-testid="quote-photo" onclick={() => enlarge(item)}>
			<Photo src={look.thumb} label="" decorative tone={toneFor(item.familySlug)} />
			<span class="quote-zoom" aria-hidden="true"><EeIcon name="open" /></span>
		</button>
		<div class="quote-line-info">
			{#if solo}<b class="quote-name">{item.familyName}</b>{/if}
			{#if item.variantName}
				<span class="quote-variant" class:quote-variant-main={!solo}>
					{#if item.colorHex}<i class="quote-swatch" style:background={item.colorHex} role="img" aria-label="Color {item.variantName}"></i>{/if}
					{item.variantName}
				</span>
			{/if}
			{#if itemCode(item)}<span class="caption">Código <b>{itemCode(item)}</b></span>{/if}
			{#if unitText(item)}<span class="caption">Se vende por: <b>{unitText(item)}</b></span>{/if}
			<span class="quote-calc">{item.quantity} × {formatSoles(item.unitPriceCents)} c/u</span>
			{#if item.tierLabel}<span class="quote-tier">Precio por mayor · {item.tierLabel}</span>{/if}
			{#if item.priceIsReference}<span class="caption">Precio referencial</span>{/if}
			{#if item.customization}<span class="quote-custom"><b>Detalle:</b> {item.customization}</span>{/if}
			<b class="quote-line-total">{formatSoles(item.totalCents)}</b>
		</div>
	</li>
{/snippet}

{#if open}
	{@const quote = open}
	{@const actions = statusActions(quote.status)}
	<dialog class="panel quote-panel" use:sheet={{ onclose: close }} aria-labelledby="quote-title" data-testid="quote-detail">
		<div class="top">
			<div>
				<div class="kicker">{statusLabel[quote.status]} · {formatLimaDateTime(quote.createdAt)}</div>
				<h2 id="quote-title" class="quote-code" data-testid="quote-code">{quote.code}</h2>
			</div>
			<button type="button" class="lift quote-copy" data-testid="quote-copy" onclick={() => void copyCode()}><EeIcon name="copy" />Copiar</button>
			<button type="button" class="close" aria-label="Cerrar" onclick={close}><EeIcon name="x" /></button>
		</div>
		<div class="content">
			<div class="pane quote-body" data-testid="quote-scroll">
				<p class="quote-stamp" data-testid="quote-stamp">
					<EeIcon name="check" />
					<span><b>Cotización verificada</b> · guardada por la tienda el {formatLimaDateTime(quote.createdAt)}</span>
				</p>
				<p class="quote-warn" data-testid="quote-warning">Si el mensaje de WhatsApp dice algo distinto, vale lo que ves aquí.</p>

				<h3 class="quote-title">Productos</h3>
				<div class="quote-groups">
					{#each groupItems(quote.items) as group (group.key)}
						<section class="quote-group" data-testid="quote-group" aria-label={group.name}>
							{#if group.lines.length > 1}
								<div class="quote-group-head"><b class="quote-name">{group.name}</b><span class="caption">{group.lines.length} opciones</span></div>
							{/if}
							<ul class="quote-lines">
								{#each group.lines as item, index (index)}
									{@render line(item, group.lines.length === 1)}
								{/each}
							</ul>
						</section>
					{/each}
				</div>

				<div class="quote-card quote-totals" data-testid="quote-totals">
					<div class="quote-sum"><span>Subtotal</span><b>{formatSoles(quote.subtotalCents)}</b></div>
					{#if shipsByShalom(quote)}
						<div class="quote-sum"><span>Transporte y embalaje</span><b>{formatSoles(quote.shippingCents)}</b></div>
					{:else}
						<div class="quote-sum"><span>Recojo en tienda</span><b>Gratis</b></div>
					{/if}
					<div class="quote-sum quote-sum-total"><span>Total</span><b data-testid="quote-total">{formatSoles(quote.totalCents)}</b></div>
				</div>

				<h3 class="quote-title">Cliente</h3>
				<div class="quote-card">
					<dl class="claim-data quote-data">
						<div><dt>Nombre</dt><dd>{quote.customer.name}</dd></div>
						<div><dt>Celular</dt><dd>{quote.customer.phone}</dd></div>
						{#if quote.customer.dni}<div><dt>DNI</dt><dd>{quote.customer.dni}</dd></div>{/if}
						{#each quote.customer.fields as field (field.label)}
							<div><dt>{field.label}</dt><dd>{field.value}</dd></div>
						{/each}
					</dl>
					<div class="quote-actions">
						<a class="lift" href={quoteWhatsappUrl(quote.customer.phone, quote.code, quote.customer.name)} target="_blank" rel="noopener noreferrer" data-testid="quote-whatsapp"><EeIcon name="chat" />Escribir por WhatsApp</a>
						<a class="lift" href={telUrl(quote.customer.phone)} data-testid="quote-call"><EeIcon name="phone" />Llamar</a>
					</div>
				</div>

				<h3 class="quote-title">Entrega</h3>
				<div class="quote-card" data-testid="quote-delivery">
					<dl class="claim-data quote-data">
						{#if shipsByShalom(quote)}
							<div><dt>Cómo lo recibe</dt><dd>Envío por Shalom</dd></div>
							{#if quote.delivery.destination}<div><dt>Destino</dt><dd>{quote.delivery.destination}</dd></div>{/if}
							{#if quote.delivery.agency}
								<div>
									<dt>Agencia</dt>
									<dd>
										<b>{quote.delivery.agency.name}</b>
										{#if quote.delivery.agency.locality}<br />{quote.delivery.agency.locality}{/if}
										{#if quote.delivery.agency.address}<br />{quote.delivery.agency.address}{/if}
									</dd>
								</div>
							{/if}
						{:else}
							<div><dt>Cómo lo recibe</dt><dd>Recojo en tienda</dd></div>
						{/if}
						{#if quote.delivery.desiredDate}<div><dt>{shipsByShalom(quote) ? 'Fecha de envío' : 'Día de recojo'}</dt><dd>{formatLongDay(quote.delivery.desiredDate)}</dd></div>{/if}
						{#if quote.delivery.pickupSlot}<div><dt>Horario</dt><dd>{quote.delivery.pickupSlot}</dd></div>{/if}
						{#if quote.delivery.note}<div><dt>Nota del cliente</dt><dd>{quote.delivery.note}</dd></div>{/if}
					</dl>
					{#if quote.delivery.agency && quote.delivery.agency.lat !== null && quote.delivery.agency.lng !== null}
						<a class="lift" href={mapUrl(quote.delivery.agency.lat, quote.delivery.agency.lng)} target="_blank" rel="noopener noreferrer" data-testid="quote-map"><EeIcon name="pin" />Ver en el mapa</a>
					{/if}
				</div>

				<h3 class="quote-title">Estado</h3>
				<div class="quote-card" data-testid="quote-status-card">
					<p class="quote-now">
						Ahora está <span class="claim-status quote-status" data-status={quote.status} data-testid="quote-status">{statusLabel[quote.status]}</span>
						{#if quote.statusChangedAt}<span class="caption">· cambió el {formatLimaDateTime(quote.statusChangedAt)}</span>{/if}
					</p>
					<label for="quote-note" class="quote-note-label">Nota (si quieres dejar algo escrito)
						<textarea id="quote-note" class="claim-text quote-note" maxlength={NOTE_MAX} bind:value={note} oninput={() => (problem = null)} aria-invalid={problem ? 'true' : undefined} data-testid="quote-note"></textarea>
					</label>
					{#if problem}<span class="error" role="alert" data-testid="quote-error">{problem}</span>{/if}
					<div class="quote-buttons">
						{#each actions as action (action.to)}
							<button type="button" class={action.primary ? 'solid full' : 'lift full'} disabled={saving} data-testid="quote-action-{action.to}" onclick={() => ask(action)}>{action.label}</button>
						{/each}
					</div>
				</div>
			</div>
		</div>
	</dialog>
{/if}

{#if open && photo}
	<dialog class="quote-light" use:sheet={{ onclose: () => (photo = null) }} aria-label="Foto de {photo.title}" data-testid="quote-lightbox">
		<div class="row top">
			<div>
				<h2>{photo.title}</h2>
				{#if photo.sub}<p class="caption">{photo.sub}</p>{/if}
			</div>
			<button type="button" class="close" aria-label="Cerrar la foto" onclick={() => (photo = null)}><EeIcon name="x" /></button>
		</div>
		{#if photo.src}
			<img class="quote-big" src={photo.src} alt="Foto de {photo.title}{photo.sub ? ', ' + photo.sub : ''}" />
		{:else}
			<p class="caption">Este producto no tiene foto guardada.</p>
		{/if}
	</dialog>
{/if}

{#if asking}
	<ConfirmDialog
		title="¿Cancelar esta cotización?"
		message="Quedará como cancelada. Si te equivocas, puedes volver a ponerla en pendiente."
		cancelLabel="No, volver"
		confirmLabel="Sí, cancelar"
		danger
		oncancel={() => (asking = null)}
		onconfirm={() => asking && void apply(asking)}
	/>
{/if}

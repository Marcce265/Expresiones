<script lang="ts">
	import { sheet } from './ee/sheet.ts';
	import EeIcon from './ee/EeIcon.svelte';
	import {
		complaintDeadline,
		complaintFilters,
		dueText,
		filterComplaints,
		formatLimaDay,
		kindLabel,
		mailtoUrl,
		pendingCount,
		remainingText,
		RESPONSE_MAX,
		validateResponse,
		whatsappUrl,
		type Complaint,
		type ComplaintFilter
	} from '../complaints.ts';

	interface Props {
		complaints: Complaint[] | null;
		error: string | null;
		onretry: () => void;
		/** Guarda la respuesta; devuelve el mensaje de error o `null` si salió bien. */
		onsave: (id: string, response: string) => Promise<string | null>;
	}
	let { complaints, error, onretry, onsave }: Props = $props();

	let filter = $state<ComplaintFilter>('pending');
	let openId = $state<string | null>(null);
	let draft = $state('');
	let problem = $state<string | null>(null);
	let saving = $state(false);
	const now = $derived(new Date());
	const list = $derived(complaints ?? []);
	const shown = $derived(filterComplaints(list, filter));
	const open = $derived(list.find((item) => item.id === openId) ?? null);
	const openDeadline = $derived(open ? complaintDeadline(open, now) : null);
	const waiting = $derived(pendingCount(list));
	const answered = $derived(list.length - waiting);
	const counts = $derived({ pending: waiting, answered, all: list.length } satisfies Record<ComplaintFilter, number>);

	function show(item: Complaint) {
		openId = item.id;
		draft = item.response ?? '';
		problem = null;
	}
	async function save() {
		if (!open || saving) return;
		problem = validateResponse(draft);
		if (problem) return;
		saving = true;
		problem = await onsave(open.id, draft);
		saving = false;
	}
</script>

<div class="ee-page" data-testid="admin-complaints">
	<header class="module-header">
		<div>
			<div class="kicker">Libro de Reclamaciones</div>
			<h1 class="admin-section-title" tabindex="-1">Reclamos</h1>
		</div>
	</header>
	{#if error && complaints === null}
		<div class="stack">
			<div class="block" role="alert" data-testid="complaints-error">
				<h2>No se pudieron cargar los reclamos</h2>
				<p class="caption">{error}</p>
				<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
			</div>
		</div>
	{:else if complaints === null}
		<div class="stack"><div class="block"><p class="caption" role="status">Cargando los reclamos…</p></div></div>
	{:else}
		<p class="caption claims-intro">
			Tienes <b>15 días hábiles</b> (de lunes a viernes, sin feriados) para responder cada hoja. Escribe la respuesta aquí y envíala también al correo del cliente.
		</p>
		<div class="filters claims-filters" role="group" aria-label="Filtrar las hojas">
			{#each complaintFilters as option (option.key)}
				<button type="button" class="chip" aria-pressed={filter === option.key} onclick={() => (filter = option.key)}>{option.label} <b>{counts[option.key]}</b></button>
			{/each}
		</div>
		<div class="stack claims-list">
			{#each shown as item (item.id)}
				{@const deadline = complaintDeadline(item, now)}
				<button type="button" class="block claim" data-testid="complaint-row" data-state={deadline.state} aria-label="Abrir la hoja {item.code} de {item.consumerName}" onclick={() => show(item)}>
					<span class="claim-top">
						<b class="claim-code">{item.code}</b>
						<span class="claim-kind" data-kind={item.kind}>{kindLabel(item.kind)}</span>
					</span>
					<span class="claim-name">{item.consumerName}</span>
					<span class="caption">{formatLimaDay(item.createdAt)}</span>
					<span class="claim-foot">
						<span class="claim-status" data-status={item.status}>{item.status === 'respondido' ? 'Respondido' : 'Pendiente'}</span>
						<span class="claim-due">{dueText(item, deadline)}</span>
					</span>
					{#if remainingText(deadline)}<span class="claim-warn">{remainingText(deadline)}</span>{/if}
				</button>
			{:else}
				<div class="block" data-testid="complaints-empty">
					<h2>{list.length === 0 ? 'Aún no hay hojas' : 'No hay hojas aquí'}</h2>
					<p class="caption">{list.length === 0 ? 'Cuando un cliente llene el Libro de Reclamaciones, aparecerá en esta lista.' : 'Prueba con otro filtro para ver las demás.'}</p>
					{#if list.length > 0}<button type="button" class="lift full" onclick={() => (filter = 'all')}>Ver todos</button>{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if open && openDeadline}
	<dialog use:sheet={{ onclose: () => (openId = null) }} aria-labelledby="claim-title" data-testid="complaint-detail">
		<div class="row top">
			<div>
				<div class="kicker">{kindLabel(open.kind)} · {formatLimaDay(open.createdAt)}</div>
				<h2 id="claim-title">{open.code}</h2>
			</div>
			<button type="button" class="close" aria-label="Cerrar" onclick={() => (openId = null)}><EeIcon name="x" /></button>
		</div>
		<p class="claim-banner" data-state={openDeadline.state}>
			<b>{dueText(open, openDeadline)}</b>{#if remainingText(openDeadline)} · {remainingText(openDeadline)}{/if}
		</p>
		<dl class="claim-data">
			<div><dt>Cliente</dt><dd>{open.consumerName}</dd></div>
			<div><dt>{open.docType}</dt><dd>{open.docNumber}</dd></div>
			<div><dt>Teléfono</dt><dd>{open.phone}</dd></div>
			<div><dt>Correo</dt><dd>{open.email}</dd></div>
			<div><dt>Dirección</dt><dd>{open.address}</dd></div>
			{#if open.isMinor}<div><dt>Es menor de edad. Apoderado</dt><dd>{open.guardianName ?? '—'}</dd></div>{/if}
			<div><dt>Lo comprado ({open.goodType})</dt><dd>{open.goodDescription}{#if open.amount !== null} · S/ {open.amount.toFixed(2)}{/if}</dd></div>
			<div><dt>Qué pasó</dt><dd>{open.detail}</dd></div>
			<div><dt>Qué pide el cliente</dt><dd>{open.request}</dd></div>
		</dl>
		<h3 class="claim-reply-title">Respuesta al cliente</h3>
		{#if open.status === 'respondido'}
			<p class="caption" data-testid="complaint-answered">Respondido el {open.respondedAt ? formatLimaDay(open.respondedAt) : ''}. Ya está guardada.</p>
		{/if}
		<label for="claim-response">Escribe lo que le vas a responder
			<textarea id="claim-response" class="claim-text" maxlength={RESPONSE_MAX} bind:value={draft} oninput={() => (problem = null)} aria-invalid={problem ? 'true' : undefined} data-testid="complaint-response" readonly={open.status === 'respondido'}></textarea>
		</label>
		{#if problem}<span class="error" role="alert" data-testid="complaint-error">{problem}</span>{/if}
		{#if open.status === 'pendiente'}
			<button type="button" class="solid full" disabled={saving} onclick={() => void save()} data-testid="complaint-save">{saving ? 'Guardando…' : 'Guardar respuesta'}</button>
		{/if}
		<div class="claim-help">
			<p class="caption"><b>Importante:</b> guardar no envía nada. Debes mandar la respuesta al correo del cliente dentro del plazo.</p>
			{#if draft.trim() !== '' && !/[<>{}]/.test(draft)}
				<a class="lift full" href={mailtoUrl(open, draft)} data-testid="complaint-mail">Responder por correo</a>
				<a class="lift full" href={whatsappUrl(open, draft)} target="_blank" rel="noopener noreferrer" data-testid="complaint-whatsapp">Responder por WhatsApp</a>
			{:else}
				<p class="caption">Escribe la respuesta para activar los botones de correo y WhatsApp.</p>
			{/if}
		</div>
	</dialog>
{/if}

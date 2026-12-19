<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import {
		actionLabels,
		auditDayHeading,
		countByFilter,
		detailOf,
		filterEntries,
		filterLabels,
		formatAuditClock,
		formatAuditDate,
		type AuditEntry,
		type AuditFilter
	} from '../audit.ts';
	import { modal } from '../dialog.ts';
	import ErrorCard from './ErrorCard.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		entries: AuditEntry[] | null;
		error: string | null;
		/** Detalle técnico opcional (se muestra plegado en la tarjeta de error). */
		errorDetail?: string;
		refreshing: boolean;
		onrefresh: () => void;
		/** Pide la página siguiente (cambios más antiguos). */
		onmore: () => void;
		hasMore: boolean;
		loadingMore: boolean;
		updatedAt: Date | null;
	}
	let { entries, error, errorDetail = '', refreshing, onrefresh, onmore, hasMore, loadingMore, updatedAt }: Props = $props();
	let filter = $state<AuditFilter>('all');
	let open = $state<AuditEntry | null>(null);
	const shown = $derived(filterEntries(entries ?? [], filter));
	const counts = $derived(countByFilter(entries ?? []));
	const heading = (date: Date) => auditDayHeading(date);
	const icon = (action: AuditEntry['action']) => (action === 'create' ? 'add_rounded' : action === 'delete' ? 'delete_outline_rounded' : 'edit_outlined');
	const detailTitleId = 'audit-detail-title';
</script>

<div class="admin-page" data-testid="admin-audit">
	<!-- En celular: título a todo el ancho y «Actualizar» en su propia fila; desde 620 px, a la derecha. -->
	<div class="flex flex-col gap-3 min-[620px]:flex-row min-[620px]:items-end">
		<div class="min-w-0 flex-1">
			<SectionIntro title="Auditoría" description="Historial de cambios: revisa los últimos cambios realizados en el catálogo y la configuración de la tienda." />
		</div>
		<div class="flex shrink-0 flex-row-reverse items-center justify-end gap-3 min-[620px]:flex-col min-[620px]:items-end min-[620px]:gap-1">
			<button type="button" class="flex min-h-11 items-center justify-center gap-2 rounded-pill border-[1.2px] border-border px-3 font-semibold disabled:opacity-60 min-[620px]:min-h-12 min-[620px]:px-[22px]" disabled={refreshing} onclick={onrefresh} aria-label="Actualizar el historial">
				<Icon name="refresh_rounded" size={22} /><span>{refreshing ? 'Actualizando…' : 'Actualizar'}</span>
			</button>
			{#if updatedAt}<p class="text-body-sm text-muted" data-testid="audit-updated">Actualizado a las {formatAuditClock(updatedAt)}</p>{/if}
		</div>
	</div>
	{#if entries === null && error === null}
		<div class="flex min-h-[300px] items-center justify-center" role="status" aria-label="Cargando el historial"><Spinner size={36} /></div>
	{:else if error !== null && entries === null}
		<ErrorCard title="No se pudo leer el historial" message={error} detail={errorDetail} onretry={onrefresh} fullPage={false} />
	{:else}
		<p class="mt-4 flex items-center gap-2 rounded-[16px] bg-pink-soft px-4 py-2 text-body-sm">
			<Icon name="shield_outlined" size={18} />
			<span class="min-w-0 flex-1">Últimas {entries?.length ?? 0} acciones · solo lectura</span>
		</p>
		<div class="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 min-[620px]:mx-0 min-[620px]:flex-wrap min-[620px]:overflow-visible min-[620px]:px-0" role="group" aria-label="Filtrar el historial">
			{#each filterLabels as option (option.key)}
				<button
					type="button"
					aria-pressed={filter === option.key}
					class={['min-h-11 shrink-0 rounded-pill border px-3 py-[7px] text-label-lg', filter === option.key ? 'border-ink bg-ink font-bold text-white' : 'border-border bg-surface font-medium']}
					onclick={() => (filter = option.key)}>{option.label} <span class="tabular-nums opacity-80">{counts[option.key]}</span></button
				>
			{/each}
		</div>
		<div class="mt-[18px]">
			{#if shown.length === 0}
				{#if filter !== 'all' && (entries?.length ?? 0) > 0}
					<div class="rounded-card border border-border bg-surface px-6 py-[52px] text-center" data-testid="audit-empty-filter">
						<Icon name="history_rounded" size={38} class="mx-auto" />
						<p class="mt-3 text-title-md">No hay cambios de este tipo</p>
						<p class="mt-1 text-body-lg">Entre las últimas {entries?.length} acciones no hay ninguna de este tipo.</p>
						<button type="button" class="mt-4 min-h-12 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={() => (filter = 'all')}>Ver todos</button>
					</div>
				{:else}
					<div class="rounded-card border border-border bg-surface px-6 py-[52px] text-center" data-testid="audit-empty">
						<Icon name="history_rounded" size={38} class="mx-auto" />
						<p class="mt-3 text-title-md">Aún no hay acciones registradas</p>
						<p class="mt-1 text-body-lg">Los próximos cambios del administrador aparecerán aquí.</p>
					</div>
				{/if}
			{:else}
				<ul class="overflow-hidden rounded-card border border-border bg-surface">
					{#each shown as entry, index (entry.key)}
						{#if !index || heading(entry.occurredAt) !== heading(shown[index - 1].occurredAt)}
							<li class={['bg-canvas px-4 py-2', index > 0 ? 'border-t border-border' : '']}><h2 class="text-sm font-semibold">{heading(entry.occurredAt)}</h2></li>
						{/if}
						<li class="border-t border-border first:border-t-0">
							<button type="button" class="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-canvas/60" data-testid="audit-entry" aria-label="Ver detalle: {actionLabels[entry.action]} {entry.label}" onclick={() => (open = entry)}>
								<span class="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-pink-soft"><Icon name={entry.kind === 'delivery' ? 'calendar_month_outlined' : entry.kind === 'content' ? 'text_fields_rounded' : entry.kind === 'product' ? 'grid_view_outlined' : icon(entry.action)} size={21} /></span>
								<span class="min-w-0 flex-1">
									<span class="line-clamp-2 block min-w-0 text-title-md [overflow-wrap:anywhere]">{actionLabels[entry.action]} {entry.label}</span>
									<span class="mt-[3px] block min-w-0 text-body-sm text-muted [overflow-wrap:anywhere]">{entry.actor} · {formatAuditDate(entry.occurredAt)}</span>
									{#if entry.sections.length > 0}
										<span class="mt-[10px] flex flex-wrap gap-[7px]">
											{#each entry.sections as section (section)}
												<span class="rounded-pill border border-border px-[10px] py-[5px] text-[13px]">{section}</span>
											{/each}
										</span>
									{/if}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if hasMore}
				<div class="mt-4 flex justify-center">
					<button type="button" class="min-h-12 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:opacity-60" disabled={loadingMore} onclick={onmore} data-testid="audit-more">
						{loadingMore ? 'Cargando…' : 'Ver cambios anteriores'}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

{#if open}
	{@const details = detailOf(open)}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div
		class="admin-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) open = null;
		}}
	>
		<div class="admin-dialog flex max-h-[85dvh] w-full max-w-[640px] flex-col rounded-dialog border border-border bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.25)]" role="dialog" aria-modal="true" aria-labelledby={detailTitleId} data-testid="audit-detail" use:modal={{ onclose: () => (open = null) }}>
			<div class="p-6 pb-3">
				<h2 id={detailTitleId} class="font-display text-headline-sm [overflow-wrap:anywhere]">{actionLabels[open.action]} {open.label}</h2>
				<p class="mt-1 text-body-sm">{open.actor} · {formatAuditDate(open.occurredAt)}</p>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto px-6">
				{#each details as row, index (index)}
					<section class="min-w-0 border-t border-border py-3">
						<p class="text-title-sm [overflow-wrap:anywhere]">{row.title}</p>
						{#if row.changes.length === 0}
							<p class="text-body-sm text-muted">{row.action === 'create' ? 'Se creó este elemento.' : row.action === 'delete' ? 'Se eliminó este elemento.' : 'Sin cambios en los datos visibles.'}</p>
						{:else}
							<dl class="mt-1 grid min-w-0 gap-2">
								{#each row.changes as change, changeIndex (changeIndex)}
									<div class="min-w-0 text-body-sm">
										<dt class="font-semibold">{change.field}</dt>
										{#if change.text}
											<dd class="min-w-0 text-muted [overflow-wrap:anywhere]">{change.text}</dd>
										{:else}
											<dd class="min-w-0 text-muted [overflow-wrap:anywhere]"><span class="line-through">{change.before}</span> → <span class="text-ink">{change.after}</span></dd>
										{/if}
									</div>
								{/each}
							</dl>
						{/if}
					</section>
				{/each}
			</div>
			<div class="flex justify-end p-4">
				<button type="button" class="min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={() => (open = null)}>Cerrar</button>
			</div>
		</div>
	</div>
{/if}

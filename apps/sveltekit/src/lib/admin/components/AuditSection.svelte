<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { actionLabels, detailOf, filterEntries, filterLabels, formatAuditDate, type AuditEntry, type AuditFilter } from '../audit.ts';
	import ErrorCard from './ErrorCard.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		entries: AuditEntry[] | null;
		error: string | null;
		refreshing: boolean;
		onrefresh: () => void;
	}
	let { entries, error, refreshing, onrefresh }: Props = $props();
	let filter = $state<AuditFilter>('all');
	let open = $state<AuditEntry | null>(null);
	const shown = $derived(filterEntries(entries ?? [], filter));
	const icon = (action: AuditEntry['action']) => (action === 'create' ? 'add_rounded' : action === 'delete' ? 'delete_outline_rounded' : 'edit_outlined');
</script>

<div class="mx-auto max-w-[1180px] px-6 pt-[28px] pb-20" data-testid="admin-audit">
	{#if entries === null && error === null}
		<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
	{:else if error !== null && entries === null}
		<ErrorCard title="No se pudo leer el historial" message={error} onretry={onrefresh} fullPage={false} />
	{:else}
		<div class="flex flex-col gap-[14px] min-[620px]:flex-row min-[620px]:items-end min-[620px]:gap-4">
			<div class="min-w-0 flex-1">
				<SectionIntro eyebrow="Seguridad y control" title="Historial administrativo" description="Revisa los últimos cambios realizados en el catálogo y la configuración de la tienda." />
			</div>
			<button type="button" class="flex min-h-12 items-center justify-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:opacity-60" disabled={refreshing} onclick={onrefresh}>
				<Icon name="refresh_rounded" size={24} />Actualizar
			</button>
		</div>
		<div class="mt-[18px] flex items-center gap-3 rounded-[16px] bg-pink-soft p-4">
			<Icon name="shield_outlined" size={20} />
			<p class="min-w-0 flex-1 text-body-lg">Se muestran como máximo 100 acciones recientes. El historial es de solo lectura.</p>
		</div>
		<div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar el historial">
			{#each filterLabels as option (option.key)}
				<button
					type="button"
					aria-pressed={filter === option.key}
					class={['rounded-pill border px-3 py-[7px] text-label-lg', filter === option.key ? 'border-ink bg-ink font-bold text-white' : 'border-border bg-surface font-medium']}
					onclick={() => (filter = option.key)}>{option.label}</button
				>
			{/each}
		</div>
		<div class="mt-[18px]">
			{#if shown.length === 0}
				<div class="rounded-card border border-border bg-surface px-6 py-[52px] text-center" data-testid="audit-empty">
					<Icon name="history_rounded" size={38} class="mx-auto" />
					<p class="mt-3 text-title-md">Aún no hay acciones registradas</p>
					<p class="mt-1 text-body-lg">Los próximos cambios del administrador aparecerán aquí.</p>
				</div>
			{:else}
				<ul class="overflow-hidden rounded-card border border-border bg-surface">
					{#each shown as entry, index (entry.key)}
						<li class={index > 0 ? 'border-t border-border' : ''}>
							<button type="button" class="flex w-full items-start gap-[14px] p-4 text-left hover:bg-canvas/60" data-testid="audit-entry" aria-label="Ver detalle: {actionLabels[entry.action]} {entry.label}" onclick={() => (open = entry)}>
								<span class="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-pink-soft"><Icon name={icon(entry.action)} size={21} /></span>
								<span class="min-w-0 flex-1">
									<span class="block text-title-md">{actionLabels[entry.action]} {entry.label}</span>
									<span class="mt-[3px] block text-body-sm text-muted">{entry.actor} · {formatAuditDate(entry.occurredAt)}</span>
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
		</div>
	{/if}
</div>

{#if open}
	{@const details = detailOf(open)}
	<div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Detalle de la acción" data-testid="audit-detail">
		<div class="flex max-h-[85dvh] w-full max-w-[640px] flex-col rounded-dialog border border-border bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.25)]">
			<div class="p-6 pb-3">
				<h2 class="font-display text-headline-sm">{actionLabels[open.action]} {open.label}</h2>
				<p class="mt-1 text-body-sm">{open.actor} · {formatAuditDate(open.occurredAt)}</p>
			</div>
			<div class="min-h-0 flex-1 overflow-y-auto px-6">
				{#each details as row, index (index)}
					<section class="border-t border-border py-3">
						<p class="text-title-sm">{row.title}</p>
						{#if row.changes.length === 0}
							<p class="text-body-sm text-muted">{row.action === 'create' ? 'Se creó este elemento.' : row.action === 'delete' ? 'Se eliminó este elemento.' : 'Sin cambios en los datos visibles.'}</p>
						{:else}
							<dl class="mt-1 grid gap-2">
								{#each row.changes as change (change.field)}
									<div class="text-body-sm">
										<dt class="font-semibold">{change.field}</dt>
										<dd class="break-words text-muted"><span class="line-through">{change.before}</span> → <span class="text-ink">{change.after}</span></dd>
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

<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { completionShare, type AnalyticsSummary, type Rank } from '../analytics.ts';
	import { formatAuditClock } from '../audit.ts';
	import ErrorCard from './ErrorCard.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		summary: AnalyticsSummary | null;
		error: string | null;
		/** Detalle técnico opcional (se muestra plegado en la tarjeta de error). */
		errorDetail?: string;
		onretry: () => void;
		onrefresh: () => void;
		refreshing: boolean;
		updatedAt: Date | null;
	}
	let { summary, error, errorDetail = '', onretry, onrefresh, refreshing, updatedAt }: Props = $props();
	let width = $state(0);
	const number = new Intl.NumberFormat('es-PE');
	const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 });
	const metricColumns = $derived(width >= 1000 ? 3 : 2);
	const rankColumns = $derived(width >= 980 ? 3 : width >= 640 ? 2 : 1);
	const metrics = $derived<{ label: string; value: string; help: string; icon: IconName }[]>(
		summary === null
			? []
			: [
					{ label: 'Vistas de productos', value: number.format(summary.counts.product_view), help: 'Veces que se abrió un producto para verlo.', icon: 'visibility_outlined' },
					{ label: 'Productos agregados', value: number.format(summary.counts.product_added), help: 'Veces que se agregó un producto a la cotización.', icon: 'add_shopping_cart_outlined' },
					{ label: 'Cotizaciones enviadas a WhatsApp', value: number.format(summary.counts.quote_sent), help: 'Clientes que enviaron su cotización por WhatsApp.', icon: 'send_outlined' },
					{ label: 'Cotizaciones que no se enviaron', value: number.format(summary.counts.quote_abandoned), help: 'Cotizaciones que se empezaron y quedaron sin enviar.', icon: 'remove_shopping_cart_outlined' },
					{ label: 'Búsquedas sin resultado', value: number.format(summary.counts.zero_result_search), help: 'Veces que alguien buscó y no encontró nada.', icon: 'search_off_rounded' },
					{
						label: 'Porcentaje de cotizaciones enviadas',
						value: completionShare(summary) === null ? '—' : percent.format(completionShare(summary) ?? 0),
						help: completionShare(summary) === null ? 'Aún no hay cotizaciones para comparar.' : 'De cada 100 cotizaciones iniciadas, cuántas se enviaron.',
						icon: 'insights_outlined'
					}
				]
	);
	const rankings = $derived<{ title: string; help: string; empty: string; rows: Rank[] }[]>(
		summary === null
			? []
			: [
					{ title: 'Productos más vistos', help: 'Los que más se abrieron.', empty: 'Todavía no hay vistas registradas.', rows: summary.topViewedProducts },
					{ title: 'Productos más agregados', help: 'Los que más se pusieron en la cotización.', empty: 'Todavía no hay agregados registrados.', rows: summary.topAddedProducts },
					{ title: 'Lo que buscaron y no encontraron', help: 'Palabras buscadas que no dieron resultados.', empty: 'No hay búsquedas sin resultado.', rows: summary.topMissingSearches }
				]
	);
</script>

<div bind:clientWidth={width} class="admin-page" data-testid="admin-analytics">
	<!-- En celular: título a todo el ancho y «Actualizar» en su propia fila; desde 620 px, a la derecha. -->
	<div class="flex flex-col gap-3 min-[620px]:flex-row min-[620px]:items-end">
		<div class="min-w-0 flex-1">
			<SectionIntro title="Actividad del catálogo" description="Descubre qué materiales interesan más, qué buscan los clientes y cuántas cotizaciones llegan a WhatsApp." />
		</div>
		<div class="flex shrink-0 flex-row-reverse items-center justify-end gap-3 min-[620px]:flex-col min-[620px]:items-end min-[620px]:gap-1">
			<button type="button" class="flex min-h-11 items-center justify-center gap-2 rounded-pill border-[1.2px] border-border px-3 font-semibold disabled:opacity-60 min-[620px]:min-h-12 min-[620px]:px-[22px]" disabled={refreshing} onclick={onrefresh} aria-label="Actualizar la actividad">
				<Icon name="refresh_rounded" size={22} /><span>{refreshing ? 'Actualizando…' : 'Actualizar'}</span>
			</button>
			{#if updatedAt}<p class="text-body-sm text-muted" data-testid="analytics-updated">Actualizado a las {formatAuditClock(updatedAt)}</p>{/if}
		</div>
	</div>
	{#if error !== null}
		<ErrorCard title="No se pudieron leer las métricas" message={error} detail={errorDetail} onretry={onretry} fullPage={false} />
	{:else if summary === null}
		<div class="flex min-h-[300px] items-center justify-center" role="status" aria-label="Cargando la actividad"><Spinner size={36} /></div>
	{:else}
		{#if summary.totalEvents === 0}
			<div class="mt-6 rounded-card border border-border bg-surface px-4 py-12 text-center">
				<Icon name="query_stats_outlined" size={32} class="mx-auto text-rose-deep" />
				<p class="mt-3 text-title-md">Aún no hay actividad en los últimos {summary.windowDays} días.</p>
			</div>
		{:else}
			<p class="mt-[18px] rounded-[16px] bg-pink-soft p-[18px] text-body-lg">
				Resumen anónimo de los últimos {summary.windowDays} días. Solo se guardan conteos diarios; no se guardan nombres, teléfonos, direcciones ni textos de personalización.
			</p>
			<div class="mt-[18px] grid gap-3" style:grid-template-columns="repeat({metricColumns}, minmax(0, 1fr))">
				{#each metrics as metric (metric.label)}
					<div class="flex flex-col items-start gap-2 rounded-card border border-border bg-surface p-4 min-[620px]:flex-row min-[620px]:items-center min-[620px]:gap-3" data-testid="analytics-metric">
						<span class="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-pink-soft"><Icon name={metric.icon} size={22} /></span>
						<span class="min-w-0">
							<span class="block font-display text-headline-md">{metric.value}</span>
							<span class="block text-[13px] leading-[1.3] text-ink [overflow-wrap:anywhere]">{metric.label}</span>
							<span class="mt-0.5 block text-[13px] leading-[1.3] text-muted [overflow-wrap:anywhere]">{metric.help}</span>
						</span>
					</div>
				{/each}
			</div>
			<div class="mt-5 grid gap-4" style:grid-template-columns="repeat({rankColumns}, minmax(0, 1fr))">
				{#each rankings as card (card.title)}
					<div class="min-w-0 rounded-card border border-border bg-surface p-[18px]">
						<h2 class="text-title-md">{card.title}</h2>
						<p class="text-[13px] text-muted">{card.help}</p>
						{#if card.rows.length === 0}
							<p class="py-[18px] text-body-lg">{card.empty}</p>
						{:else}
							<ol class="mt-3">
								{#each card.rows as row, index (row.label)}
									<li class={['flex items-center py-2', index > 0 ? 'border-t border-border' : '']}>
										<span class="w-7 shrink-0 text-[13px]" aria-hidden="true">{index + 1}.</span>
										<span class="min-w-0 flex-1 text-body-md"><span class="line-clamp-2 [overflow-wrap:anywhere]">{row.label}</span><span aria-hidden="true" class="mt-1 block h-1 rounded-full bg-rose" style:width={(100 * row.count) / Math.max(1, card.rows[0].count) + '%'}></span></span>
										<span class="ml-2 shrink-0 rounded-pill border border-border px-3 py-1 text-[13px]">{number.format(row.count)}</span>
									</li>
								{/each}
							</ol>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
		{#if summary.truncated}
			<p class="mt-4 rounded-[16px] bg-pink-soft p-4 text-body-sm" role="status">Hay más datos de los que se pudieron leer. Las cifras pueden estar incompletas.</p>
		{/if}
	{/if}
</div>

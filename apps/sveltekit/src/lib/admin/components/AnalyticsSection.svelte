<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { completionRate, type AnalyticsSummary, type Rank } from '../analytics.ts';
	import ErrorCard from './ErrorCard.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';

	interface Props {
		summary: AnalyticsSummary | null;
		error: string | null;
		onretry: () => void;
	}
	let { summary, error, onretry }: Props = $props();
	let width = $state(0);
	const metricColumns = $derived(width >= 1000 ? 3 : width >= 620 ? 2 : 1);
	const rankColumns = $derived(width >= 980 ? 3 : width >= 640 ? 2 : 1);
	const metrics = $derived<{ label: string; value: string; icon: IconName }[]>(
		summary === null
			? []
			: [
					{ label: 'Vistas de productos', value: String(summary.counts.product_view), icon: 'visibility_outlined' },
					{ label: 'Productos agregados', value: String(summary.counts.product_added), icon: 'add_shopping_cart_outlined' },
					{ label: 'Aperturas de WhatsApp', value: String(summary.counts.quote_sent), icon: 'send_outlined' },
					{ label: 'Cotizaciones abandonadas', value: String(summary.counts.quote_abandoned), icon: 'remove_shopping_cart_outlined' },
					{ label: 'Búsquedas sin resultado', value: String(summary.counts.zero_result_search), icon: 'search_off_rounded' },
					{ label: 'Paso a WhatsApp estimado', value: `${(completionRate(summary) * 100).toFixed(1)}%`, icon: 'insights_outlined' }
				]
	);
	const rankings = $derived<{ title: string; empty: string; rows: Rank[] }[]>(
		summary === null
			? []
			: [
					{ title: 'Productos más vistos', empty: 'Todavía no hay vistas registradas.', rows: summary.topViewedProducts },
					{ title: 'Productos más agregados', empty: 'Todavía no hay agregados registrados.', rows: summary.topAddedProducts },
					{ title: 'Productos que buscan y faltan', empty: 'No hay búsquedas sin resultado.', rows: summary.topMissingSearches }
				]
	);
</script>

<div bind:clientWidth={width} class="mx-auto max-w-[1280px] px-6 pt-[26px] pb-20" data-testid="admin-analytics">
	{#if error !== null}
		<ErrorCard title="No se pudieron leer las métricas" message={error} onretry={onretry} fullPage={false} />
	{:else if summary === null}
		<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
	{:else}
		<SectionIntro eyebrow="Comportamiento de clientes" title="Actividad del catálogo" description="Descubre qué materiales interesan más, qué buscan los clientes y cuántas cotizaciones llegan a WhatsApp." />
		<p class="mt-[18px] rounded-[16px] bg-pink-soft p-[18px] text-body-lg">
			Resumen anónimo de los últimos {summary.windowDays} días. Solo se guardan conteos diarios; no se guardan nombres, teléfonos, direcciones ni textos de personalización.
		</p>
		<div class="mt-[18px] grid gap-3" style:grid-template-columns="repeat({metricColumns}, minmax(0, 1fr))">
			{#each metrics as metric (metric.label)}
				<div class="flex items-center rounded-card border border-border bg-surface p-4" data-testid="analytics-metric">
					<span class="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[13px] bg-pink-soft"><Icon name={metric.icon} size={22} /></span>
					<span class="ml-3 min-w-0">
						<span class="block text-title-lg">{metric.value}</span>
						<span class="block text-body-sm text-muted">{metric.label}</span>
					</span>
				</div>
			{/each}
		</div>
		<div class="mt-5 grid gap-4" style:grid-template-columns="repeat({rankColumns}, minmax(0, 1fr))">
			{#each rankings as card (card.title)}
				<div class="rounded-card border border-border bg-surface p-[18px]">
					<h2 class="text-title-md">{card.title}</h2>
					{#if card.rows.length === 0}
						<p class="py-[18px] text-body-lg">{card.empty}</p>
					{:else}
						<ol class="mt-3">
							{#each card.rows as row, index (row.label)}
								<li class={['flex items-center py-2', index > 0 ? 'border-t border-border' : '']}>
									<span class="w-7 text-body-sm">{index + 1}.</span>
									<span class="line-clamp-2 min-w-0 flex-1 text-body-lg">{row.label}</span>
									<span class="ml-2 rounded-pill border border-border px-3 py-1 text-[13px]">{row.count}</span>
								</li>
							{/each}
						</ol>
					{/if}
				</div>
			{/each}
		</div>
		<p class="mt-4 text-right text-body-sm text-muted">{summary.totalEvents} eventos válidos incluidos en este resumen.</p>
	{/if}
</div>

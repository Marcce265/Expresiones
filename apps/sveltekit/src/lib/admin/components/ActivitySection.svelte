<script lang="ts">
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { tileImage } from '#lib/catalog/visual.ts';
	import Photo, { productLook, toneFor } from './ee/Photo.svelte';
	import personaje from '../assets/saludo-personaje.webp';
	import type { AnalyticsSummary } from '../analytics.ts';

	interface Props {
		summary: AnalyticsSummary | null;
		error: string | null;
		products: readonly CatalogProduct[] | null;
		onretry: () => void;
	}
	let { summary, error, products, onretry }: Props = $props();

	const letters = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
	const bySlug = $derived(new Map((products ?? []).map((product) => [product.id, product])));
	const best = $derived((summary?.topViewedProducts ?? []).slice(0, 3));
	const week = $derived(summary?.dailyQuotes ?? []);
	const weekTotal = $derived(week.reduce((sum, day) => sum + day.count, 0));
	const peak = $derived(Math.max(0, ...week.map((day) => day.count)));
	const missing = $derived((summary?.topMissingSearches ?? []).slice(0, 8));
	const weekday = (iso: string) => letters[new Date(`${iso}T12:00:00Z`).getUTCDay()];
	const visitsWeek = $derived(summary?.dailyVisits ?? []);
	const visitsPeak = $derived(Math.max(0, ...visitsWeek.map((day) => day.count)));
	const funnel = $derived(summary?.funnel ?? []);
	const funnelPeak = $derived(Math.max(0, ...funnel.map((step) => step.count)));
	const sources = $derived((summary?.topSources ?? []).slice(0, 6));
	const devices = $derived(summary?.devices ?? []);
	const categories = $derived((summary?.topCategories ?? []).slice(0, 6));
	const searches = $derived((summary?.topSearches ?? []).slice(0, 8));
	const share = (count: number, peak: number) => (peak === 0 ? 0 : Math.max(count > 0 ? 3 : 0, Math.round((count / peak) * 100)));
</script>

{#snippet dayBars(days: { day: string; count: number }[], top: number, label: string)}
	<div class="bars" aria-label={label}>
		{#each days as day (day.day)}
			<div class="bar" title={day.day}>
				<b>{day.count}</b><i style:height="{top === 0 ? 0 : Math.max(3, Math.round((day.count / top) * 60))}px"></i>{weekday(day.day)}
			</div>
		{/each}
	</div>
{/snippet}

{#snippet hbars(rows: { label: string; count: number }[], empty: string, testid: string)}
	{#each rows as row (row.label)}
		{@const peak = Math.max(0, ...rows.map((item) => item.count))}
		<div class="hbar" data-testid={testid}>
			<span>{row.label}</span><strong>{row.count}</strong>
			<div class="track" aria-hidden="true"><i style:width="{share(row.count, peak)}%"></i></div>
		</div>
	{:else}
		<p class="caption">{empty}</p>
	{/each}
{/snippet}

<div class="ee-page" data-testid="admin-activity">
	<div class="welcome">
		<div class="avatar" role="img" aria-label="Personaje de Expresiones Eternas" style:background-image="url({personaje})"></div>
		<div>
			<h1 class="brand admin-section-title" tabindex="-1">Hola, Expresiones</h1>
			<p class="caption">Actividad de tu tienda · Últimos {summary?.windowDays ?? 30} días</p>
		</div>
	</div>
	{#if error && summary === null}
		<div class="stack">
			<div class="block" role="alert" data-testid="activity-error">
				<h2>No se pudo cargar la actividad</h2>
				<p class="caption">{error}</p>
				<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
			</div>
		</div>
	{:else if summary === null}
		<div class="stack"><div class="block"><p class="caption" role="status">Cargando la actividad…</p></div></div>
	{:else}
		<div class="stack activity-stack">
			<div class="block" data-testid="activity-views">
				<h2>¿Qué miran más?</h2>
				{#each best as item (item.label)}
					{@const product = item.key ? bySlug.get(item.key) : undefined}
					<div class="rank">
						<Photo src={product ? tileImage(product, null) : null} label={item.label} emoji={product ? productLook(product).emoji : '🌷'} tone={product ? productLook(product).tone : toneFor(item.key ?? item.label)} decorative />
						<b>{item.label}</b><strong>{item.count}</strong>
					</div>
				{:else}
					<p class="caption">Aún no hay visitas registradas en este periodo.</p>
				{/each}
			</div>
			<div class="block" data-testid="activity-quotes">
				<h2>¿Cuántas cotizaciones llegaron?</h2>
				<div class="metric">{weekTotal}</div>
				<p class="caption">En los últimos 7 días</p>
				{@render dayBars(week, peak, 'Cotizaciones por día')}
			</div>
			<div class="block" data-testid="activity-visits">
				<h2>Visitas</h2>
				<div class="metric">{summary.counts.visit}</div>
				<p class="caption">En los últimos {summary.windowDays} días · abajo, los últimos 7 días</p>
				{@render dayBars(visitsWeek, visitsPeak, 'Visitas por día')}
			</div>
			<div class="block block-wide" data-testid="activity-funnel">
				<h2>¿Cuántos llegan a cotizar?</h2>
				<p class="caption">De los últimos {summary.windowDays} días: desde que entran hasta que nos escriben.</p>
				{#each funnel as step, index (step.event)}
					<div class="hbar" class:last={index === funnel.length - 1} data-testid="funnel-step">
						<span>{step.label}</span><strong>{step.count}</strong>
						<div class="track" aria-hidden="true"><i style:width="{share(step.count, funnelPeak)}%"></i></div>
					</div>
				{/each}
			</div>
			<div class="block" data-testid="activity-sources">
				<h2>¿De dónde llegan?</h2>
				{@render hbars(sources, 'Aún no sabemos de dónde llegan.', 'source-row')}
			</div>
			<div class="block" data-testid="activity-devices">
				<h2>¿Desde qué lo ven?</h2>
				{@render hbars(devices, '', 'device-row')}
			</div>
			<div class="block" data-testid="activity-categories">
				<h2>Categorías más vistas</h2>
				{@render hbars(categories, 'Aún no hay categorías vistas en este periodo.', 'category-row')}
			</div>
			<div class="block" data-testid="activity-searches">
				<h2>Lo que más buscan</h2>
				{#if searches.length}
					<div class="tags">
						{#each searches as item (item.label)}<span>{item.label} <b>{item.count}</b></span>{/each}
					</div>
				{:else}
					<p class="caption">Aún no hay búsquedas en este periodo.</p>
				{/if}
			</div>
			<div class="block" data-testid="activity-missing">
				<h2>¿Qué buscan y no tenemos?</h2>
				{#if missing.length}
					<div class="tags">
						{#each missing as item (item.label)}<span>{item.label} <b>{item.count}</b></span>{/each}
					</div>
				{:else}
					<p class="caption">Ninguna búsqueda sin resultados en este periodo.</p>
				{/if}
			</div>
			{#if summary.truncated}<p class="caption">Hay más actividad de la que se pudo leer; las cifras pueden estar incompletas.</p>{/if}
		</div>
	{/if}
</div>

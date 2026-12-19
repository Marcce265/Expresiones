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
</script>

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
				<div class="bars" aria-label="Cotizaciones por día">
					{#each week as day (day.day)}
						<div class="bar" title={day.day}>
							<b>{day.count}</b><i style:height="{peak === 0 ? 0 : Math.max(3, Math.round((day.count / peak) * 60))}px"></i>{weekday(day.day)}
						</div>
					{/each}
				</div>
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

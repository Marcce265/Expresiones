<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { metrics } from '#lib/metrics/client.ts';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import CartLines from '#lib/components/cart/CartLines.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { resolveQuoteLines, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';

	const nextSteps: { icon: IconName; label: string }[] = [
		{ icon: 'person_outline_rounded', label: 'Datos de contacto' },
		{ icon: 'local_shipping_outlined', label: 'Recojo o envío por Shalom' },
		{ icon: 'calendar_today_outlined', label: 'Fecha disponible' }
	];

	const catalog = $derived(catalogStore.catalog);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const resolved = $derived<ResolvedQuoteLine[]>(resolveQuoteLines(cartStore.lines, productsById));
	const loading = $derived(catalog === null && catalogStore.status !== 'error' && cartStore.lines.length > 0);
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');
	onMount(() => metrics.recordCartView());
</script>

<svelte:head>
	<title>Carrito · Expresiones</title>
</svelte:head>

<!-- El pie queda abajo aunque haya poco contenido (`Align.bottomCenter` de Flutter). -->
<div class="flex min-h-[calc(100svh-60px)] flex-col md:min-h-[calc(100svh-69px)] lg:min-h-svh">
<div class={['mx-auto w-full max-w-storefront flex-1 px-5 pt-3', resolved.length > 0 ? 'pb-10' : 'pb-4']}>
	<Breadcrumb items={[{ label: 'Carrito' }]} onBack={() => goBack('/')}>
		{#snippet trailing()}
			{#if resolved.length > 0}
				<span class="surface-sunken rounded-full px-3 py-[7px] text-label-md text-muted" data-testid="cart-count">
					{resolved.length} {resolved.length === 1 ? 'producto' : 'productos'}
				</span>
			{/if}
		{/snippet}
	</Breadcrumb>

	<div class="mt-4">
		{#if loading}
			<div class="h-[180px] animate-pulse rounded-card surface-sunken" aria-hidden="true"></div>
		{:else if resolved.length === 0}
			<EmptyState
				icon="shopping_bag_outlined"
				title={text(StorefrontText.quoteEmptyTitle) || 'Tu cotización está vacía'}
				message={text(StorefrontText.quoteEmptyBody) || 'Explora el catálogo y agrega los materiales que quieras consultar.'}
			>
				{#snippet action()}
					<a href="/catalogo?categoria=materials" class="btn-filled"><Icon name="grid_view_rounded" size={18} />Explorar catálogo</a>
				{/snippet}
			</EmptyState>
		{:else}
			<div class="@container">
				<div class="flex flex-col gap-[18px] @min-[940px]:flex-row @min-[940px]:items-start @min-[940px]:gap-7">
					<div class="min-w-0 @min-[940px]:flex-[7_1_0%]">
					<section class="surface-relief rounded-[22px] p-[18px]" data-testid="cart-lines">
						<h1 class="text-title-md">Tu pedido</h1>
						<CartLines {resolved} {productsById} />
					</section>
					</div>

					<div class="min-w-0 @min-[940px]:flex-[3_1_0%]">
					<section class="surface-relief rounded-[22px] p-[22px]" data-testid="cart-next">
						<div class="flex items-center">
							<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-soft text-rose-deep"><Icon name="arrow_forward_rounded" size={21} /></span>
							<div class="ml-3 min-w-0">
								<h2 class="text-title-lg">Siguiente: datos para coordinar</h2>
								<p class="text-body-sm text-muted">Elige cómo recibir tu cotización y la fecha que prefieres.</p>
							</div>
						</div>
						<hr class="my-[18px] h-px border-0 bg-[#e6d8cf]" />
						{#each nextSteps as step, index (step.label)}
							<div class={['flex items-center', index > 0 ? 'mt-3' : '']}>
								<Icon name={step.icon} size={20} class="text-rose/70" />
								<span class="ml-[10px] text-body-md">{step.label}</span>
							</div>
						{/each}
						<a
							href="/coordinar"
							class="btn-filled mt-[22px] w-full"
							data-testid="continue-quote"
							onclick={(event) => {
								event.preventDefault();
								void goto('/coordinar');
							}}
						>
							Continuar con la cotización
						</a>
						<a
							href="/catalogo?categoria=materials"
							class="mt-2 flex min-h-11 w-full items-center justify-center surface-relief rounded-full px-4 py-[10px] text-[13.5px] font-semibold text-rose-deep"
							onclick={(event) => {
								event.preventDefault();
								void goto('/catalogo?categoria=materials');
							}}>Agregar más productos</a
						>
					</section>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>

<StoreFooter />
</div>

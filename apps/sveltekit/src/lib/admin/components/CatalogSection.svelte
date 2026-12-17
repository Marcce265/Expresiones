<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import AdminProductCard from './AdminProductCard.svelte';
	import ErrorCard from './ErrorCard.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';
	import { globalOrderAfterMove, moveItem } from '../data.ts';
	import { countModuleProducts, productHaystack } from '../search.ts';
	import { editableModules, moduleLabels, type ModuleKey } from '../types.ts';

	interface Props {
		products: readonly CatalogProduct[] | null;
		error: string | null;
		module: ModuleKey;
		query: string;
		onmodule: (module: ModuleKey) => void;
		onquery: (query: string) => void;
		onretry: () => void;
		onedit: (slug: string) => void;
		onreorder: (globalSlugs: string[]) => Promise<void>;
	}
	let { products, error, module, query, onmodule, onquery, onretry, onedit, onreorder }: Props = $props();

	const icons: Record<string, IconName> = { materials: 'auto_awesome_rounded', korean_paper: 'yard_rounded', crowns: 'workspace_premium_rounded' };
	let reorderMode = $state(false);
	let saving = $state(false);
	// svelte-ignore state_referenced_locally
	let draft = $state(query);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let width = $state(0);
	let dragging: string | null = null;

	$effect(() => {
		draft = query;
	});

	const compact = $derived(width < 600);
	const visible = $derived((products ?? []).filter((product) => product.attributes.mergedInto === undefined));
	const ordered = $derived(
		visible
			.filter((product) => product.category === module)
			.filter((product) => query === '' || productHaystack(product).includes(query))
			.sort((a, b) => a.sortOrder - b.sortOrder || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1))
	);
	const maxExtent = $derived(compact ? 210 : 260);
	const gap = $derived(compact ? 12 : 16);
	const columns = $derived(Math.max(1, Math.ceil((width - (compact ? 32 : 56)) / (maxExtent + gap))));

	function onInput(value: string) {
		draft = value;
		clearTimeout(timer);
		timer = setTimeout(() => onquery(value.trim().toLowerCase()), 250);
	}

	async function persist(moduleSlugs: string[]) {
		if (saving) return;
		saving = true;
		try {
			const all = visible.slice().sort((a, b) => a.sortOrder - b.sortOrder || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)).map((product) => product.id);
			await onreorder(globalOrderAfterMove(all, moduleSlugs));
		} finally {
			saving = false;
		}
	}
	function move(index: number, target: number) {
		if (target < 0 || target > ordered.length - 1 || target === index) return;
		void persist(moveItem(ordered.map((product) => product.id), index, target));
	}
	function dropOn(target: string) {
		const slugs = ordered.map((product) => product.id);
		const from = dragging === null ? -1 : slugs.indexOf(dragging);
		const to = slugs.indexOf(target);
		dragging = null;
		if (from < 0 || to < 0 || from === to) return;
		void persist(moveItem(slugs, from, to));
	}
	function toggleReorder() {
		reorderMode = !reorderMode;
		if (reorderMode) {
			clearTimeout(timer);
			draft = '';
			onquery('');
		}
	}
	const countText = $derived(countModuleProducts(ordered.length, module));
</script>

<div bind:clientWidth={width} data-testid="admin-catalog">
	{#if error}
		<ErrorCard title="No se pudo leer el catálogo" message={error} {onretry} fullPage={false} />
	{:else if products === null}
		<div class="flex min-h-[320px] items-center justify-center"><Spinner size={36} /></div>
	{:else}
		<div class="mx-auto max-w-[1180px]" style:padding={compact ? '14px 16px 12px' : '22px 28px 12px'}>
			<SectionIntro eyebrow="Catálogo administrativo" title={`Catálogo de ${moduleLabels[module]}`} {compact} />
			<div class={['flex gap-2 overflow-x-auto [scrollbar-width:none]', compact ? 'mt-3' : 'mt-4']} role="group" aria-label="Módulos del catálogo">
				{#each editableModules as key (key)}
					{@const selected = module === key}
					<button
						type="button"
						aria-pressed={selected}
						class={['flex shrink-0 items-center rounded-pill border px-[10px] py-[7px] text-[14px]', selected ? 'border-rose bg-rose font-normal text-white' : 'border-border bg-surface font-normal text-ink']}
						onclick={() => {
							if (selected) return;
							clearTimeout(timer);
							reorderMode = false;
							draft = '';
							onmodule(key);
						}}
					>
						<Icon name={icons[key]} size={16} class={selected ? 'text-white' : 'text-muted'} />
						<span class="mr-1 ml-2">{moduleLabels[key]}</span>
					</button>
				{/each}
			</div>
			{#snippet reorderButton()}
				<button
					type="button"
					class="flex h-14 items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold disabled:text-muted/60"
					disabled={ordered.length < 2 || saving}
					onclick={toggleReorder}
				>
					{#if saving}<Spinner size={16} />{:else}<Icon name={reorderMode ? 'check_rounded' : 'swap_vert_rounded'} size={20} />{/if}
					{reorderMode ? 'Listo' : 'Reordenar'}
				</button>
			{/snippet}
			<div class={['flex items-center gap-3', compact ? 'mt-3' : 'mt-4']}>
				<div class="relative flex h-14 min-w-0 flex-1 items-center rounded-input border border-border bg-surface focus-within:border-[1.4px] focus-within:border-rose">
					<span class="flex w-12 shrink-0 justify-center" aria-hidden="true"><Icon name="search_rounded" size={24} /></span>
					<input
						type="search"
						class="min-w-0 flex-1 bg-transparent py-[15px] text-[16px] leading-[22px] outline-none placeholder:text-muted disabled:cursor-not-allowed [&::-webkit-search-cancel-button]:hidden"
						placeholder={reorderMode ? 'Búsqueda desactivada mientras reordenas' : `Buscar en ${moduleLabels[module].toLowerCase()}...`}
						aria-label="Buscar en el catálogo"
						value={draft}
						disabled={reorderMode}
						oninput={(event) => onInput(event.currentTarget.value)}
					/>
					{#if query !== ''}
						<button type="button" class="mr-1 flex h-10 w-10 items-center justify-center" title="Limpiar búsqueda" aria-label="Limpiar búsqueda" onclick={() => { clearTimeout(timer); draft = ''; onquery(''); }}><Icon name="close_rounded" size={24} /></button>
					{/if}
				</div>
				{#if !compact}
					<p class="flex h-14 items-center rounded-[16px] border border-border bg-surface px-[18px] text-label-lg" data-testid="admin-count">{countText}</p>
					{@render reorderButton()}
				{/if}
			</div>
			{#if compact}
				<div class="mt-2 flex items-center gap-2">
					<p class="flex-1 text-body-sm text-muted" data-testid="admin-count">{countText}</p>
					{@render reorderButton()}
				</div>
			{/if}
			{#if reorderMode}
				<div class="mt-[10px] flex items-center gap-2 rounded-[12px] border border-border bg-surface px-[14px] py-[10px]">
					<Icon name="touch_app_rounded" size={18} class="text-muted" />
					<p class="flex-1 text-body-sm">Arrastra una tarjeta o usa las flechas. El orden se guarda solo y los productos nuevos van al final.</p>
				</div>
			{/if}
		</div>
		{#if ordered.length === 0}
			<ErrorCard
				title={query === '' ? `Sin ${moduleLabels[module].toLowerCase()}` : 'No hay resultados'}
				message={query === '' ? 'Aún no hay productos en este módulo. Toca "+ Nuevo producto" para crear el primero.' : 'Prueba con otra búsqueda.'}
				fullPage={false}
			/>
		{:else}
			<div
				class="grid"
				style:grid-template-columns="repeat({columns}, minmax(0, 1fr))"
				style:grid-auto-rows="{compact ? 250 : 304}px"
				style:gap="{gap}px"
				style:padding="4px {compact ? 16 : 28}px 110px"
			>
				{#each ordered as product, index (product.id)}
					<AdminProductCard
						{product}
						{compact}
						reorder={reorderMode}
						busy={saving}
						canUp={index > 0}
						canDown={index < ordered.length - 1}
						onedit={() => onedit(product.id)}
						onup={() => move(index, index - 1)}
						ondown={() => move(index, index + 1)}
						ondragstart={() => (dragging = product.id)}
						ondrop={() => dropOn(product.id)}
						ontouchdrop={dropOn}
					/>
				{/each}
			</div>
		{/if}
	{/if}
</div>

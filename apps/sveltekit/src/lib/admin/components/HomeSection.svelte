<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import SectionIntro from './SectionIntro.svelte';

	interface Props {
		description: string;
		heroTitle: string;
		heroSubtitle: string;
		heroImage: string;
		productCount: number;
		onsearch: (query: string) => void;
		onhero: () => void;
		oncatalog: () => void;
		oncart: () => void;
		onsettings: () => void;
		onanalytics: () => void;
	}
	let { description, heroTitle, heroSubtitle, heroImage, productCount, onsearch, onhero, oncatalog, oncart, onsettings, onanalytics }: Props = $props();
	let query = $state('');
	let width = $state(0);
	const compact = $derived(width < 720);
	const heroCompact = $derived(width - (compact ? 32 : 64) < 760);
	const suggestions = ['Editar portada', 'Buscar producto', 'Configurar fechas', 'Formulario del carrito'];
	const actions = $derived<{ icon: IconName; title: string; text: string; label: string; go: () => void }[]>([
		{ icon: 'grid_view_rounded', title: 'Catálogo', text: `${productCount} productos. Edita imágenes, textos, precios, stock y variantes.`, label: 'Abrir catálogo', go: oncatalog },
		{ icon: 'shopping_bag_outlined', title: 'Carrito y entrega', text: 'Configura formulario, ubicaciones, mapas y calendarios de entrega.', label: 'Configurar carrito', go: oncart },
		{ icon: 'text_fields_rounded', title: 'Contenido de la web', text: 'Actualiza los textos públicos, WhatsApp, ayuda y privacidad.', label: 'Editar contenido', go: onsettings },
		{ icon: 'query_stats_outlined', title: 'Actividad', text: 'Revisa búsquedas, consultas y señales de interés del catálogo.', label: 'Ver actividad', go: onanalytics }
	]);
</script>

<div bind:clientWidth={width} data-testid="admin-home">
	<div class="mx-auto max-w-[1240px]" style:padding={compact ? '18px 16px 42px' : '30px 32px 42px'}>
		<SectionIntro eyebrow="Administración de Expresiones" title="Modo administrador" {description} />
		<div class={compact ? 'mt-[18px]' : 'mt-6'}></div>
		<div class="flex min-h-14 items-center rounded-input border border-border bg-surface focus-within:border-[1.4px] focus-within:border-rose">
			<span class="flex w-12 shrink-0 justify-center" aria-hidden="true"><Icon name="search_rounded" size={24} /></span>
			<input
				class="min-w-0 flex-1 bg-transparent py-[15px] text-[16px] leading-[22px] outline-none placeholder:text-muted"
				placeholder="¿Qué quieres editar? Ej.: fecha, producto o portada"
				aria-label="¿Qué quieres editar?"
				bind:value={query}
				onkeydown={(event) => event.key === 'Enter' && onsearch(query)}
			/>
			<button type="button" class="mr-1 flex h-11 w-11 items-center justify-center" title="Buscar en administración" aria-label="Buscar en administración" onclick={() => onsearch(query)}><Icon name="arrow_forward_rounded" size={24} /></button>
		</div>
		<div class="mt-3 flex flex-wrap gap-2">
			{#each suggestions as suggestion (suggestion)}
				<button type="button" class="rounded-pill border border-border bg-surface px-3 py-[7px] text-label-lg font-medium" onclick={() => { query = suggestion; onsearch(suggestion); }}>{suggestion}</button>
			{/each}
		</div>
		<div class={compact ? 'mt-5' : 'mt-7'}></div>
		<div class="overflow-hidden rounded-[24px] border border-border bg-surface">
			<div class={heroCompact ? '' : 'flex h-80'}>
				<div class={['relative', heroCompact ? 'h-[220px]' : 'order-2 flex-[6]']}>
					{#if heroImage}
						<img src={heroImage} alt="" class="absolute inset-0 h-full w-full object-cover" />
					{:else}
						<div class="absolute inset-0 flex items-center justify-center bg-pink-soft"><Icon name="image_outlined" size={42} /></div>
					{/if}
					<button type="button" class="absolute top-[14px] right-[14px] flex h-11 w-11 items-center justify-center rounded-[13px] bg-ink text-white" title="Cambiar portada" aria-label="Cambiar portada" onclick={onhero}><Icon name="edit_rounded" size={24} /></button>
				</div>
				<div class={['flex flex-col justify-center', heroCompact ? 'p-5' : 'flex-[5] p-[30px]']}>
					<p class="text-label-md tracking-[1.1px] text-muted">PORTADA PÚBLICA</p>
					<h2 class="mt-[10px] font-display text-headline-md">{heroTitle}</h2>
					<p class="mt-2 text-body-md text-muted">{heroSubtitle}</p>
					<button type="button" class="mt-[18px] flex min-h-12 w-fit items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={onhero}><Icon name="edit_outlined" size={19} />Editar portada</button>
				</div>
			</div>
		</div>
		<h2 class={['text-title-lg', compact ? 'mt-5' : 'mt-7']}>Accesos rápidos</h2>
		<div class={['mt-3 grid gap-[14px]', compact ? 'grid-cols-1' : 'grid-cols-2']}>
			{#each actions as action (action.title)}
				<button type="button" class="flex items-center rounded-[18px] border border-border bg-surface p-[22px] text-left" aria-label="{action.title}. {action.text} {action.label}" onclick={action.go}>
					<span class="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px] border border-border bg-canvas"><Icon name={action.icon} size={24} /></span>
					<span class="mx-4 min-w-0 flex-1">
						<span class="block text-title-md">{action.title}</span>
						<span class="mt-1 line-clamp-2 block text-body-sm">{action.text}</span>
					</span>
					<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-canvas"><Icon name="arrow_forward_rounded" size={18} /></span>
				</button>
			{/each}
		</div>
	</div>
</div>

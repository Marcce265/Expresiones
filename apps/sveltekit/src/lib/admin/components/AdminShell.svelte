<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	import type { SectionKey } from '../types.ts';

	interface Props {
		email: string;
		section: SectionKey;
		/** Pantalla actual: al cambiar vuelve al principio. */
		view: string;
		showFab: boolean;
		onselect: (section: SectionKey) => void;
		onsettings: () => void;
		oncapacity: () => void;
		onanalytics: () => void;
		onpassword: () => void;
		onsignout: () => void;
		onnew: () => void;
		children: Snippet;
	}
	let { email, section, view, showFab, onselect, onsettings, oncapacity, onanalytics, onpassword, onsignout, onnew, children }: Props = $props();

	const destinations: { key: SectionKey; label: string; outline: IconName; filled: IconName }[] = [
		{ key: 'home', label: 'Inicio', outline: 'home_outlined', filled: 'home_rounded' },
		{ key: 'catalog', label: 'Catálogo', outline: 'grid_view_outlined', filled: 'grid_view_rounded' },
		{ key: 'cart', label: 'Carrito', outline: 'shopping_bag_outlined', filled: 'shopping_bag_rounded' },
		{ key: 'audit', label: 'Auditoría', outline: 'history_outlined', filled: 'history_rounded' }
	];
	let menuOpen = $state(false);
	let main: HTMLElement | undefined = $state();
	$effect(() => {
		void view;
		main?.scrollTo({ top: 0 });
	});
	const initial = $derived(email.trim() === '' ? 'A' : email.trim()[0].toUpperCase());
</script>

<svelte:window onclick={() => (menuOpen = false)} />

<div class="flex h-dvh flex-col" data-testid="admin-shell">
	<header class="flex h-[72px] shrink-0 items-center border-b-[0.8px] border-border bg-surface pr-4 pl-4 min-[700px]:pl-6">
		<div class="flex items-center">
			<span class="font-display text-headline-sm font-semibold italic">Expresiones</span>
			<span class="ml-[10px] hidden rounded-pill bg-pink-soft px-[9px] py-[5px] text-[9px] leading-[1.2] font-medium tracking-[0.9px] min-[700px]:inline">ADMINISTRACIÓN</span>
		</div>
		<div class="ml-auto flex items-center">
			{#each [{ tip: 'Contenido de la web', icon: 'settings_outlined', action: onsettings }, { tip: 'Días de entrega', icon: 'calendar_month_outlined', action: oncapacity }, { tip: 'Actividad del catálogo', icon: 'query_stats_outlined', action: onanalytics }] as item (item.tip)}
				<button type="button" class="mx-0.5 flex h-11 w-11 items-center justify-center rounded-[13px] bg-pink-soft" title={item.tip} aria-label={item.tip} onclick={item.action}>
					<Icon name={item.icon as IconName} size={20} />
				</button>
			{/each}
			<div class="relative ml-1">
				<button
					type="button"
					class="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-ink text-label-lg text-white"
					title="Cuenta administrativa"
					aria-label="Cuenta administrativa {initial}"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={(event) => {
						event.stopPropagation();
						menuOpen = !menuOpen;
					}}>{initial}</button
				>
				{#if menuOpen}
					<div class="absolute top-[54px] right-0 z-50 w-[260px] rounded-[16px] bg-surface py-2 shadow-[0_6px_24px_rgba(0,0,0,0.2)]" role="menu">
						{#if email}<p class="max-w-[240px] truncate px-4 py-3 text-body-sm text-muted">{email}</p>{/if}
						<hr class="my-1 border-border" />
						<button type="button" role="menuitem" class="flex w-full items-center gap-4 px-4 py-3 text-left text-[16px]" onclick={onpassword}><Icon name="password_rounded" size={24} />Cambiar contraseña</button>
						<button type="button" role="menuitem" class="flex w-full items-center gap-4 px-4 py-3 text-left text-[16px]" onclick={onsignout}><Icon name="logout_rounded" size={24} />Cerrar sesión</button>
					</div>
				{/if}
			</div>
		</div>
	</header>

	<div class="flex min-h-0 flex-1">
		<aside class="hidden w-64 shrink-0 flex-col border-r border-border bg-surface px-4 pt-6 pb-5 lg:flex" aria-label="Navegación de administración">
			<div class="flex items-center px-2">
				<span class="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-border bg-canvas text-[18px]" aria-hidden="true">🌸</span>
				<div class="ml-[10px] min-w-0">
					<p class="text-title-md font-bold">Expresiones</p>
					<p class="text-[11px] leading-[1.45] text-muted">Modo administrador</p>
				</div>
			</div>
			<nav class="mt-7 flex flex-col gap-1.5">
				{#each destinations as item (item.key)}
					{@const selected = section === item.key}
					<button
						type="button"
						aria-current={selected ? 'page' : undefined}
						class={['flex items-center rounded-[14px] px-[14px] py-[13px] text-left text-label-lg', selected ? 'bg-pink-soft font-bold text-rose-deep' : 'font-semibold text-ink hover:bg-canvas']}
						onclick={() => onselect(item.key)}
					>
						<Icon name={selected ? item.filled : item.outline} size={21} class={selected ? 'text-rose-deep' : 'text-muted'} />
						<span class="ml-[13px]">{item.label}</span>
					</button>
				{/each}
			</nav>
			<div class="mt-auto flex items-center rounded-[16px] border border-border bg-canvas p-[14px]">
				<Icon name="shield_outlined" size={20} class="text-muted" />
				<div class="ml-[10px] min-w-0">
					<p class="text-label-sm font-bold">Sesión protegida</p>
					<p class="truncate text-[11px] leading-[1.45] text-muted">{email}</p>
				</div>
			</div>
		</aside>
		<main bind:this={main} class="min-w-0 flex-1 overflow-y-auto" data-testid="admin-main">{@render children()}</main>
	</div>

	<nav class="flex h-[68px] shrink-0 border-t border-border bg-surface lg:hidden" aria-label="Navegación de administración">
		{#each destinations as item (item.key)}
			{@const selected = section === item.key}
			<button
				type="button"
				aria-current={selected ? 'page' : undefined}
				class={['flex flex-1 flex-col items-center gap-1 pt-3 text-[11px] leading-4', selected ? 'font-bold text-rose-deep' : 'font-medium text-muted']}
				onclick={() => onselect(item.key)}
			>
				<span class={['flex h-8 w-16 items-center justify-center rounded-full', selected ? 'bg-pink-soft' : '']}><Icon name={selected ? item.filled : item.outline} size={24} /></span>
				{item.label}
			</button>
		{/each}
	</nav>

	{#if showFab}
		<button
			type="button"
			class="fixed right-4 bottom-[84px] z-20 flex h-14 items-center gap-3 rounded-[18px] bg-rose pr-5 pl-4 text-label-lg font-bold text-white shadow-[0_3px_5px_rgba(0,0,0,0.25)] hover:bg-rose-deep lg:bottom-4"
			onclick={onnew}
		>
			<Icon name="add_rounded" size={24} />Nuevo producto
		</button>
	{/if}
</div>

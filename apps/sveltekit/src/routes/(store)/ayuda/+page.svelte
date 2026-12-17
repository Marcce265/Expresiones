<script lang="ts">
	import { goto } from '$app/navigation';
	import Breadcrumb from '#lib/components/Breadcrumb.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StoreFooter from '#lib/components/StoreFooter.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, helpFaqBody, helpFaqTitle, settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import type { IconName } from '#lib/icons/paths.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';

	/** Acceso administrativo: el original abre el portal de administración (`_openAdminPortal`). */
	const ADMIN_URL = '/admin';
	const settings = $derived(catalogStore.catalog?.settings ?? emptySettings);
	const text = (key: string): string => settingsText(settings, key);

	// Sin pagos simulados: cinco preguntas y la primera con el texto de «cotización».
	const items = $derived<{ icon: IconName; title: string; body: string }[]>([
		{
			icon: 'receipt_long_outlined',
			title: text(helpFaqTitle(1)),
			body: 'Elige productos y cantidades. La app calcula el subtotal y prepara tu cotización.'
		},
		{ icon: 'inventory_2_outlined', title: text(helpFaqTitle(2)), body: text(helpFaqBody(2)) },
		{ icon: 'storefront_outlined', title: text(helpFaqTitle(3)), body: text(helpFaqBody(3)) },
		{ icon: 'local_shipping_outlined', title: text(helpFaqTitle(4)), body: text(helpFaqBody(4)) },
		{ icon: 'event_available_outlined', title: text(helpFaqTitle(5)), body: text(helpFaqBody(5)) }
	]);
	const left = $derived(items.filter((_, index) => index % 2 === 0));
	const right = $derived(items.filter((_, index) => index % 2 === 1));

	let open = $state<Record<number, boolean>>({});
	let width = $state(0);
	const twoColumns = $derived(width >= 760);
	const horizontal = $derived(width >= 620);
</script>

<svelte:head>
	<title>Ayuda · Expresiones</title>
</svelte:head>

{#snippet faq(item: { icon: IconName; title: string; body: string }, id: number)}
	<div class="mb-3 rounded-card border border-border bg-surface" data-testid="faq-card">
		<button
			type="button"
			class="flex min-h-16 w-full items-center px-[18px] py-1 text-left"
			aria-expanded={open[id] === true}
			aria-controls={`faq-${id}`}
			onclick={() => (open[id] = !open[id])}
		>
			<span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft"><Icon name={item.icon} size={21} /></span>
			<span class="mx-4 min-w-0 flex-1 text-title-md">{item.title}</span>
			<Icon name="expand_more_rounded" size={24} class={open[id] ? 'rotate-180 text-muted transition-transform duration-200' : 'text-muted transition-transform duration-200'} />
		</button>
		{#if open[id]}
			<div id={`faq-${id}`} class="px-5 pb-5 text-body-md">{item.body}</div>
		{/if}
	</div>
{/snippet}

<div class="mx-auto w-full max-w-storefront px-5 pt-3 pb-10" bind:clientWidth={width}>
	<Breadcrumb items={[{ label: 'Ayuda' }]} onBack={() => goBack('/')} />
	<p class="mt-5 text-label-md tracking-[1.1px] text-ink uppercase">{text(StorefrontText.helpEyebrow)}</p>
	<h1 class="mt-2 text-headline-lg font-display">{text(StorefrontText.helpTitle)}</h1>
	<p class="mt-2 text-body-lg text-muted">{text(StorefrontText.helpBody)}</p>

	<div class="mt-5 flex items-start rounded-2xl bg-pink-soft p-4">
		<Icon name="lock_open_rounded" size={20} />
		<div class="ml-3">
			<p class="text-label-lg">Cotización sin registro</p>
			<p class="mt-[3px] text-body-sm">Puedes explorar, calcular cantidades y preparar tu cotización sin iniciar sesión.</p>
		</div>
	</div>

	<div class="mt-6" data-testid="faq-list">
		{#if twoColumns}
			<div class="flex items-start gap-[14px]">
				<div class="min-w-0 flex-1">
					{#each left as item, index (item.title)}{@render faq(item, index * 2)}{/each}
				</div>
				<div class="min-w-0 flex-1">
					{#each right as item, index (item.title)}{@render faq(item, index * 2 + 1)}{/each}
				</div>
			</div>
		{:else}
			{#each items as item, index (item.title)}{@render faq(item, index)}{/each}
		{/if}
	</div>

	<div class="mt-[10px] flex justify-center">
		<div class={['flex w-full flex-col', horizontal ? 'max-w-[420px]' : '']}>
			<a
				href="/privacidad"
				class="flex items-center justify-center gap-2 rounded-[14px] border border-border px-4 py-[14px] text-[13.5px] font-semibold"
				data-testid="help-privacy"
				onclick={(event) => {
					event.preventDefault();
					void goto('/privacidad');
				}}
			>
				<Icon name="privacy_tip_outlined" size={18} />{text(StorefrontText.helpPrivacyButton)}
			</a>
			<button
				type="button"
				class="mt-[10px] flex items-center justify-center gap-2 rounded-[14px] border border-border px-4 py-[14px] text-[13.5px] font-semibold"
				data-testid="help-guide"
				onclick={() => tour.repeat()}
			>
				<Icon name="support_agent_rounded" size={18} />{tour.muted ? 'Activar guía de Jashy' : 'Repetir guía de Jashy'}
			</button>
			<div class="mt-3 flex justify-center">
				<a
					href={ADMIN_URL}
					class="flex items-center gap-2 px-[18px] py-[10px] text-[13.5px] font-semibold text-muted"
					aria-label="Acceso exclusivo para la administración de Expresiones"
					data-testid="admin-login"
					data-sveltekit-reload
					data-sveltekit-preload-data="off"
				>
					<Icon name="admin_panel_settings_outlined" size={16} />Iniciar sesión administrativa
				</a>
			</div>
		</div>
	</div>
</div>

<div class="h-6"></div>
<StoreFooter />

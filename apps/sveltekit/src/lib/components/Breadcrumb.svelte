<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Crumb {
		label: string;
		/** Sin destino: texto sin enlace. */
		href?: string;
	}

	interface Props {
		items: readonly Crumb[];
		onBack: () => void;
		trailing?: Snippet;
	}
	let { items, onBack, trailing }: Props = $props();
</script>

<div class="flex h-11 items-center" data-testid="breadcrumb">
	<button
		type="button"
		class="mr-[10px] flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-pink-soft text-rose-deep"
		aria-label="Volver"
		title="Volver"
		onclick={onBack}
	>
		<Icon name="arrow_back_ios_new_rounded" size={16} />
	</button>
	<nav class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]" aria-label="Ruta">
		<ol class="flex items-center whitespace-nowrap">
			{#each items as item, index (index)}
				{@const active = index === items.length - 1}
				{#if index > 0}
					<li aria-hidden="true" class="flex px-[2px] text-muted"><Icon name="chevron_right_rounded" size={18} /></li>
				{/if}
				<li>
					{#if !active && item.href}
						<a
							href={item.href}
							class="inline-block rounded-full px-1 py-1 text-[12.5px] leading-[1.1] font-semibold tracking-[0.7px] text-muted uppercase"
						>
							{item.label}
						</a>
					{:else}
						<span
							aria-current={active ? 'page' : undefined}
							class={[
								'inline-block text-[12.5px] leading-[1.1] tracking-[0.7px] uppercase',
								active ? 'rounded-full bg-pink-soft px-3 py-[7px] font-bold text-rose-deep' : 'px-1 py-1 font-semibold text-muted'
							]}
						>
							{item.label}
						</span>
					{/if}
				</li>
			{/each}
		</ol>
	</nav>
	{#if trailing}
		<div class="ml-3 shrink-0">{@render trailing()}</div>
	{/if}
</div>

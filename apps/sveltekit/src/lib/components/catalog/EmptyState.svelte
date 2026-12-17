<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		icon: IconName;
		title: string;
		message: string;
		action?: Snippet;
	}
	let { icon, title, message, action }: Props = $props();
</script>

<div class="mx-auto flex max-w-[380px] flex-col items-center px-5 py-14 text-center" data-testid="empty-state">
	<span class="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-pink-soft"><Icon name={icon} size={32} /></span>
	<h2 class="mt-5 font-display text-headline-md">{title}</h2>
	<p class="mt-2 text-body-md text-muted">{message}</p>
	{#if action}
		<div class="mt-5">{@render action()}</div>
	{/if}
</div>

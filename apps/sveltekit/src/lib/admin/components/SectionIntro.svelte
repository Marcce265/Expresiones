<script lang="ts">
	interface Props {
		eyebrow: string;
		title: string;
		description?: string;
		compact?: boolean;
	}
	let { eyebrow, title, description = '', compact = false }: Props = $props();
</script>

<div>
	<p class="text-label-md font-medium tracking-[1.15px] text-muted uppercase">{eyebrow}</p>
	<h1 class={[compact ? 'mt-1 text-title-lg font-bold' : 'mt-[7px] font-display text-headline-md']}>{title}</h1>
	{#if description.trim() !== ''}
		<p class={['text-body-md leading-[1.45] text-muted', compact ? 'mt-1' : 'mt-[7px]']}>{description}</p>
	{/if}
</div>

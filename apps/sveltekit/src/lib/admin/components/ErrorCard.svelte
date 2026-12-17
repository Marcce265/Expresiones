<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	interface Props {
		title: string;
		message: string;
		onretry?: () => void;
		fullPage?: boolean;
	}
	let { title, message, onretry, fullPage = true }: Props = $props();
</script>

<div class={['flex items-center justify-center p-6', fullPage ? 'min-h-screen' : 'min-h-[320px]']} data-testid="admin-error">
	<div class="w-full max-w-[460px] rounded-card border border-border bg-surface p-7 text-center">
		<Icon name="cloud_off_outlined" size={48} class="mx-auto" />
		<h1 class="mt-4 text-title-lg">{title}</h1>
		<p class="mt-2 text-body-lg">{message}</p>
		{#if onretry}
			<button type="button" class="mt-[22px] inline-flex min-h-12 items-center gap-2 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={onretry}>
				<Icon name="refresh_rounded" size={18} />Reintentar
			</button>
		{/if}
	</div>
</div>

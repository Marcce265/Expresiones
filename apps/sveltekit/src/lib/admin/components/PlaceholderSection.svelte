<script lang="ts">
	import SectionIntro from './SectionIntro.svelte';
	interface Props {
		eyebrow: string;
		title: string;
		onback?: () => void;
	}
	let { eyebrow, title, onback }: Props = $props();
</script>

<div class="mx-auto max-w-[1180px] px-4 pt-[18px] pb-10 min-[720px]:px-8 min-[720px]:pt-[30px]" data-testid="admin-placeholder">
	<SectionIntro {eyebrow} {title} description="Esta sección se construye en una fase posterior." />
	{#if onback}
		<button type="button" class="mt-5 min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={onback}>Volver</button>
	{/if}
</div>

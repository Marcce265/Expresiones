<script lang="ts">
	import LegalDocument from './LegalDocument.svelte';
	import { closeLegal, legalDialog } from '#lib/ui/legal.svelte.ts';

	let panel = $state<HTMLDivElement | null>(null);
	$effect(() => {
		if (legalDialog.section !== null) panel?.focus();
	});
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape' && legalDialog.section !== null) closeLegal();
	}}
/>

{#if legalDialog.section !== null}
	<div
		class="fixed inset-0 z-[60] flex items-center justify-center bg-black/54 px-4 py-5"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) closeLegal();
		}}
	>
		<div
			bind:this={panel}
			class="max-h-full w-full max-w-[880px] overflow-y-auto overscroll-contain rounded-[22px] bg-canvas outline-none"
			role="dialog"
			aria-modal="true"
			aria-label={legalDialog.section}
			tabindex="-1"
			data-testid="legal-dialog"
		>
			{#key legalDialog.section}
				<LegalDocument section={legalDialog.section} onBack={closeLegal} />
			{/key}
		</div>
	</div>
{/if}

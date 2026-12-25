<script lang="ts">
	import { legalLabels, legalPaths } from '#lib/legal/labels.ts';
	import { lockScroll, trapTab } from '#lib/ui/capa.ts';
	import { closeLegal, legalDialog } from '#lib/ui/legal.svelte.ts';

	let panel = $state<HTMLDivElement | null>(null);
	const open = $derived(legalDialog.section !== null);
	$effect(() => {
		if (!open || !panel) return;
		// Al cerrar, el foco vuelve a donde estaba (por ejemplo, la casilla de términos).
		const before = document.activeElement as HTMLElement | null;
		panel.focus();
		const unlock = lockScroll();
		return () => {
			unlock();
			if (before?.isConnected) before.focus({ preventScroll: true });
		};
	});
</script>

<svelte:window
	onkeydown={(event) => {
		if (!open) return;
		if (event.key === 'Escape') closeLegal();
		else if (event.key === 'Tab' && panel) trapTab(event, panel);
	}}
/>

{#if legalDialog.section !== null}
	<div
		class="velo"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) closeLegal();
		}}
	>
		<div bind:this={panel} class="hoja" role="dialog" aria-modal="true" aria-label={legalLabels[legalDialog.section]} tabindex="-1" data-testid="legal-dialog">
			{#key legalDialog.section}
				<!-- Los textos y el libro de reclamaciones bajan recién al abrirlos. -->
				{#await import('./LegalDocument.svelte')}
					<p class="espera" role="status">Abriendo…</p>
				{:then { default: LegalDocument }}
					<LegalDocument section={legalDialog.section} onBack={closeLegal} dialog />
				{:catch}
					<p class="espera">No se pudo abrir aquí. <a href={legalPaths[legalDialog.section]} data-sveltekit-reload>Ver {legalLabels[legalDialog.section]}</a></p>
				{/await}
			{/key}
		</div>
	</div>
{/if}

<style>
	.velo {
		position: fixed;
		z-index: 60;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 20px 16px;
		background: #3b162173;
		animation: store-aparece 0.2s;
	}
	.hoja {
		width: 100%;
		max-width: 820px;
		max-height: calc(100svh - 40px);
		overflow-y: auto;
		overscroll-behavior: contain;
		border-radius: var(--r);
		background: var(--marfil);
		outline: 0;
		animation: store-sube 0.28s var(--sale);
	}
	.espera {
		padding: 48px 28px;
		text-align: center;
	}
	@media (prefers-reduced-motion: reduce) {
		.hoja {
			animation-name: store-aparece;
		}
	}
</style>

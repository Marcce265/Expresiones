<script lang="ts">
	import type { Snippet } from 'svelte';
	import ramo from '../assets/ramo.webp';
	interface Props {
		maxWidth?: number;
		children: Snippet;
		testid?: string;
		/** Ancho del ramo (px); 0 lo oculta. */
		logo?: number;
	}
	let { maxWidth = 430, children, testid, logo = 72 }: Props = $props();
</script>

<div class="flex min-h-dvh items-center justify-center bg-canvas p-4 min-[400px]:p-6">
	<div class="w-full rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(59,37,41,0.08)] min-[400px]:p-8" style:max-width="{maxWidth}px" data-testid={testid}>
		{#if logo > 0}
			<img src={ramo} alt="" width={logo} height={Math.round(logo * 1.09)} class="mx-auto mb-4 h-auto" style:width="{logo}px" />
		{/if}
		{@render children()}
	</div>
</div>

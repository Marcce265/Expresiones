<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		message: string;
		/** `h1` cuando es lo único de la pantalla. */
		level?: 1 | 2;
		action?: Snippet;
	}
	let { title, message, level = 2, action }: Props = $props();
</script>

<div class="nada" data-testid="empty-state">
	<svelte:element this={`h${level}`} class="letrero">{title}</svelte:element>
	<p>{message}</p>
	{#if action}<div class="pares">{@render action()}</div>{/if}
</div>

<style>
	.nada {
		display: grid;
		justify-items: center;
		gap: 14px;
		padding: 64px 20px;
		border-radius: var(--r);
		background: var(--marfil);
		text-align: center;
	}
	.letrero {
		font-size: clamp(32px, 3.6vw, 48px);
		line-height: 1.1;
	}
	p {
		max-width: 42ch;
		font-size: 18px;
	}
	.pares {
		justify-content: center;
		margin-top: 12px;
	}
</style>

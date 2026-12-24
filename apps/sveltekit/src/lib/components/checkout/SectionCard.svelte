<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Paso del formulario: número dorado, título y contenido. */
	interface Props {
		number: string;
		title: string;
		description: string;
		testid?: string;
		children: Snippet;
	}
	let { number, title, description, testid, children }: Props = $props();
</script>

<section data-testid={testid}>
	<h2 class="subtitulo"><span aria-hidden="true">{number}</span>{title}</h2>
	{#if description}<p class="apunte">{description}</p>{/if}
	<div>{@render children()}</div>
</section>

<style>
	section {
		min-width: 0;
	}
	h2 span {
		margin-right: 14px;
		color: var(--oro);
	}
	.apunte {
		margin-top: 4px;
	}
	div {
		margin-top: 18px;
	}
</style>

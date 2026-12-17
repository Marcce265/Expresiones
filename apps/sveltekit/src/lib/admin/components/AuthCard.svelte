<script lang="ts">
	import type { Snippet } from 'svelte';
	interface Props {
		maxWidth?: number;
		children: Snippet;
		testid?: string;
	}
	let { maxWidth = 430, children, testid }: Props = $props();
</script>

<div class="flex min-h-screen items-center justify-center p-6">
	<div class="w-full rounded-card border border-border bg-surface p-7" style:max-width="{maxWidth}px" data-testid={testid}>
		{@render children()}
	</div>
</div>

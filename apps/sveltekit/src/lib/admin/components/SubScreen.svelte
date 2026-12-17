<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	/** Pantalla con barra superior y flecha «Atrás» (las rutas `Navigator.push` del original). */
	interface Props {
		title: string;
		onback: () => void;
		testid?: string;
		children: Snippet;
	}
	let { title, onback, testid, children }: Props = $props();
</script>

<div class="flex h-dvh flex-col bg-canvas" data-testid={testid ?? 'admin-subscreen'}>
	<header class="flex h-14 shrink-0 items-center border-b-[0.8px] border-border bg-surface pr-4 pl-1">
		<button type="button" class="flex h-12 w-12 items-center justify-center" aria-label="Atrás" title="Atrás" onclick={onback}><Icon name="arrow_back_rounded" size={24} /></button>
		<h1 class="ml-3 font-display text-[22px] leading-[1.2] font-medium">{title}</h1>
	</header>
	<main class="min-h-0 flex-1 overflow-y-auto" data-testid="admin-main">{@render children()}</main>
</div>

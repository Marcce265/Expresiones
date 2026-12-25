<script lang="ts">
	import { onMount } from 'svelte';
	import '#lib/admin/theme.css';
	import '#lib/admin/panel.css';
	import '#lib/icons/admin-paths.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// La marca del admin se activa solo mientras este diseño está montado.
	onMount(() => {
		document.documentElement.dataset.admin = '';
		return () => {
			delete document.documentElement.dataset.admin;
		};
	});
</script>

<svelte:head>
	<link rel="icon" type="image/png" href="/favicon.png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{@render children()}

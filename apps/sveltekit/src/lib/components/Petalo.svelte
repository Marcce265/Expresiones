<script lang="ts">
	let { tone }: { tone: number } = $props();
</script>

<svg viewBox="0 0 100 100" fill="url(#petalo-{tone})" aria-hidden="true" focusable="false"><use href="#petalo" /></svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
</style>

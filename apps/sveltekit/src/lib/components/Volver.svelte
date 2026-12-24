<script lang="ts">
	import { goBack } from '#lib/ui/history.svelte.ts';
	import Trazo from './Trazo.svelte';

	interface Props {
		/** Destino si se entró directo por un enlace. */
		fallback: string;
		onclick?: () => void;
	}
	let { fallback, onclick }: Props = $props();
</script>

<button type="button" class="volver" data-testid="back" onclick={() => (onclick ? onclick() : goBack(fallback))}><Trazo name="izq" /><span>Volver</span></button>

<style>
	.volver {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 0 18px 0 14px;
		border-radius: 999px;
		background: var(--marfil);
		font-weight: 700;
	}
	@media (max-width: 760px) {
		.volver {
			justify-content: center;
			width: 44px;
			padding: 0;
			box-shadow: var(--sombra);
		}
		span {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	@media (hover: hover) {
		.volver:hover {
			color: var(--vino);
		}
	}
</style>

<script lang="ts">
	import Trazo from './Trazo.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';

	const notice = $derived(notices.current);
</script>

<!-- Único lugar de los avisos: abajo al centro; en la ficha del celular, sobre la barra de compra. -->
{#if notice}
	{#key notice.id}
		<div
			class={['aviso oscuro', notice.tone === 'error' && 'error', notice.leaving && 'sale']}
			role={notice.tone === 'error' ? 'alert' : 'status'}
			aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
			data-testid="notice"
			data-tone={notice.tone}
			onmouseenter={() => notices.pause()}
			onmouseleave={() => notices.resume()}
			onfocusin={() => notices.pause()}
			onfocusout={() => notices.resume()}
		>
			<p>{notice.message}</p>
			{#if notice.actionLabel && notice.onAction}
				<button
					type="button"
					class="accion"
					onclick={() => {
						notice.onAction?.();
						notices.dismiss(notice.id);
					}}>{notice.actionLabel}</button
				>
			{/if}
			<button type="button" class="equis" aria-label="Cerrar aviso" data-testid="notice-close" onclick={() => notices.dismiss(notice.id)}>
				<Trazo name="x" size={20} />
			</button>
		</div>
	{/key}
{/if}

<style>
	.aviso {
		position: fixed;
		z-index: 70;
		left: 50%;
		bottom: calc(var(--piso, 0px) + max(20px, env(safe-area-inset-bottom)));
		display: flex;
		align-items: center;
		gap: 8px;
		width: max-content;
		max-width: min(calc(100vw - 32px), 560px);
		min-height: 56px;
		padding: 7px 7px 7px 22px;
		border-radius: 30px;
		background: var(--hondo);
		color: #fff;
		transform: translate(-50%, 0);
		transition:
			transform 0.36s var(--sale),
			opacity 0.18s;
	}
	@starting-style {
		.aviso {
			transform: translate(-50%, calc(100% + 40px));
		}
	}
	.error {
		background: var(--color-error);
	}
	.sale {
		opacity: 0;
		transform: translate(-50%, 16px);
		transition-duration: 0.18s;
	}
	p {
		flex: 1;
		min-width: 0;
		padding: 6px 6px 6px 0;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.accion {
		min-height: 42px;
		padding: 0 18px;
		border-radius: 999px;
		background: #fff;
		font-weight: 800;
		color: var(--hondo);
		white-space: nowrap;
	}
	.equis {
		display: grid;
		flex: none;
		place-items: center;
		width: 42px;
		height: 42px;
		color: #ffffffc9;
	}
	/* Ficha del celular: baja desde la cabecera, para no tapar nunca el botón de compra. */
	@media (max-width: 760px) {
		:global(.comprando) .aviso {
			top: calc(78px + env(safe-area-inset-top));
			bottom: auto;
		}
		@starting-style {
			:global(.comprando) .aviso {
				opacity: 0;
				transform: translate(-50%, -24px);
			}
		}
	}
	@media (prefers-reduced-motion: reduce) {
		@starting-style {
			.aviso {
				opacity: 0;
				transform: translate(-50%, 0);
			}
		}
		.sale {
			transform: translate(-50%, 0);
		}
	}
</style>

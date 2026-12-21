<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	/**
	 * Único lugar de los avisos temporales del panel (mismo almacén y mismo estilo que la tienda): tarjeta oscura
	 * arriba a la derecha (en celular, arriba a lo ancho), 2 líneas como máximo. Los errores se anuncian como alerta y
	 * se pueden cerrar; la cuenta atrás se pausa con el ratón encima. Respeta «reducir movimiento».
	 */
	const notice = $derived(notices.current);
	const isError = $derived(notice?.tone === 'error');
	const icon = $derived<IconName>(
		notice?.tone === 'error'
			? 'error_outline_rounded'
			: notice?.tone === 'info'
				? 'info_outline_rounded'
				: 'check_rounded'
	);
	const accent = $derived(
		notice?.tone === 'error' ? 'bg-error' : notice?.tone === 'info' ? 'bg-rose' : 'bg-whatsapp'
	);
</script>

<!-- Región viva siempre presente: los lectores de pantalla anuncian cada aviso nuevo. -->
<div
	class="admin-notice-host pointer-events-none fixed inset-x-3 z-[90] flex justify-center sm:left-auto sm:w-[380px]"
	role={isError ? 'alert' : 'status'}
	aria-live={isError ? 'assertive' : 'polite'}
>
	{#if notice}
		{#key notice.id}
			<div
				class={[
					'admin-notice pointer-events-auto flex w-full items-start gap-3 rounded-[16px] bg-ink py-3 pr-2 pl-3 text-white shadow-[0_10px_24px_rgba(0,0,0,0.2)]',
					notice.leaving ? 'admin-notice-out' : 'admin-notice-in'
				]}
				data-testid="notice"
				data-tone={notice.tone}
				role="group"
				aria-label="Aviso"
				onpointerenter={() => notices.pause()}
				onpointerleave={() => notices.resume()}
				onfocusin={() => notices.pause()}
				onfocusout={() => notices.resume()}
			>
				<span
					class={['mt-px flex h-8 w-8 shrink-0 items-center justify-center rounded-full', accent]}
					aria-hidden="true"
				>
					<Icon name={icon} size={18} />
				</span>
				<p class="line-clamp-2 min-w-0 flex-1 self-center text-[14px] leading-[1.4] font-semibold" title={notice.message}>
					{notice.message}
				</p>
				{#if notice.actionLabel && notice.onAction}
					<button
						type="button"
						class="min-h-11 shrink-0 rounded-full px-3 text-label-lg font-bold text-white underline underline-offset-2 hover:bg-white/10"
						onclick={() => {
							notice.onAction?.();
							notices.dismiss(notice.id);
						}}
					>
						{notice.actionLabel}
					</button>
				{/if}
				<button
					type="button"
					class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 hover:bg-white/10"
					aria-label="Cerrar aviso"
					onclick={() => notices.dismiss(notice.id)}
				>
					<Icon name="close_rounded" size={20} />
				</button>
			</div>
		{/key}
	{/if}
</div>

<style>
	.admin-notice-host {
		top: calc(12px + env(safe-area-inset-top));
	}
	.admin-notice-in {
		animation: admin-notice-in 200ms cubic-bezier(0.215, 0.61, 0.355, 1) both;
	}
	.admin-notice-out {
		animation: admin-notice-out 160ms ease-in both;
	}
	@keyframes admin-notice-in {
		from {
			opacity: 0;
			transform: translateY(-8px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes admin-notice-out {
		to {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.admin-notice-in,
		.admin-notice-out {
			animation-duration: 1ms;
		}
	}
</style>

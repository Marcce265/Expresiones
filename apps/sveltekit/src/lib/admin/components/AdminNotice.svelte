<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import EeIcon from './ee/EeIcon.svelte';

	/** `panel`: aviso del diseño aprobado (`.toast`, abajo y centrado), dentro del panel. */
	let { panel = false }: { panel?: boolean } = $props();

	/**
	 * Avisos del panel (mismo almacén que la tienda, dibujo propio): el texto nunca se recorta,
	 * los errores se anuncian como alerta y se pueden cerrar. Respeta «reducir movimiento».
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

{#if panel}
	<div class="sr" role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'}>{notice?.message ?? ''}</div>
	{#if notice}
		{#key notice.id}
			<div class="toast" data-testid="notice" data-tone={notice.tone}>
				<span>{notice.message}</span>
				{#if notice.actionLabel && notice.onAction}
					<button
						type="button"
						onclick={() => {
							notice.onAction?.();
							notices.dismiss(notice.id);
						}}>{notice.actionLabel}</button
					>
				{/if}
				{#if isError}
					<button type="button" class="toast-close" aria-label="Cerrar aviso" onclick={() => notices.dismiss(notice.id)}><EeIcon name="x" /></button>
				{/if}
			</div>
		{/key}
	{/if}
{:else}
<!-- Región viva siempre presente: los lectores de pantalla anuncian cada aviso nuevo. -->
<div
	class="pointer-events-none fixed inset-x-3 top-3 z-[90] flex justify-center sm:left-auto sm:w-[380px]"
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
			>
				<span
					class={['mt-px flex h-8 w-8 shrink-0 items-center justify-center rounded-full', accent]}
					aria-hidden="true"
				>
					<Icon name={icon} size={18} />
				</span>
				<p class="min-w-0 flex-1 self-center text-[14px] leading-[1.4] font-semibold">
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
				{#if isError}
					<button
						type="button"
						class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/85 hover:bg-white/10"
						aria-label="Cerrar aviso"
						onclick={() => notices.dismiss(notice.id)}
					>
						<Icon name="close_rounded" size={20} />
					</button>
				{/if}
			</div>
		{/key}
	{/if}
</div>
{/if}

<style>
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

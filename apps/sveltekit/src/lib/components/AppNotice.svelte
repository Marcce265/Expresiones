<script lang="ts">
	import Icon from './Icon.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import type { IconName } from '#lib/icons/paths.ts';

	const notice = $derived(notices.current);
	const icon = $derived<IconName>(
		notice?.tone === 'error' ? 'error_outline_rounded' : notice?.tone === 'info' ? 'info_outline_rounded' : 'check_rounded'
	);
	const accent = $derived(
		notice?.tone === 'error' ? 'bg-error' : notice?.tone === 'info' ? 'bg-pink-strong' : 'bg-whatsapp'
	);
</script>

<!-- Único lugar de los avisos: arriba a todo el ancho en celular, esquina superior derecha en escritorio. -->
{#if notice}
	{#key notice.id}
		<div
			class={[
				'pointer-events-none fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[60] sm:right-4 sm:left-auto sm:w-[380px] lg:top-4',
				notice.leaving ? 'notice-out' : 'notice-in'
			]}
			role={notice.tone === 'error' ? 'alert' : 'status'}
			aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
			data-testid="notice"
			data-tone={notice.tone}
		>
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="pointer-events-auto flex items-center rounded-[16px] bg-ink py-[10px] pr-2 pl-3 shadow-[0_10px_24px_#3b252938]"
				onmouseenter={() => notices.pause()}
				onmouseleave={() => notices.resume()}
				onfocusin={() => notices.pause()}
				onfocusout={() => notices.resume()}
			>
				<span class={['flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-white', accent]}>
					<Icon name={icon} size={19} />
				</span>
				<p class="ml-[11px] line-clamp-3 min-w-0 flex-1 text-[13px] leading-[1.3] font-bold text-white">{notice.message}</p>
				{#if notice.actionLabel && notice.onAction}
					<button
						type="button"
						class="ml-2 min-h-9 shrink-0 rounded-full px-3 text-label-lg text-white underline-offset-2 hover:bg-white/10"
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
					class="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
					aria-label="Cerrar aviso"
					data-testid="notice-close"
					onclick={() => notices.dismiss(notice.id)}
				>
					<Icon name="close_rounded" size={18} />
				</button>
			</div>
		</div>
	{/key}
{/if}

<style>
	.notice-in {
		animation: notice-in 220ms cubic-bezier(0.215, 0.61, 0.355, 1) both;
	}
	.notice-out {
		animation: notice-out 180ms ease-in both;
	}
	@keyframes notice-in {
		from {
			opacity: 0;
			transform: translateY(-10px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes notice-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.notice-in {
			animation-name: notice-out-reverse;
		}
		@keyframes notice-out-reverse {
			from {
				opacity: 0;
			}
			to {
				opacity: 1;
			}
		}
	}
</style>

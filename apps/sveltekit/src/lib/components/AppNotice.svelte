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

{#if notice && notice.style === 'snack'}
	{#key notice.id}
		<div
			class={[
				'pointer-events-none fixed bottom-4 left-1/2 z-[60] w-[min(560px,calc(100vw-24px))] -translate-x-1/2',
				notice.leaving ? 'notice-out' : 'snack-in'
			]}
			role="status"
			aria-live="polite"
			data-testid="notice"
		>
			<p class="rounded-[14px] bg-ink px-4 py-[14px] text-[14px] leading-[1.4] text-white shadow-[0_3px_8px_rgba(0,0,0,0.25)]">
				{notice.message}
			</p>
		</div>
	{/key}
{:else if notice}
	{#key notice.id}
		<div
			class={[
				'pointer-events-none fixed top-4 right-3 z-[60] w-[min(340px,calc(100vw-24px))]',
				notice.leaving ? 'notice-out' : 'notice-in'
			]}
			role="status"
			aria-live="polite"
			data-testid="notice"
		>
			<div
				class="pointer-events-auto flex items-center rounded-[16px] bg-ink py-[11px] pr-4 pl-3 shadow-[0_10px_24px_rgba(0,0,0,0.18)]"
			>
				<span class={['flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-white', accent]}>
					<Icon name={icon} size={19} />
				</span>
				<p class="ml-[11px] line-clamp-3 min-w-0 flex-1 text-[13px] leading-[1.3] font-bold text-white">{notice.message}</p>
				{#if notice.actionLabel && notice.onAction}
					<button
						type="button"
						class="ml-2 min-h-9 shrink-0 rounded-full px-2 text-label-lg text-white hover:bg-white/10"
						onclick={() => {
							notice.onAction?.();
							notices.dismiss(notice.id);
						}}
					>
						{notice.actionLabel}
					</button>
				{/if}
			</div>
		</div>
	{/key}
{/if}

<style>
	.notice-in {
		animation: notice-in 220ms cubic-bezier(0.215, 0.61, 0.355, 1) both;
	}
	.snack-in {
		animation: snack-in 200ms ease-out both;
	}
	@keyframes snack-in {
		from {
			opacity: 0;
			transform: translate(-50%, 12px);
		}
		to {
			opacity: 1;
			transform: translate(-50%, 0);
		}
	}
	.notice-out {
		animation: notice-out 180ms ease-in both;
	}
	@keyframes notice-in {
		from {
			opacity: 0;
			transform: translateX(12%);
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
</style>

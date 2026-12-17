<script lang="ts">
	interface Props {
		title: string;
		message: string;
		cancelLabel: string;
		confirmLabel: string;
		danger?: boolean;
		oncancel: () => void;
		onconfirm: () => void;
	}
	let { title, message, cancelLabel, confirmLabel, danger = false, oncancel, onconfirm }: Props = $props();
</script>

<div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-6" role="presentation">
	<div class="w-full max-w-[420px] rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(0,0,0,0.25)]" role="alertdialog" aria-modal="true" aria-label={title}>
		<h2 class="font-display text-headline-sm">{title}</h2>
		<p class="mt-4 text-body-lg text-ink">{message}</p>
		<div class="mt-6 flex justify-end gap-2">
			<button type="button" class="min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep" onclick={oncancel}>{cancelLabel}</button>
			<button
				type="button"
				class={['btn-filled', danger ? '!bg-error' : '']}
				onclick={onconfirm}>{confirmLabel}</button
			>
		</div>
	</div>
</div>

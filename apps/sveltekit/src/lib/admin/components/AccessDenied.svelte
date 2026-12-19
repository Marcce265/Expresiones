<script lang="ts">
	import AuthCard from './AuthCard.svelte';
	interface Props {
		email: string;
		onretry: () => void;
		onsignout: () => void;
	}
	let { email, onretry, onsignout }: Props = $props();
</script>

<AuthCard maxWidth={520} testid="admin-denied">
	<div class="text-center">
		<h1 class="font-display text-headline-md font-semibold text-ink">Esta cuenta no tiene acceso al panel</h1>
		<p class="mt-2 font-semibold break-words">{email}</p>
		<p class="mt-2 text-muted">No está autorizada. Pide a quien administra Expresiones que la autorice y toca «Comprobar de nuevo», o entra con otra cuenta.</p>
		<div class="mt-5 flex flex-col-reverse gap-[10px] min-[400px]:flex-row min-[400px]:flex-wrap min-[400px]:justify-center">
			<button type="button" class="min-h-12 rounded-pill border-[1.2px] border-field-edge px-[22px] font-semibold text-ink hover:bg-pink-soft" onclick={onsignout}>Usar otra cuenta</button>
			<button type="button" class="btn-filled" onclick={onretry}>Comprobar de nuevo</button>
		</div>
	</div>
</AuthCard>

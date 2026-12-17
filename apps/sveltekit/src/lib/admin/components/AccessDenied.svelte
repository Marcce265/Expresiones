<script lang="ts">
	import AuthCard from './AuthCard.svelte';
	import Icon from '#lib/components/Icon.svelte';
	interface Props {
		email: string;
		onretry: () => void;
		onsignout: () => void;
	}
	let { email, onretry, onsignout }: Props = $props();
</script>

<AuthCard maxWidth={520} testid="admin-denied">
	<div class="text-center">
		<Icon name="admin_panel_settings_outlined" size={54} class="mx-auto" />
		<h1 class="mt-4 font-display text-headline-md">Cuenta sin permiso de administración</h1>
		<p class="mt-2">{email} inició sesión, pero todavía no tiene el atributo admin. Asigna el permiso y vuelve a comprobarlo.</p>
		<div class="mt-5 flex flex-wrap justify-center gap-[10px]">
			<button type="button" class="min-h-12 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={onsignout}>Usar otra cuenta</button>
			<button type="button" class="btn-filled" onclick={onretry}>Comprobar permiso</button>
		</div>
	</div>
</AuthCard>

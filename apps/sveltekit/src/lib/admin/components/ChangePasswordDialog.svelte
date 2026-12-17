<script lang="ts">
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import type { SupabaseClient } from '@supabase/supabase-js';

	interface Props {
		client: SupabaseClient;
		onclose: (changed: boolean) => void;
	}
	let { client, onclose }: Props = $props();
	let password = $state('');
	let confirmation = $state('');
	let obscure = $state(true);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let errors = $state<{ password?: string; confirmation?: string }>({});
	let askCancel = $state(false);

	function requestCancel() {
		if (busy) return;
		if (password === '' && confirmation === '') onclose(false);
		else askCancel = true;
	}

	async function save() {
		errors = {
			...(password.length >= 12 ? {} : { password: 'Usa al menos 12 caracteres.' }),
			...(confirmation === password ? {} : { confirmation: 'Las contraseñas no coinciden.' })
		};
		if (Object.keys(errors).length > 0 || busy) return;
		busy = true;
		error = null;
		const { error: authError } = await client.auth.updateUser({ password });
		busy = false;
		if (authError) error = `No se pudo actualizar. ${authError.message}`;
		else onclose(true);
	}
</script>

<div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-6" role="dialog" aria-modal="true" aria-label="Crear o cambiar contraseña">
	<form
		novalidate
		class="w-full max-w-[468px] rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(0,0,0,0.25)]"
		aria-label="Crear o cambiar contraseña"
		onsubmit={(event) => {
			event.preventDefault();
			void save();
		}}
	>
		<h2 class="font-display text-headline-sm">Crear o cambiar contraseña</h2>
		<p class="mt-4 text-body-lg">Usa al menos 12 caracteres. También podrás seguir entrando con el enlace seguro enviado a tu correo.</p>
		<div class="mt-4 flex flex-col gap-3">
			<Field label="Nueva contraseña" icon="lock_outline" type={obscure ? 'password' : 'text'} autocomplete="new-password" bind:value={password} error={errors.password}>
				{#snippet suffix()}
					<button type="button" class="mr-1 flex h-11 w-11 items-center justify-center self-center" title={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} aria-label={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} onclick={() => (obscure = !obscure)}>
						<Icon name={obscure ? 'visibility_outlined' : 'visibility_off_outlined'} size={24} />
					</button>
				{/snippet}
			</Field>
			<Field label="Repite la contraseña" icon="lock_reset_rounded" type={obscure ? 'password' : 'text'} autocomplete="new-password" bind:value={confirmation} error={errors.confirmation} onenter={() => void save()} />
			{#if error}<p class="text-error" role="alert">{error}</p>{/if}
		</div>
		<div class="mt-6 flex justify-end gap-2">
			<button type="button" class="min-h-11 rounded-[12px] px-[14px] font-semibold text-rose-deep disabled:opacity-50" disabled={busy} onclick={requestCancel}>Cancelar</button>
			<button type="submit" class="btn-filled disabled:bg-border disabled:text-muted" disabled={busy}>{#if busy}<Spinner light />{:else}Guardar contraseña{/if}</button>
		</div>
	</form>
</div>
{#if askCancel}
	<ConfirmDialog title="¿Cancelar los cambios?" message="Si sales ahora, se descartarán los cambios que no guardaste." cancelLabel="Seguir aquí" confirmLabel="Sí, cancelar" oncancel={() => (askCancel = false)} onconfirm={() => onclose(false)} />
{/if}

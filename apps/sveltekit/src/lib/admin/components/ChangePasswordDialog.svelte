<script lang="ts">
	import { onMount } from 'svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import { modal } from '../dialog.ts';
	import { discardCopy } from '../copy.ts';
	import { passwordErrorMessage, passwordProblem } from '../access.ts';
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
	let username = $state('');
	let form: HTMLFormElement | undefined = $state();

	onMount(() => {
		void client.auth.getSession().then(({ data }) => {
			username = data.session?.user.email ?? '';
		});
	});

	/** Cancelación segura: con texto escrito pide confirmar antes de descartar. */
	function requestCancel() {
		if (busy) return;
		if (password === '' && confirmation === '') onclose(false);
		else askCancel = true;
	}

	async function save() {
		if (busy) return;
		errors = {
			...(passwordProblem(password) ? { password: passwordProblem(password)! } : {}),
			...(confirmation === password ? {} : { confirmation: 'Las contraseñas no coinciden.' })
		};
		if (Object.keys(errors).length > 0) {
			await Promise.resolve();
			form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		busy = true;
		error = null;
		try {
			const { error: authError } = await client.auth.updateUser({ password });
			if (authError) error = passwordErrorMessage(authError);
			else {
				busy = false;
				onclose(true);
				return;
			}
		} catch (caught) {
			error = passwordErrorMessage(caught);
		}
		busy = false;
	}
</script>

<div class="admin-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-plum/50 p-4 sm:p-6" role="presentation">
	<div
		class="admin-dialog max-h-[calc(100dvh-32px)] w-full max-w-[468px] overflow-y-auto rounded-dialog border border-border bg-surface p-6 shadow-[0_12px_32px_rgba(59,37,41,0.25)]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="change-password-title"
		use:modal={{ onclose: requestCancel }}
	>
	<form
		bind:this={form}
		novalidate
		onsubmit={(event) => {
			event.preventDefault();
			void save();
		}}
	>
		<h2 id="change-password-title" class="font-display text-headline-sm font-semibold text-ink">Crear o cambiar contraseña</h2>
		<p class="mt-4 text-body-lg text-muted">Usa al menos 12 caracteres; combina letras, números y símbolos.</p>
		<input type="text" name="username" autocomplete="username" value={username} readonly hidden />
		<fieldset disabled={busy} class="m-0 mt-4 flex min-w-0 flex-col gap-3 border-0 p-0">
			<Field label="Nueva contraseña" icon="lock_outline" type={obscure ? 'password' : 'text'} autocomplete="new-password" name="new-password" bind:value={password} error={errors.password} testid="new-password">
				{#snippet suffix()}
					<button type="button" class="mr-1 flex h-11 w-11 items-center justify-center self-center rounded-input text-muted" title={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} aria-label={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} onclick={() => (obscure = !obscure)}>
						<Icon name={obscure ? 'visibility_outlined' : 'visibility_off_outlined'} size={24} />
					</button>
				{/snippet}
			</Field>
			<Field label="Repite la contraseña" icon="lock_reset_rounded" type={obscure ? 'password' : 'text'} autocomplete="new-password" name="confirm-password" bind:value={confirmation} error={errors.confirmation} testid="confirm-password" />
		</fieldset>
		{#if error}<p class="mt-3 text-error" role="alert">{error}</p>{/if}
		<div class="mt-6 flex flex-col-reverse gap-2 min-[400px]:flex-row min-[400px]:justify-end">
			<button type="button" class="min-h-[50px] rounded-pill px-[18px] font-semibold text-rose-deep disabled:opacity-50" disabled={busy} onclick={requestCancel}>Cancelar</button>
			<button type="submit" class="btn-filled disabled:bg-border disabled:text-muted" disabled={busy}>{#if busy}<Spinner light />Guardando…{:else}Guardar contraseña{/if}</button>
		</div>
	</form>
	</div>
</div>
{#if askCancel}
	<ConfirmDialog danger title={discardCopy.title} message={discardCopy.message} cancelLabel={discardCopy.keep} confirmLabel={discardCopy.discard} oncancel={() => (askCancel = false)} onconfirm={() => onclose(false)} />
{/if}

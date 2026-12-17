<script lang="ts">
	import AuthCard from './AuthCard.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { cleanEmail, loginErrorMessage, rateLimiter, validEmail } from '../access.ts';
	import type { SupabaseClient } from '@supabase/supabase-js';

	let { client }: { client: SupabaseClient } = $props();
	let email = $state('');
	let password = $state('');
	let obscure = $state(true);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let fieldErrors = $state<{ email?: string; password?: string }>({});

	async function login() {
		fieldErrors = {
			...(validEmail(email) ? {} : { email: 'Ingresa un correo válido.' }),
			...(password === '' ? { password: 'Ingresa tu contraseña.' } : {})
		};
		if (Object.keys(fieldErrors).length > 0 || busy) return;
		busy = true;
		error = null;
		try {
			rateLimiter.enforce('admin_login', 5, 60_000, 'Demasiados intentos de inicio de sesión. Espera un minuto antes de reintentar.');
			const { error: authError } = await client.auth.signInWithPassword({ email: cleanEmail(email), password });
			if (authError) error = loginErrorMessage(authError);
		} catch (caught) {
			error = caught instanceof Error && caught.message.startsWith('Demasiados') ? caught.message : loginErrorMessage(caught);
		} finally {
			busy = false;
		}
	}
</script>

<AuthCard testid="admin-login-card">
	<form
		novalidate
		onsubmit={(event) => {
			event.preventDefault();
			void login();
		}}
		class="flex flex-col gap-[14px]"
	>
		<div>
			<h1 class="font-display text-headline-lg">Expresiones</h1>
			<p class="mt-1 text-title-md">Panel administrativo</p>
		</div>
		<div class="mt-[10px]"></div>
		<Field label="Correo administrativo" icon="email_outlined" type="email" inputmode="email" autocomplete="email" bind:value={email} error={fieldErrors.email} testid="login-email" />
		<Field label="Contraseña" icon="lock_outline" type={obscure ? 'password' : 'text'} autocomplete="current-password" bind:value={password} error={fieldErrors.password} testid="login-password" onenter={() => void login()}>
			{#snippet suffix()}
				<button type="button" class="mr-1 flex h-11 w-11 items-center justify-center self-center rounded-[13px]" title={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} aria-label={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} onclick={() => (obscure = !obscure)}>
					<Icon name={obscure ? 'visibility_outlined' : 'visibility_off_outlined'} size={24} />
				</button>
			{/snippet}
		</Field>
		{#if error}<p class="text-error" role="alert">{error}</p>{/if}
		<button type="submit" class="btn-filled mt-2 disabled:bg-border disabled:text-muted" disabled={busy}>
			{#if busy}<Spinner light />{:else}<Icon name="login_rounded" size={24} />{/if}Ingresar
		</button>
		<p class="mt-0 text-center text-body-sm">
			El acceso requiere una cuenta con el permiso administrador asignado en Supabase y un código de verificación de tu aplicación autenticadora.
		</p>
	</form>
</AuthCard>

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
	let form: HTMLFormElement | undefined = $state();
	let lockLeft = $state(0);
	const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

	$effect(() => {
		if (lockLeft <= 0) return;
		const timer = setInterval(() => {
			lockLeft = rateLimiter.secondsUntilFree('admin_login', 5, 60_000);
			if (lockLeft <= 0) {
				error = null;
				clearInterval(timer);
			}
		}, 1000);
		return () => clearInterval(timer);
	});

	async function login() {
		if (busy || lockLeft > 0) return;
		fieldErrors = {
			...(validEmail(email) ? {} : { email: 'Ingresa un correo válido.' }),
			...(password === '' ? { password: 'Ingresa tu contraseña.' } : {})
		};
		if (Object.keys(fieldErrors).length > 0) {
			await Promise.resolve();
			form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		busy = true;
		error = null;
		try {
			rateLimiter.enforce('admin_login', 5, 60_000, 'Demasiados intentos.');
			const { error: authError } = await client.auth.signInWithPassword({ email: cleanEmail(email), password });
			if (authError) error = loginErrorMessage(authError);
		} catch (caught) {
			const wait = rateLimiter.secondsUntilFree('admin_login', 5, 60_000);
			if (wait > 0 && caught instanceof Error && caught.message === 'Demasiados intentos.') {
				lockLeft = wait;
				error = 'Demasiados intentos de inicio de sesión. Espera un minuto antes de reintentar.';
			} else error = loginErrorMessage(caught);
		} finally {
			busy = false;
		}
		if (error) {
			await Promise.resolve();
			const input = form?.querySelector<HTMLInputElement>('[data-testid="login-password"]');
			input?.focus();
			input?.select();
		}
	}
</script>

<AuthCard testid="admin-login-card" logo={88}>
	<form
		bind:this={form}
		novalidate
		onsubmit={(event) => {
			event.preventDefault();
			void login();
		}}
		class="flex flex-col gap-[14px]"
	>
		<div class="text-center">
			<h1 class="font-display text-[32px] leading-[1.1] font-semibold text-ink">Expresiones</h1>
			<p class="mt-1 text-title-md text-muted">Panel administrativo</p>
		</div>
		<div class="mt-[6px]"></div>
		<fieldset disabled={busy} class="m-0 flex min-w-0 flex-col gap-[14px] border-0 p-0">
			<Field label="Correo administrativo" icon="email_outlined" type="email" inputmode="email" autocomplete="username" name="email" autofocus={desktop} bind:value={email} error={fieldErrors.email} testid="login-email" />
			<Field label="Contraseña" icon="lock_outline" type={obscure ? 'password' : 'text'} autocomplete="current-password" name="password" bind:value={password} error={fieldErrors.password} testid="login-password">
				{#snippet suffix()}
					<button type="button" class="mr-1 flex h-11 w-11 items-center justify-center self-center rounded-input text-muted" title={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} aria-label={obscure ? 'Mostrar contraseña' : 'Ocultar contraseña'} onclick={() => (obscure = !obscure)}>
						<Icon name={obscure ? 'visibility_outlined' : 'visibility_off_outlined'} size={24} />
					</button>
				{/snippet}
			</Field>
		</fieldset>
		{#if error}<p class="text-error" role="alert">{error}{#if lockLeft > 0} <span class="tabular-nums">({lockLeft} s)</span>{/if}</p>{/if}
		<button type="submit" class="btn-filled mt-2 min-h-[52px] disabled:bg-border disabled:text-muted" disabled={busy || lockLeft > 0}>
			{#if busy}<Spinner light />Ingresando…{:else}<Icon name="login_rounded" size={24} />Ingresar{/if}
		</button>
	</form>
</AuthCard>

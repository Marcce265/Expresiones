<script lang="ts">
  import { tick } from 'svelte';

  let email = $state('');
  let password = $state('');
  let revealed = $state(false);
  let emailError = $state('');
  let passwordError = $state('');
  let notice = $state('');
  let summary = $state<HTMLElement>();

  async function validate(event: SubmitEvent) {
    event.preventDefault();
    emailError = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email.trim())
      ? ''
      : 'Ingresa un correo válido.';
    passwordError = password.length ? '' : 'Ingresa tu contraseña.';
    notice = '';
    if (emailError || passwordError) {
      await tick();
      summary?.focus();
      return;
    }
    notice =
      'El acceso se habilitará cuando esté conectado el inicio de sesión.';
    password = '';
  }
</script>

<section class="admin-card" aria-labelledby="admin-title">
  <h1 id="admin-title">Expresiones</h1>
  <p class="admin-subtitle">Panel administrativo</p>
  <form method="dialog" novalidate onsubmit={validate}>
    {#if emailError || passwordError}
      <div class="error-summary" role="alert" tabindex="-1" bind:this={summary}>
        <strong>Revisa los campos</strong>
        {#if emailError}<a href="#admin-email">{emailError}</a>{/if}
        {#if passwordError}<a href="#admin-password">{passwordError}</a>{/if}
      </div>
    {/if}
    <div class="admin-field">
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M3 5h18v14H3zm0 1 9 7 9-7" />
      </svg>
      <label class="visually-hidden" for="admin-email">
        Correo administrativo
      </label>
      <input
        id="admin-email"
        type="email"
        autocomplete="email"
        placeholder="Correo administrativo"
        required
        bind:value={email}
        aria-invalid={emailError ? 'true' : undefined}
        aria-describedby={emailError ? 'admin-email-error' : undefined}
      />
    </div>
    {#if emailError}<p class="field-error" id="admin-email-error">
        {emailError}
      </p>{/if}
    <div class="admin-field">
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2" />
      </svg>
      <label class="visually-hidden" for="admin-password">Contraseña</label>
      <input
        id="admin-password"
        type={revealed ? 'text' : 'password'}
        autocomplete="current-password"
        placeholder="Contraseña"
        required
        bind:value={password}
        aria-invalid={passwordError ? 'true' : undefined}
        aria-describedby={passwordError ? 'admin-password-error' : undefined}
      />
      <button
        type="button"
        class="icon-button"
        aria-label={revealed ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={revealed}
        onclick={() => (revealed = !revealed)}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path
            d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
          />
        </svg>
      </button>
    </div>
    {#if passwordError}<p class="field-error" id="admin-password-error">
        {passwordError}
      </p>{/if}
    <button type="submit" class="store-button admin-submit">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M14 4h6v16h-6M3 12h12m-4-4 4 4-4 4" />
      </svg>
      Ingresar
    </button>
    {#if notice}<p class="store-message" role="status">{notice}</p>{/if}
  </form>
  <p class="admin-note">
    El acceso requiere una cuenta con el permiso administrador asignado en
    Supabase y un código de verificación de tu aplicación autenticadora.
  </p>
</section>

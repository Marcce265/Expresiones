<script lang="ts">
  import { onMount, tick } from 'svelte';

  type Session = {
    step?: 'login' | 'enroll' | 'verify' | 'ready';
    factor?: string;
    image?: string;
    secret?: string;
    message?: string;
  };

  let session = $state<Session>({ step: 'login' });
  let pending = $state(false);
  let channel: BroadcastChannel | undefined;
  const endpoint = '/api/admin/session';
  const syncKey = 'expresiones-admin-session';
  const unavailable = 'El acceso está temporalmente indisponible.';

  async function request(command?: Record<string, string>) {
    const run = async () => {
      try {
        const result = await fetch(
          endpoint,
          command && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(command),
          },
        );
        const next = (await result.json()) as Session;
        if (next.step) {
          if (!command && next.step === 'enroll' && session.secret) return;
          if (
            next.step === 'ready' &&
            new URLSearchParams(location.search).get('view') !== 'cuenta'
          ) {
            location.replace('/api/admin/dashboard?view=panel');
          }
          session = next;
        } else if (!command || result.status >= 500) {
          session = { step: 'login' };
        }
        if (command || next.message) notice = next.message ?? '';
      } catch {
        session = { step: 'login' };
        if (command) notice = unavailable;
      }
    };
    if (navigator.locks) await navigator.locks.request(syncKey, run);
    else await run();
  }

  function sync() {
    if (!pending) void request();
  }

  onMount(() => {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel(syncKey);
      channel.onmessage = sync;
    }
    const timer = window.setInterval(() => {
      if (session.step !== 'login' && !document.hidden) sync();
    }, 30_000);
    const storage = (event: StorageEvent) => {
      if (event.key === syncKey) sync();
    };
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', sync);
    window.addEventListener('focus', sync);
    sync();
    return () => {
      channel?.close();
      clearInterval(timer);
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('focus', sync);
    };
  });

  async function submit(action: string, details: Record<string, string> = {}) {
    if (pending) return;
    pending = true;
    await request({ action, ...details });
    pending = false;
    if (channel) channel.postMessage(0);
    else {
      try {
        localStorage.setItem(syncKey, String(Date.now()));
      } catch {
        /* Focus also revalidates. */
      }
    }
  }

  function formAction(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const details = new FormData(form);
    if (session.step === 'ready') {
      void submit('password', {
        current: String(details.get('current')),
        password: String(details.get('password')),
      });
    } else if (session.factor) {
      void submit('verify', {
        factor: session.factor,
        code: String(details.get('code')),
      });
    }
    form.reset();
  }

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
    const credentials = { email: email.trim(), password };
    password = '';
    revealed = false;
    await submit('login', credentials);
  }
</script>

<section class="admin-card" aria-labelledby="admin-title">
  <h1 id="admin-title">Expresiones</h1>
  <p class="admin-subtitle">Panel administrativo</p>
  {#if session.step === 'login'}
    <form method="dialog" novalidate onsubmit={validate}>
      {#if emailError || passwordError}
        <div
          class="error-summary"
          role="alert"
          tabindex="-1"
          bind:this={summary}
        >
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
      <button
        type="submit"
        class="store-button admin-submit"
        disabled={pending}
      >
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
    </form>
    <p class="admin-note">
      El acceso requiere una cuenta con el permiso administrador asignado en
      Supabase y un código de verificación de tu aplicación autenticadora.
    </p>
  {:else}
    {#if session.step === 'ready'}
      <h2>Sesión administrativa verificada</h2>
      <a href="/api/admin/dashboard?view=panel">Volver al panel</a>
      <details>
        <summary>Cambiar contraseña</summary>
        <form method="dialog" onsubmit={formAction}>
          <label for="current-password">Contraseña actual</label>
          <input
            id="current-password"
            name="current"
            type="password"
            autocomplete="current-password"
            required
          />
          <label for="new-password">Contraseña nueva</label>
          <input
            id="new-password"
            name="password"
            type="password"
            autocomplete="new-password"
            minlength="14"
            maxlength="72"
            required
          />
          <p class="admin-note">
            Usa 14 caracteres o más, con mayúsculas, minúsculas, números y
            símbolos.
          </p>
          <button class="store-button" disabled={pending}>
            Guardar contraseña
          </button>
        </form>
      </details>
    {:else if session.step === 'enroll'}
      <h2>Configura tu aplicación autenticadora</h2>
      <p>Vincula tu cuenta para obtener los códigos de verificación.</p>
      <button
        class="store-button"
        onclick={() => submit('enroll')}
        disabled={pending}
      >
        Generar código QR
      </button>
    {:else}
      <h2>Verifica tu identidad</h2>
      {#if session.image}
        <img
          src={session.image}
          alt="Código QR para vincular tu aplicación autenticadora"
          width="192"
          height="192"
        />
        <p>
          También puedes ingresar esta clave en tu aplicación <code>
            {session.secret}
          </code>
        </p>
      {/if}
      <form method="dialog" onsubmit={formAction}>
        <label for="admin-code">Código del autenticador</label>
        <input
          id="admin-code"
          name="code"
          autocomplete="one-time-code"
          inputmode="numeric"
          pattern={'[0-9]{6}'}
          maxlength="6"
          required
        />
        <button class="store-button" disabled={pending}>
          Verificar código
        </button>
      </form>
    {/if}
    <p>
      <button
        type="button"
        class="store-button"
        onclick={() => submit('logout')}
        disabled={pending}
      >
        Cerrar sesión
      </button>
    </p>
  {/if}
  {#if notice}<p class="store-message" role="status">{notice}</p>{/if}
</section>

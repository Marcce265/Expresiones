interface TurnstileOptions {
  sitekey: string;
  action: string;
  language: string;
  callback(token: string): void;
  'error-callback'(): void;
  'expired-callback'(): void;
}
interface Turnstile {
  render(container: HTMLElement, options: TurnstileOptions): string;
  remove(widget: string): void;
}
type TurnstileWindow = Window & { turnstile?: Turnstile };
const site = window as TurnstileWindow;
let script: Promise<void> | undefined;

function loadTurnstile() {
  return (script ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    const timeout = setTimeout(() => failed(), 9_000);
    function failed() {
      clearTimeout(timeout);
      script = undefined;
      tag.remove();
      reject(
        new Error('No pudimos cargar la verificación. Inténtalo de nuevo.'),
      );
    }
    tag.onload = () => {
      clearTimeout(timeout);
      resolve();
    };
    tag.onerror = failed;
    tag.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    document.head.append(tag);
  }));
}

async function challenge(container: HTMLElement, sitekey: string) {
  await loadTurnstile();
  const turnstile = site.turnstile;
  if (!turnstile) throw new Error('No pudimos iniciar la verificación.');
  let id: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => failed(), 180_000);
      function failed() {
        clearTimeout(timer);
        reject(
          new Error('La verificación venció o falló. Inténtalo de nuevo.'),
        );
      }
      try {
        id = turnstile.render(container, {
          sitekey,
          action: 'consent',
          language: 'es',
          callback: (token) => {
            clearTimeout(timer);
            resolve(token);
          },
          'error-callback': failed,
          'expired-callback': failed,
        });
      } catch {
        failed();
      }
    });
  } finally {
    if (id) turnstile.remove(id);
  }
}

export async function recordConsent(container: HTMLElement, id: string) {
  const config = await fetch('/api/consent', {
    signal: AbortSignal.timeout(5000),
  });
  if (!config.ok)
    throw new Error(
      'El registro de consentimiento no está disponible. Inténtalo más tarde.',
    );
  const { sitekey } = (await config.json()) as { sitekey: string };
  const token = await challenge(container, sitekey);
  const result = await fetch('/api/consent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      id,
      context: 'checkout_coordination',
      token,
      termsAccepted: true,
      privacyAccepted: true,
    }),
  });
  if (result.status === 429)
    throw new Error(
      'Se alcanzó el límite de intentos. Vuelve a intentarlo más tarde.',
    );
  if (!result.ok)
    throw new Error(
      'El consentimiento no se pudo registrar. Vuelve a intentarlo.',
    );
}

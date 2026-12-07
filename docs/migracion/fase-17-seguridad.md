# Fase 17. Auditoría defensiva

Astro genera las huellas SHA-256 de los scripts y estilos inline. El build copia la política a las cabeceras HTTP de Pages, con perfiles separados para la tienda, el panel, la coordinación con OpenStreetMap y la revisión con Turnstile. CI publica primero el perfil Report-Only en un preview y comprueba las rutas y su uso en Chromium. Después publica la política bloqueante y repite la comprobación. La revisión registra únicamente la directiva y el tipo de infracción.

Pages aplica HSTS, `nosniff`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `object-src 'none'`, `base-uri 'self'` y políticas de referencia y permisos. La configuración de coordinación permite geolocalización solo en su propia ruta. El editor de imágenes permite la compilación WASM exclusivamente en su formulario protegido. [Cabeceras de Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/headers/) · [CSP de Turnstile](https://developers.cloudflare.com/turnstile/reference/content-security-policy/)

| Superficie | Evidencia |
|---|---|
| Texto administrado y atributos | Las vistas escapan los campos y la tienda inserta texto, con pruebas de serialización HTML y JSON. Las imágenes admiten rutas locales o del bucket autorizado y MIME explícito. |
| Redirecciones y peticiones | Orígenes exactos, enlaces locales en redirecciones del panel, fetches a Supabase y Turnstile con destino fijo, y validación de origen en las escrituras con sesión. |
| Autorización | Access en el host canónico, TOTP y AAL2 en Pages y PostgreSQL. Los contratos verifican los roles anónimo, AAL1 y AAL2, permisos de Storage y ACL de las RPC. Las RPC de escritura preservan control de edición concurrente. |
| Cotización | PDF y Excel validan datos de nuevo. Excel usa celdas de texto para valores ingresados por el visitante. |
| Artefacto y dependencias | CI verifica el build, Gitleaks, ausencia de source maps, dependencias y tamaño de descarga. |
| Staging | ZAP 2.17.1 analiza en modo pasivo un conjunto fijo de GET públicos. Las comprobaciones de sesión y RLS se ejecutan aparte con cuentas sintéticas. [ZAP Passive Scanner](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/) |

```sh
pnpm -C apps/web build
pnpm -C apps/web verify:bundle
pnpm -C apps/web audit --audit-level high
node apps/web/scripts/verify-staging-headers.mjs https://expresiones-astro-staging.pages.dev
node apps/web/scripts/zap-staging-passive.mjs
```

El rollback vuelve al despliegue anterior de Pages en staging. La fase añade contratos SQL de comprobación. Los secretos de despliegue y de Auth se inyectan en el entorno de trabajo.

# Expresiones Web

La Fase 1 entrega la base de Astro con TypeScript estricto, CSS, una isla Svelte 5 con runes y Nano Stores. El inicio tiene una prueba de hidratación y `/admin/` muestra un aviso provisional. Las vistas son estáticas y funcionan con el catálogo y la base de datos desconectados.

## Entorno local

Usa Node 22.23.1, pnpm 12.4.2 y Supabase CLI 3.5.0. En Linux puedes usar Docker o apuntar `DOCKER_HOST` al socket de Podman. Conserva solo datos de prueba en el Supabase de este checkout, porque `verify` restablece su base local.

```sh
pnpm -C apps/web install --frozen-lockfile
pnpm -C apps/web exec playwright install --with-deps chromium
npx supabase@3.5.0 start
pnpm -C apps/web verify
```

Para desarrollar, ejecuta `pnpm -C apps/web dev`. Para servir el artefacto ejecuta `pnpm -C apps/web build` y `pnpm -C apps/web preview`. Playwright deja capturas de referencia en `apps/web/test-results/visual/` e informes de axe en `apps/web/test-results/a11y/`. Lighthouse ejecuta tres mediciones por vista y guarda los informes en `apps/web/.lighthouseci/`.

## Integración y despliegue de pruebas

Cada PR a `migracion/astro-web` exige `migration-gate`. Comprueba formato, lint, tipos, unitarias con cobertura, reset y contratos de BD locales, integración anónima, dos builds desde checkouts limpios en la misma ruta absoluta, secretos, Chromium móvil y escritorio, accesibilidad y rendimiento. El pipeline de Flutter sigue asociado a la rama de producción.

- Las compilaciones aceptan `APP_STAGE=local`, `preview` y `staging`. En esta fase, el build rechaza `PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE*` y `SUPABASE_SECRET*`. Las pruebas de API usan exclusivamente el Supabase de loopback en el puerto 54321.
- El workflow publica por Direct Upload en el proyecto `expresiones-astro-staging`. Si el proyecto está vacío, el workflow inicializa el dominio con una página aislada antes de publicar el primer preview. El preview del commit exacto debe pasar antes del merge. La rama de fase tiene URL de preview propia y `migracion/astro-web` actualiza el alias de staging. Está prohibida la indexación mediante `robots.txt` y `X-Robots-Tag`.
- El workflow usa `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN` del repositorio. En el panel de Cloudflare, Workers & Pages muestra los despliegues del proyecto de pruebas y la acción de rollback. El ensayo vuelve a una versión aprobada tras desplegar otra copia del mismo artefacto y comprueba el alias. [Rollback de Cloudflare Pages](https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/rollback/)
- Cuando corresponda conectar un panel funcional, registra `/admin/*` como aplicación en Cloudflare Zero Trust Access con la allowlist administrativa. Configura los redirects de ese entorno, desactiva inscripciones y SMS, y prueba TOTP AAL2 en el Supabase destinado a pruebas antes de publicar. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/) · [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa)

# Fase 3 · Contratos web de Supabase

El proyecto gratuito `expresiones-astro-staging` usa exclusivamente fixtures sintéticos. En local y staging se ejecutaron las migraciones desde `202612010002` hasta `202612010006`. El SQL de retirada se reserva en producción para el corte aprobado de la Fase 20. En producción solo se cambió el ajuste de Auth que bloquea el registro público. Se cotejaron los ajustes de SMS, TOTP y redirects.

## Contratos

- `get_public_storefront_snapshot_v1()` es la única RPC de aplicación disponible para visitantes. Proyecta las categorías, familias y variantes activas, tramos, imágenes y configuración autorizada. La capacidad expone puntos disponibles por fecha, sin datos de reservas ni notas internas.
- Las RPC administrativas exigen allowlist y sesión AAL2. El guardado de familias y variantes, el reordenamiento y el guardado de configuración/capacidad comprueban una revisión optimista y son transaccionales. El contador aumenta una sola vez por transacción de guardado.
- La escritura de popularidad queda deshabilitada para los roles de navegador. El registro de consentimiento usa dos aceptaciones explícitas, un UUID idempotente y límites de ocho solicitudes por cliente y 600 globales por ventana horaria. La RPC de escritura solo es ejecutable con la credencial del servidor.
- Storage entrega las imágenes del catálogo públicamente. Escritura y listado administrativo exigen AAL2. El bucket admite JPEG, PNG y WebP de hasta 8 MiB.
- El contrato aborta si detecta cuentas fuera de la allowlist, perfiles, pedidos o el bucket de avatares. En el corte, conserva y retira los avatares mediante la API de Storage antes de aplicar el contrato. Los archivos de Storage se copian aparte del dump de PostgreSQL.

## Controles de panel

- Supabase Auth → Providers → Email/Phone. Comprueba registro desactivado, SMS desactivados y TOTP habilitado. Auth → URL Configuration admite solo el dominio del entorno y la ruta de admin adecuada. Para dar de alta a un administrador, un operador de BD emite un permiso temporal para su email en `storefront_private.user_provisioning`, crea el usuario desde Auth, lo añade a `public.admins` y verifica su TOTP. La base consume el permiso al crear la cuenta.
- Cloudflare Turnstile → Add widget. Restringe hostnames a los usados por cada entorno. La futura web enviará la acción `consent` y el token al mismo origen. La función valida el token, el hostname y la acción con Siteverify y conserva solo un hash de la dirección para el límite. El preview de ramas no acepta escrituras. El endpoint de staging permanece cerrado hasta configurar sus cuatro bindings del servidor. [Documentación de Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- Cloudflare Zero Trust → Access → Applications. Antes de exponer el panel funcional, crea una aplicación para `/admin/*` y concede acceso a los administradores autorizados. El panel actual de staging sigue siendo una vista estática. El segundo administrador real depende de la identidad que autorice el titular. El ensayo usó dos administradores sintéticos con TOTP real.
- El gateway gestionado de Supabase admite CORS para todos los orígenes. Restringe el origen en las Functions propias. La API directa se protege con permisos PostgreSQL, RLS y AAL2. [Comportamiento del gateway Supabase](https://supabase.com/docs/guides/self-hosting/self-hosted-envoy)

## Verificación y recuperación

```sh
pnpm -C apps/web verify
node scripts/supabase/fase3-snapshot-benchmark.mjs
npx --offline supabase db lint --local --schema public,storefront_private --level error --fail-on error
```

El CI prueba los repositorios Flutter contra el esquema previo al corte antes de aplicar la limpieza en la base de pruebas. La suite posterior valida el escenario web con pgTAP y sesiones reales en GoTrue. El benchmark usa el catálogo público versionado dentro de una transacción que revierte sus fixtures.

El punto de retorno es el respaldo cifrado de esquema y datos, junto al inventario y los binarios de Storage. El ensayo de restauración aislada se describe en [Fase 2](fase-2-supabase.md). Para revertir un despliegue de la web de pruebas se vuelve al despliegue anterior del proyecto Pages y se verifica el alias. Si se revierte el contrato de BD, restaura primero en una instancia desechable y verifica filas, permisos y rutas de imagen antes de desviar tráfico.

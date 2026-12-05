# Fase 12. Autenticación administrativa

El formulario de Astro conserva el acceso de Expresiones. Pages Functions gestiona correo y contraseña, la pertenencia a `public.admins`, la inscripción o reto TOTP y la prueba `can_admin_write()`. Solo una respuesta administrativa AAL2 confirmada por Supabase habilita el panel. La Function usa cookies HttpOnly, Secure y SameSite=Strict, y las renueva al aproximarse el vencimiento. Las pestañas comparten la revalidación de estado. Las respuestas que contienen la inscripción son privadas y no se almacenan en caché.

El dominio canónico de staging se vincula solamente al Supabase de pruebas. Los previews rechazan el endpoint de sesión. El QR se genera dentro de la Function. El contrato SQL registra una huella HMAC temporal durante 90 segundos para impedir que un código ya consumido habilite otra sesión. La clave se mantiene en Pages y la huella se calcula con un prefijo reservado para este uso.

## Recuperación de un autenticador

1. El titular confirma la identidad del administrador por el canal acordado y verifica que el segundo administrador conserva acceso. Registra el incidente y la autorización sin incluir códigos ni datos del autenticador.
2. Si se sospecha pérdida de control de la cuenta, retira temporalmente su fila en `public.admins` para cerrar el acceso al panel. Conserva los datos necesarios para restituir esa misma autorización.
3. En el proyecto Supabase del entorno correcto, abre **Authentication → Users** y localiza la cuenta exacta. Revoca sus sesiones y retira el factor perdido desde **Multi-factor authentication**. Si la pantalla no ofrece la eliminación, un operador autorizado usa la operación administrativa `DELETE /auth/v1/admin/users/{userId}/factors/{factorId}` en un canal controlado.
4. Restituye la autorización que corresponda. El titular vuelve a entrar con su contraseña, vincula su nuevo autenticador y verifica un TOTP. Comprueba que el panel solo se abre después de la nueva verificación. Si se perdió también la contraseña, usa el canal autorizado de recuperación de Supabase.

## Configuración de Cloudflare y Supabase

- Cloudflare Zero Trust → Access controls → Applications. Protege las rutas `/admin`, `/admin/*`, `/api/admin` y `/api/admin/*` bajo la misma aplicación del dominio del entorno. Limita el acceso a las identidades administrativas y configura el proveedor de identidad. Comprueba también las rutas raíz sin barra y el host alternativo de Pages. Mantén la tienda pública disponible. En un dominio propio, enlaza y valida primero el dominio de Pages y habilita Access después. [Aplicaciones y rutas de Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/), [Configuración de Access para Pages](https://developers.cloudflare.com/pages/platform/known-issues/).
- Comprueba anónimamente que la tienda carga y las rutas administrativas redirigen al acceso o devuelven 401/403. Completa el flujo con las dos identidades administrativas y verifica que siguen necesitando TOTP de Supabase. Repite desde el host alternativo de Pages para comprobar que no abre el panel ni la API administrativa.
- Supabase → Authentication. Mantén los registros públicos y SMS deshabilitados, TOTP habilitado y los redirect URLs restringidos al dominio y las rutas aprobadas. Emite permisos de aprovisionamiento de un solo uso para altas autorizadas. Comprueba la lista de administradores con un operador de base de datos.

## Verificación y reversión

```sh
pnpm -C apps/web verify
npx --offline supabase db push --remote=clvxfpvkufuixfraqwil --dry-run --skip-vault
(cd apps/web && ADMIN_SMOKE_LOCAL_FUNCTION=1 node --test tests/staging/admin.mjs)
(cd apps/web && node --test tests/staging/admin.mjs)
```

El último comando apunta al Pages canónico de staging. Requiere un token de servicio de Access limitado a la aplicación de pruebas, inyectado en el entorno como `CF_ACCESS_CLIENT_ID` y `CF_ACCESS_CLIENT_SECRET`. El workflow comprueba Access en el panel y la API antes de publicar en staging. Los comandos de autenticación crean y retiran solo sus propias cuentas sintéticas. El rollback de Pages recupera el deployment previo. Para revertir además el guard de TOTP, desactiva primero el tráfico de la sesión administrativa y aplica `scripts/supabase/fase12-rollback-totp.sql` en el entorno autorizado. CI ensaya esta operación dentro de una transacción local y verifica la ausencia de la tabla y la RPC antes de deshacer el ensayo transaccional.

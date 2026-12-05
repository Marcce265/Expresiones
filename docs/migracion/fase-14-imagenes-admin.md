# Fase 14. Imágenes del catálogo

El catálogo administrativo enlaza a **Cambiar imagen principal** y **Cambiar imagen de variante**. El navegador comprueba integralidad del contenedor, MIME, firma, 8 MiB por archivo, 8 000 px por lado y 24 megapíxeles. Decodifica con la orientación EXIF y conserva el canal alfa. Los archivos estáticos se convierten a WebP con límites de 1200 px para detalle y 480 px para miniatura. Las imágenes se guardan sin animación. Los formatos animados se rechazan. Si el navegador devuelve un formato distinto de WebP, el formulario carga el codificador WASM de jSquash desde su propio dominio.

La página y los recursos del editor están detrás de Cloudflare Access en el dominio canónico. La API requiere AAL2 y valida nuevamente los dos WebP y sus dimensiones. El Worker solo valida el contenedor y transmite los bytes. El bucket aplica 8 MiB, lectura pública y escritura AAL2. Los pares se suben con nombres nuevos y sin sobrescritura a `admin-images/v1/`. Los bytes públicos se entregan en `/media/catalog/` con caché inmutable de un año. El presupuesto existente de JavaScript del escaparate sigue en 50 KiB gzip. CI verifica aparte el controlador y el codificador aislados.

La reserva del par impide que otra cuenta reutilice sus rutas. Una RPC serializa el guardado con la revisión del catálogo y confirma las dos referencias en una sola transacción. Un conflicto deja vigente la imagen anterior. Si falla el envío, se cancela la reserva y se retiran solo los archivos de esa carga. Si se pierde la respuesta de un commit, la cancelación no puede borrar un par publicado. Las rutas antiguas se conservan después del guardado y pueden volver a cargarse como un par nuevo. Los archivos legados quedan fuera de la limpieza de este editor.

## Mantenimiento

1. Entra en **Mantenimiento de imágenes** con una sesión AAL2.
2. Confirma **Ejecutar limpieza**. La primera ejecución marca los pares sin referencias. Las siguientes retiran hasta 100 objetos que lleven al menos siete días sin uso. La política de Storage comprueba que sigan sin referencias antes de borrar.
3. Antes del corte, asocia el dominio de la tienda a Pages y configura una Cache Rule sobre `/media/catalog/*` con elegibilidad y Edge TTL de un año. En staging `pages.dev` la caché se gestiona mediante la Cache API de Pages Functions. [Reglas de caché de Cloudflare](https://developers.cloudflare.com/cache/how-to/cache-rules/)

## Verificación y rollback

```sh
pnpm -C apps/web exec playwright install --with-deps chromium webkit
pnpm -C apps/web verify
(cd apps/web && ADMIN_SMOKE_IMAGES=1 ADMIN_SMOKE_LOCAL_FUNCTION=1 node --test tests/staging/admin.mjs)
(cd apps/web && ADMIN_SMOKE_IMAGES=1 node --test tests/staging/admin.mjs)
```

El último comando usa un token de servicio temporal de Access limitado a staging, inyectado como `CF_ACCESS_CLIENT_ID` y `CF_ACCESS_CLIENT_SECRET`. Las pruebas crean archivos y cuentas sintéticas, cotejan el manifiesto y retiran sus fixtures al terminar. Para revertir, restaura primero el despliegue anterior de Pages. El SQL `scripts/supabase/fase14-rollback-imagenes-admin.sql` retira las RPC y políticas añadidas en esta fase. Los campos de catálogo y los archivos guardados siguen disponibles después de esa reversión.

# Fase 6. Catálogo público y caché

`GET /api/catalog` pide el snapshot público v1 a Supabase con una clave publicable de staging. Valida los datos, calcula el precio en céntimos y publica las fichas, con un máximo de 256 KiB y un timeout de origen de 2,5 segundos. El navegador obtiene un `ETag` de `contentVersion`. Cloudflare puede añadir el prefijo `W/` al comprimir el JSON. Con la versión vigente, el servidor devuelve `304` con un cuerpo vacío. [ETag y Cloudflare](https://developers.cloudflare.com/cache/reference/etag-headers/)

Cloudflare guarda el resultado por hostname. Durante 50 segundos lo usa directamente. Después lo sirve mientras revalida en segundo plano. Reserva así tiempo para la revalidación del navegador dentro del objetivo de 60 segundos. Conserva una versión válida por hasta 24 horas ante un fallo de Supabase. La función agrupa solicitudes concurrentes del mismo isolate e interrumpe los reintentos de origen por 10 segundos tras un fallo. El navegador carga el catálogo cuando su cuadrícula entra en pantalla o durante una búsqueda, agrupa solicitudes y usa la vigencia restante de la respuesta para programar la próxima consulta, incluso tras un `304`.

Si falla la API, la web recupera la última versión validada en IndexedDB. Si hace falta, carga `/catalog-fallback.json`, construido con el inventario público versionado. Mientras se resuelve la consulta conserva la selección en HTML. Con una primera navegación sin conexión y sin HTML previamente disponible, se aplica el comportamiento offline normal del navegador. El carrito conserva su almacenamiento independiente. La entrega pública usa HTTP y carece de suscripciones.

## Imágenes

Las fichas usan URLs del mismo dominio. `/media/catalog/` entrega por streaming los bytes de Storage y guarda el archivo con caché inmutable de un año. Cambiar una foto exige crear rutas nuevas. Las dimensiones 480 px y 1200 px se publican como miniatura y detalle cuando existen ambas variantes. Los WebP legados se entregan con las dimensiones originales de Storage. El cuadro de la foto queda reservado incluso si tarda o falla. La portada prioriza una sola imagen principal.

En staging, GitHub pasa `CATALOG_STAGING_PUBLISHABLE_KEY` como variable al proceso de despliegue y Wrangler la instala únicamente como binding de la función. Para el corte, configura el dominio de la tienda en Cloudflare y la Cache Rule que coincide con `/media/catalog/*`, con elegibilidad de caché, Edge TTL de un año y origen de producción habilitado por el corte. El almacenamiento conserva la lectura pública y el admin debe continuar generando rutas nuevas por cada subida. [Cache Rules de Cloudflare](https://developers.cloudflare.com/cache/how-to/cache-rules/)

## Reproducción

```bash
pnpm -C apps/web build
pnpm -C apps/web verify:bundle
node --test apps/web/tests/integration/catalog-runtime.test.mjs
pnpm -C apps/web test:unit
pnpm -C apps/web test:e2e
pnpm -C apps/web test:visual
pnpm -C apps/web test:a11y
pnpm -C apps/web test:lighthouse
```

La prueba local de Pages usa un origen de prueba en el puerto 54321 y comprueba que diez solicitudes simultáneas necesiten una sola lectura al origen. La fila de `scripts/supabase/fase6-staging.sql` y sus dos archivos del bucket se reservan para staging. El pipeline comprueba que la API real entrega 200 y 304, que la última respuesta viene de caché y que ambos WebP son válidos e inmutables. El rollback consiste en seleccionar el despliegue anterior de Cloudflare. Esta fase no necesita migrar el esquema.

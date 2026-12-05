# Fase 16. Verificación de publicaciones del panel

El catálogo, las tarjetas HTML iniciales, las fichas y el sitemap consultan la misma revisión pública. Pages sirve una ficha generada si coincide con esa revisión. Para las altas y los cambios posteriores usa la plantilla de ficha con los datos vigentes. Un producto que desaparece del snapshot devuelve 404, incluso si el artefacto contiene su ficha anterior. El sitemap usa únicamente las familias visibles de la revisión. Al compilar con un snapshot, el HTML y el respaldo local usan ese mismo inventario público.

El catálogo mantiene su TTL de 50 s y el ETag versionado. Con un ETag vigente responde 304 con cuerpo vacío. Si el origen falla después de vencer la frescura, mantiene la última copia comprobada. Las rutas públicas siguen usando HTTP, sin suscripciones Realtime. [Cloudflare Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)

## Comprobación del gate

- Pages local prueba caché fría, concurrencia, HIT y 304. Simula una interrupción del origen tras el TTL real y comprueba que el catálogo, el sitemap y la ficha siguen usando la última revisión válida. El origen que se interrumpe es sintético.
- Staging usa un administrador sintético con TOTP y token temporal de Access. Crea una familia oculta con variantes y tramos, sube WebP, publica, cambia el nombre, el slug, el precio, la descripción y un tramo, reemplaza la imagen y comprueba los bytes y la caché. Después reordena, oculta, consulta el slug antiguo y restaura el producto.
- La misma prueba cambia la portada, el formulario y la capacidad. Verifica el HTML, el cálculo de entrega, la auditoría y la revisión de cada guardado. Comprueba el catálogo y la ficha en ≤60 s, y reconstruye el HTML estático y el sitemap en ≤15 min. Al cerrar restaura los ajustes y retira exclusivamente sus propios productos, imágenes, auditorías y cuenta de ensayo.

```sh
pnpm -C apps/web build
pnpm -C apps/web verify:bundle
node --test apps/web/tests/integration/catalog-runtime.test.mjs
(cd apps/web && ADMIN_SMOKE_PUBLICATION=1 ADMIN_SMOKE_LOCAL_FUNCTION=1 node --test tests/staging/admin.mjs)
(cd apps/web && ADMIN_SMOKE_PUBLICATION=1 node --test tests/staging/admin.mjs)
```

El último comando usa el staging de Pages y Supabase. Inyecta `CF_ACCESS_CLIENT_ID` y `CF_ACCESS_CLIENT_SECRET` en el proceso de prueba. La reconstrucción SEO escribe en el directorio local de build. El CI comprueba el rollback de Pages y esta fase prescinde de migraciones SQL.

# Fase 7. Rutas, HTML y SEO

Astro genera la portada, los cinco módulos del catálogo, las fichas conocidas, la ayuda y los documentos legales. El carrito, la cotización, la coordinación y la revisión tienen rutas propias que las siguientes fases conectarán al flujo de compra. Los enlaces de soporte, las migas y las fichas se pueden compartir y recargar. Las cinco URLs legales antiguas redirigen a sus rutas nuevas. El Libro muestra el canal de atención publicado y los plazos de la tienda. El formulario, su validación y Turnstile forman parte de la fase de escrituras públicas.

La web incluye canonical, Open Graph y Twitter. Las fichas generan JSON-LD con su identidad y foto cuando existe. El esquema omite disponibilidad, reseñas y ofertas. Todos los hosts de prueba mantienen `noindex, nofollow` y `Disallow: /`. La rama de corte tendrá que establecer el dominio definitivo en `apps/web/site-origin.mjs` y conservar la exclusión de `/admin/` y las rutas de pedido al abrir la indexación pública.

Pages sirve el HTML estático para las fichas ya generadas. Para un identificador nuevo, usa el mismo snapshot de la Fase 6 y devuelve HTML completo con canonical y schema. Una ficha inexistente responde `404`. Si Supabase no responde y se agotaron las copias, una ficha nueva responde `503` y `Retry-After`. El mapa del sitio que sirve Pages incorpora los identificadores nuevos con la misma vigencia que el catálogo. El script de build de staging reconstruye todas las fichas en un lote a partir del snapshot público y conserva la semilla de referencia del entorno aislado. El siguiente despliegue promueve las fichas nuevas a archivos estáticos. El pipeline prueba el fallback dinámico en preview y el archivo estático generado en staging.

La guía de Jashy tiene HTML inicial y carga sus controles Svelte con `client:visible` cuando se abre el diálogo. Sin JavaScript el enlace lleva a la guía en Ayuda.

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

La compilación agrupada de staging usa `APP_STAGE=staging` y el secreto de clave publicable configurado en GitHub Actions. El snapshot temporal se borra al terminar. El rollback usa el despliegue anterior de Cloudflare Pages de staging. Esta fase no requiere cambios de esquema.

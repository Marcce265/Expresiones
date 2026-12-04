# Fase 8. Inicio, catálogo y producto

El catálogo comparte el motor de relevancia validado contra Dart y el cálculo de precios en céntimos. El inicio usa los textos y la foto configurados en Supabase, ordena los destacados por la prioridad publicada y mantiene la selección estática como respaldo. La analítica sigue apagada. El catálogo ofrece los cinco módulos, búsqueda en español y grupos de 24 resultados. Una búsqueda se puede compartir y recuperar con atrás y adelante.

La ficha pública entrega en HTML la foto, el nombre y el precio iniciales. En Pages, `?opcion=` selecciona la misma variante desde el servidor. Una firma derivada del identificador, la variante, la foto y el precio comprueba que los controles Svelte parten de ese estado. Los cambios actualizan la opción, el precio unitario, el total y la foto sin deformar su proporción. Ramos y regalos admiten una nota opcional para la consulta por WhatsApp. La interfaz de carrito se conecta en la Fase 9.

`GET /api/catalog` conserva las tarjetas y añade opciones activas, escalas y los campos autorizados de portada. El formato usa `catalog-v2` en ETag para que las copias previas se renueven. Se conserva el límite de 256 KiB y la estrategia de Cloudflare, IndexedDB y respaldo estático. Las imágenes siguen pasando por el mismo dominio. Un fallo de red conserva la última copia y el catálogo informa su estado.

`scripts/supabase/fase8-staging.sql` añade dos opciones, una retirada y una escala a la ficha sintética de la Fase 6. Su alcance se limita a staging. No requiere migrar el esquema. La publicación verifica la opción `vinotinto`, su precio inicial S/ 12,50, la escala de S/ 10,75 desde 12 unidades y la exclusión de la opción retirada.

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

# Fase 9. Carrito y cotización

El catálogo permite añadir rápido una opción identificada. La ficha permite añadir cantidad, variante y personalización. La cotización agrupa por familia y calcula importes en céntimos con el motor cotejado contra Dart. Sus cantidades, líneas y precios unitarios se calculan cada vez desde la selección y las reglas de precios. El límite es de 40 líneas y 500 unidades por línea.

IndexedDB guarda el borrador versionado con una transacción que lee y escribe el carrito. Esto serializa las altas de pestañas distintas. El contador y las otras pestañas reciben cambios por BroadcastChannel o eventos de almacenamiento. Un espejo local conserva la clave que lee Flutter y permite importar un carrito anterior. Si IndexedDB no abre, se usa almacenamiento local con bloqueo cuando el navegador lo ofrece. Si fallan los medios de persistencia, la copia se conserva en memoria hasta salir de la página y la interfaz lo anuncia.

El borrador conserva los insumos de precios aceptados, separados del catálogo vigente. Cuando el catálogo cambia, la pantalla muestra los precios anteriores y actuales, las líneas retiradas y los límites de stock. Una actualización requiere confirmación. La cotización habilita el enlace de coordinación al comprobar el catálogo y resolver los cambios. El formulario de coordinación corresponde a la Fase 10.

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

El rollback del despliegue se prueba en Cloudflare Pages de staging. El carrito vive en el navegador y esta fase conserva el esquema de Supabase.

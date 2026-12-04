# Fase 10. Coordinación de entrega

La cotización ofrece recojo en Huancayo o envío a una agencia Shalom. La configuración pública de Supabase controla los campos adicionales, su obligatoriedad, ámbito y tipo de entrada. La tienda pide nombre, apellidos y teléfono en ambos métodos, y DNI para Shalom. Tras validar el formulario, conserva los datos de contacto en la sesión de la pestaña durante la transición a revisión. La clave vigente caduca a los 15 minutos y exige que el carrito coincida.

Pages Functions lee el snapshot público con la clave publicable. Compara los precios aceptados, comprueba variantes y stock, y calcula la carga con la cantidad y los puntos de producción de cada línea. La mayor anticipación de las líneas determina el primer día posible. El calendario usa la hora de Lima, el horizonte publicado, los días habilitados, los cierres, la capacidad y los horarios vigentes. Antes de abrir la revisión, la función vuelve a leer el snapshot y comprueba la selección. Esta operación consulta disponibilidad y deja el inventario y la capacidad libres para la confirmación posterior.

El directorio público parte del archivo de Flutter y conserva solo las agencias visibles aptas para recibir. Se solicita al elegir Shalom. Buscar una agencia cercana requiere pulsar «Usar mi ubicación». Las coordenadas del visitante se procesan en el navegador. La CSP y el permiso de geolocalización se habilitan para coordinación. El mapa se importa al pulsar «Ver mapa» y se puede abrir también mediante el enlace externo.

El cuerpo de la comprobación incluye solo identificadores de productos y variantes, cantidades, firma de precios, fecha, horario y agencia. El servidor descarta propiedades adicionales. La API no escribe en Supabase.

```bash
pnpm -C apps/web format:check
pnpm -C apps/web lint
pnpm -C apps/web check
pnpm -C apps/web test:unit
pnpm -C apps/web build
pnpm -C apps/web verify:bundle
node --test apps/web/tests/integration/catalog-runtime.test.mjs
pnpm -C apps/web test:e2e
pnpm -C apps/web test:visual
pnpm -C apps/web test:a11y
pnpm -C apps/web test:lighthouse
```

El despliegue de staging comprueba las dos entregas, la respuesta a una agencia inválida y la política de permisos. La prueba de rollback restaura un despliegue con la misma base de datos sintética. Esta fase usa el contrato y las migraciones SQL existentes.

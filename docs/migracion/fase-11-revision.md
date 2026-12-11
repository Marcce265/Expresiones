# Fase 11. Revisión, WhatsApp y archivos

La conciliación con `main` (`afdd5b4`) en Fase 19 sustituye las acciones públicas de exportación y Web Share por el envío del mensaje completo a WhatsApp. El resumen sigue visible y seleccionable. Las bibliotecas y fixtures históricos de PDF/XLSX se conservan para comprobar la paridad del dominio; sus botones no forman parte de la tienda actual.

La revisión presenta los materiales, los precios y la entrega. El motor de cotización calcula el importe en céntimos. El monto de embalaje aparece una vez. Para guardar la cotización, la persona acepta los términos y la política de privacidad. La función valida la respuesta de Turnstile y envía a Supabase un identificador de solicitud, el contexto y un HMAC diario. El registro permite reintentar el mismo identificador y aplica límites transaccionales según el contrato de la Fase 3.

La página conserva en el navegador el último número de cotización, método, fecha y total. El detalle se conserva en la sesión de la pestaña. La confirmación comercial se coordina por WhatsApp. El enlace usa el mensaje completo. Para mensajes largos muestra cómo copiarlo y abre WhatsApp con una introducción breve. «Compartir mensaje» usa Web Share y ofrece copiar si el navegador requiere otra salida.

PDF y Excel se generan al pulsar su botón. Pages comprueba de nuevo los precios y la entrega y devuelve el archivo con caché desactivada. Solo esta solicitud recibe los datos necesarios para el documento. Las celdas de texto están tipadas como texto y las entradas con prefijos de fórmula conservan un apóstrofo protector. El PDF usa una fuente estándar para español y conserva el texto original de los caracteres fuera de esa fuente en la capa de extracción.

## Staging

El widget administrado usa el dominio canónico de staging. El despliegue reutiliza la configuración del proyecto o crea el widget con la credencial autorizada para Turnstile. La acción `consent` y el hostname se verifican en Siteverify. Los previews rechazan la escritura por su hostname. La configuración se mantiene en los bindings del proyecto de pruebas. GitHub entrega la clave del proyecto Supabase de staging y la clave HMAC desde sus secretos.

## Gate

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

# Fase 15. Contenido, calendario y auditoría

En el panel administrativo, abre **Ver catálogo** y luego **Configuración y auditoría**.

- **Portada y contacto** permite cambiar la imagen, el WhatsApp internacional, la dirección, las coordenadas y los textos públicos. La portada puede reutilizar una imagen vigente del catálogo. Deja la ruta vacía para recuperar la portada original.
- **Formulario de cotización** crea, ordena, habilita y configura campos adicionales para recojo y Shalom. Los campos de contacto básicos se conservan.
- **Calendario y capacidad** controla los días habilitados, los tramos de recojo generales y por día, la capacidad semanal, los cierres y las excepciones. La anticipación mínima global se combina con la del producto tomando la mayor de las dos. Las fechas se calculan en la zona `America/Lima`.
- **Auditoría** muestra las últimas 25 entradas por página. Los registros del panel son de solo lectura.

El panel usa Cloudflare Access y AAL2. El formulario y la RPC directa pasan por el mismo validador SQL. Los errores preservan el borrador. La publicación comprueba la revisión del escaparate y, si el documento cambia, guarda los datos, su nueva revisión y la auditoría en la misma transacción. La proyección pública excluye reservas, motivos de cierre y campos deshabilitados.

Pages aplica los textos al HTML estático usando el mismo snapshot en caché que el catálogo. Si falla el origen, conserva el HTML incorporado o la última copia válida. La cotización continúa operando para visitantes libres por WhatsApp.

```sh
pnpm -C apps/web verify
node --test apps/web/tests/integration/catalog-runtime.test.mjs
(cd apps/web && ADMIN_SMOKE_SETTINGS=1 ADMIN_SMOKE_LOCAL_FUNCTION=1 node --test tests/staging/admin.mjs)
(cd apps/web && ADMIN_SMOKE_SETTINGS=1 node --test tests/staging/admin.mjs)
```

El último comando usa un token temporal de Access en staging y restaura el contenido de la prueba. El corte de producción requiere una aprobación separada. Para revertir en staging, restaura Pages y ejecuta `scripts/supabase/fase15-rollback-ajustes-admin.sql`. El rollback SQL conserva los documentos y la auditoría.

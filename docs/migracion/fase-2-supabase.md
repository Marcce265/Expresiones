# Fase 2 · Respaldo y restauración de Supabase

El ensayo usa exclusivamente el stack local de Supabase. PostgreSQL contiene el catálogo, las políticas y los metadatos de Storage. Los archivos de Storage tienen su propia copia y manifiesto de verificación. La información de acceso, los respaldos y la evidencia sin anonimizar se conservan fuera de Git.

## Reproducir las pruebas

Con el stack local levantado en `127.0.0.1:54321` y `127.0.0.1:54322`, ejecuta desde la raíz del repositorio:

```sh
npx --offline supabase db reset --local
npx --offline supabase test db supabase/tests
bash scripts/supabase/fase2-backup.sh
bash scripts/supabase/fase2-replay.sh
node --test scripts/tests/catalog_seed_publico.test.mjs scripts/supabase/fase2-storage-manifest.test.mjs
PGPASSWORD=postgres node scripts/supabase/fase2-storage-manifest.mjs --allow-missing
```

`fase2-backup.sh` crea dos bases desechables con identificadores verificados. Toma el esquema local, carga un conjunto de prueba, cifra un dump lógico en formato custom y lo restaura en la segunda base. Compara tablas, columnas, restricciones, índices, triggers, funciones y propietarios, permisos, RLS, Realtime, filas y secuencias. Registra duración y SHA-256 en `supabase/.temp/fase2/`. El secreto efímero del ensayo se elimina al salir. Para conservar un respaldo recuperable, entrega una frase de al menos 32 caracteres por un descriptor privado identificado mediante `FASE2_BACKUP_PASSPHRASE_FD` y retén esa frase en el gestor de credenciales. El runner reutiliza los clientes PostgreSQL 17 del contenedor con `FASE2_BACKUP_PG_CONTAINER=1`.

`fase2-replay.sh` reproduce un checkpoint sintético desde 16 migraciones Git, con una familia y un tramo de precio. Restaura una copia, aplica las dos migraciones Git posteriores y exige igualdad de todos los datos públicos preexistentes. El contrato detecta que se añadió la tabla de consentimientos y que el rol `authenticated` perdió el permiso `DELETE` de `availability`. Las dos bases del ensayo se eliminan al terminar.

El manifiesto comprueba la semilla pública versionada, las rutas del bucket `catalog` y los WebP del repositorio. Un censo estricto exige que existan todas las rutas de la semilla. La opción `--allow-missing` se reserva para la base local recién migrada, cuyo bucket está vacío. Para cotejar un origen público existente, `--public-origin` ejecuta solo `HEAD`, sin credenciales ni carga de bytes. Para verificar un export de binarios usa `--object-files` sobre el árbol `bucket/ruta` y conserva su SHA-256 junto al manifiesto. Dos exportaciones completas deben conservar ese hash.

## Recuperación de una copia privada

1. Confirma el proyecto de origen y registra versión de PostgreSQL, extensiones y fecha UTC. Usa una conexión verificada por TLS, en modo de solo lectura. Si usas el pooler de Supabase, selecciona el modo sesión. Conserva el secreto en un gestor de credenciales. [Conexiones de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. Genera el dump lógico en formato custom y canalízalo directamente al cifrado. Restringe el directorio de evidencia a `0700`. Junto al archivo registra su SHA-256, tamaño y el destinatario GPG o referencia de la frase protegida. Conserva los roles sin sus contraseñas. [Restauración desde un respaldo de Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
3. En una instancia desechable compatible, comprueba la identidad del destino. Instala las mismas extensiones y prepara los roles del servicio antes de restaurar. Verifica la integridad del archivo cifrado y restaura con `pg_restore --single-transaction`. Compara inventarios, conteos y checksums, y registra la duración de la restauración. Ejecuta los contratos SQL que correspondan a la versión restaurada.
4. Conserva bajo cifrado el manifiesto de Storage y los binarios que se necesiten para reponer cada bucket. En un entorno de prueba, restaura los archivos mediante la API de Storage con los mismos paths, MIME y atributos de caché. Verifica la relación catálogo → objeto, la lectura pública y los hashes SHA-256 de los binarios. [Copiar objetos entre proyectos Supabase](https://supabase.com/docs/guides/storage/management/migrating)
5. Documenta la prueba y elimina la instancia desechable al cerrar el ensayo. La autorización de corte de la Fase 20 gobierna cualquier restauración o cambio en producción.

## Inventario de retiro para la Fase 3

| Objeto | Evidencia en el esquema local |
| --- | --- |
| `public.customer_profiles` | FK `user_id` a `auth.users` con cascada, RLS activa, políticas `customer_profiles_read_own` y `customer_profiles_update_own`. `authenticated` tiene `SELECT` y `UPDATE` |
| `public.customer_orders` | FK `user_id` a `auth.users` con cascada, RLS activa, políticas `customer_orders_read_own_or_admin` y `customer_orders_insert_own`. `authenticated` tiene `SELECT` e `INSERT` |
| Triggers de cliente | `auth.users/create_customer_profile_after_signup`, `customer_profiles/trg_enforce_customer_profile_security`, `customer_orders/trg_enforce_customer_order_security` |
| Funciones de los triggers | `public.create_customer_profile()`, `public.enforce_customer_profile_security()`, `public.enforce_customer_order_security()`. Entre los roles de API, `EXECUTE` está reservado a `service_role` |
| Índices | `customer_profiles_pkey`, `customer_profiles_phone_key`, `customer_orders_pkey`, `customer_orders_payment_reference_key`, `customer_orders_created_idx`, `customer_orders_status_idx`, `customer_orders_user_created_idx` |
| Dependencias | Sin vistas, FKs entrantes ni publicaciones Realtime hacia esas tablas. Conservar `auth.users`, `public.admins`, `public.legal_consents`, `can_admin_write`, la coordinación de recojo y el QR de TOTP |
| QR y avatar legados | El verificador de QR de recojo y `pickup_qr_lookup` aparecen en la rama Flutter histórica. Revisar también el bucket privado histórico `customer-avatars`, sus tres políticas y `packing_fee` al cotejar el remoto. El esquema local carece de ese bucket |
| Contratos | `supabase/tests/rls_and_permissions_contract.sql` exige actualmente los objetos de compatibilidad. La limpieza cambia el contrato para comprobar su ausencia después del respaldo y el ensayo |

Flutter Web conserva la lógica histórica con los flags de cuentas y pago desactivados. Los tipos de `supabase/types/database.generated.ts` documentan el esquema de la BD durante la transición. El frontend Astro no importa estos tipos de auditoría. Regenera el archivo con:

```sh
npx --offline supabase gen types --local --lang typescript --schema public \
  | pnpm -C apps/web exec prettier --stdin-filepath database.generated.ts \
  > supabase/types/database.generated.ts
```

La línea base de repositorio y el historial remoto se contrastan por huellas y por comportamiento de cada objeto, porque sus identificadores de migración difieren. La auditoría de Fase 0 identificó una revisión remota de la validación del pedido legado y dos correcciones Git pendientes de corte. El censo autenticado confirmó estas diferencias en el esquema de aplicación:

- `202611190001_legal_consents_and_compliance.sql`, `202612010001_revoke_authenticated_availability_delete.sql` y los cuatro índices de `202611090001_performance_indexes.sql` explican los objetos que ya aparecen en Git y todavía faltan en producción. En particular, `authenticated` aún tiene el `DELETE` de `availability` en el esquema remoto.
- El remoto ejecuta una revisión posterior de `enforce_customer_order_security()` registrada como `202611240001_customer_order_packing_fee`. Conserva el bucket privado `customer-avatars`, dos objetos y sus tres políticas. Sus antecedentes son las dos migraciones de avatares de la rama histórica de Flutter. El cuerpo exacto del validador remoto quedó dentro del respaldo.
- El inventario conserva `ensure_rls`, `rls_auto_enable()` y la publicación gestionada de mensajes de Realtime. La imagen local de Supabase de otra versión menor contiene las tablas gestionadas `storage.iceberg_namespaces` y `storage.iceberg_tables`. El ensayo restauró la versión y el propietario precisos de todas las extensiones del origen.
- Coinciden 13 de 16 cuerpos de migración por longitud y huella en el historial remoto archivado. Los otros tres quedan identificados individualmente. La migración de seguridad carece de huella del cuerpo remoto, la primera migración de avatares tiene una versión histórica candidata con una huella distinta y `packing_fee` solo consta en el historial y la función del respaldo autenticado.

## Ensayo del respaldo real

El dump lógico se tomó sobre una conexión PostgreSQL directa TLS con `verify-full`. Se comprobó `transaction_read_only=on` y se usó un solo snapshot para el dump y las dos huellas. Los secretos de cifrado se guardan en el almacén local de credenciales. El respaldo incluye el esquema y datos de la base, los roles sin contraseñas, la huella de esquema y la huella de filas y secuencias.

La restauración recuperó 61 tablas, 1.958 filas y 3 secuencias en una instancia desechable con `--network none` y `PGDATA` en `tmpfs`. La huella de esquema y la de datos coincidieron byte a byte. Para preservar `ensure_rls`, el ensayo eleva el propietario de su función solo en el destino desechable y restaura su atributo original al terminar. Su sesión de restore desactiva el hook de plataforma que reasigna propietarios de extensiones. Carga la versión y el propietario registrados para cada extensión.

```sh
FASE2_BACKUP_PASSPHRASE_FD=3 bash scripts/supabase/fase2-restore-hosted.sh "$respaldo" \
  3< <(secret-tool lookup application expresiones-backup snapshot "${respaldo##*/}")
```

La copia restaurada coincidió con las 390 rutas únicas del catálogo activo. Se verificaron 364 respuestas HEAD de Storage y 26 WebP del repositorio. Las rutas `.jpg` de portadas que conserva PostgreSQL se resuelven a WebP en Flutter y en la semilla validada. El respaldo conserva los metadatos y rutas de Storage. La comprobación en esta fase acredita referencias y disponibilidad de los binarios públicos mediante HEAD.

# Fase 13. Catálogo administrativo

El enlace **Ver catálogo** se monta al confirmar AAL2. El catálogo se renderiza desde Pages Functions en `/api/admin/catalog`. Cloudflare Access protege esa ruta en staging y Supabase vuelve a verificar AAL2 antes de cada lectura o escritura. La navegación del catálogo y el formulario funcionan mediante HTML. El aviso al salir con cambios pendientes utiliza un script del editor.

El listado ofrece Materiales, Papel Coreano y Coronas, con filtros para productos activos u ocultos. La búsqueda utiliza el nombre, la descripción, el SKU de familia y los nombres y SKU de variantes. Los controles Inicio, Subir, Bajar y Final reordenan con teclado. Cada movimiento se guarda en una sola transacción, con la revisión que vio el operador.

La edición conserva los UUID al cambiar un slug. El borrador no se aplica a la base hasta **Guardar producto**. Ante un conflicto se conserva el formulario y se solicita abrir la versión actual en otra pestaña para comparar. Los productos se ocultan y restauran. La eliminación permanente requiere que el producto esté oculto y que se escriba su slug. Las rutas de imágenes existentes se conservan al editar el catálogo. La carga y el procesamiento de imágenes pertenecen a la Fase 14.

La migración `202612050002_admin_catalog_editor.sql` añade tres RPC. La reversión se encuentra en `scripts/supabase/fase13-rollback-catalogo-admin.sql`. Para revertir el despliegue, restaura primero una versión de Pages que no use las nuevas RPC y luego retíralas en el entorno correspondiente. El rollback de las RPC deja la base con los datos ya guardados.

```sh
pnpm -C apps/web verify
npx --offline supabase db push --remote=clvxfpvkufuixfraqwil --dry-run --skip-vault
```

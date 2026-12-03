# Fase 4. Dominio TypeScript

El catálogo usa los slugs históricos de familia y variante como IDs del carrito. El adaptador valida la respuesta de Supabase antes de entregarla a búsqueda y precios. Los importes se calculan en céntimos. El calendario interpreta fechas civiles y horarios en `America/Lima`.

El carrito lee la clave `flutter.expresiones.quote.v1`, conserva las conversiones de IDs de Flutter y guarda su propia versión del documento. Las cotizaciones se prueban contra el texto de WhatsApp, las celdas de Excel y el texto extraído del PDF que genera Flutter. Los generadores usan datos sintéticos y un reloj fijo. En TypeScript se eliminan prefijos de fórmulas encadenados, se evita truncar un carácter Unicode y las celdas de texto con prefijos interpretables por Excel van protegidas con apóstrofo.

El adaptador de imágenes acepta rutas de catálogo, rutas públicas del origen configurado y recursos de la aplicación. Las rutas de Storage se entregan bajo el dominio CDN configurado. Si una foto nueva conserva derivados obsoletos, se usa la foto vigente para ambas vistas.

## Contrato público

- `202612010007` añade `closedDates` para distinguir un día cerrado de uno que agotó sus puntos de producción. Se siguen exponiendo únicamente los cupos netos.
- `202612010008` añade los atributos públicos explícitos de familia y variante que usa Flutter para clasificar productos, buscar y presentar fotos. Conserva el RPC y su versión y deja los campos arbitrarios en las tablas privadas.
- Los dos scripts de reversión restauran las proyecciones previas. El ensayo de CI los ejecuta en una transacción, verifica el contrato anterior con el rol anónimo y revierte la transacción.

## Reproducir el gate

```bash
bash docs/migracion/fixtures/fase-4/verify.sh
pnpm -C apps/web test:unit
pnpm -C apps/web verify
```

El cotejo de los fixtures requiere Flutter, Dart y `pdftotext`. La suite completa usa Supabase local y Chromium. CI comprueba también las proyecciones SQL, la reversión, el build y el despliegue aislado de Cloudflare.

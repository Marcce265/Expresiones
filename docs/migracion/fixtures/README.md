# Fixtures reproducibles de la migración

Este directorio contiene datos deterministas y sin credenciales para las pruebas visuales, de componentes y de integración de la migración web. No escribe en Supabase, Cloudflare ni producción.

El reloj queda congelado en 2026-12-01 10:00:00, zona America/Lima. Los nombres y teléfonos de cliente son sintéticos. Las agencias provienen del directorio empresarial público ya versionado en el repositorio.

## Contenido

| Archivo | Uso |
| --- | --- |
| clock.json | Reloj, zona y locale compartidos por todas las capturas. |
| catalog.json | Subconjunto representativo: 6 familias, 23 variantes, tramos, agotado e inactivo. |
| storefront-settings.json | Textos públicos actuales, ubicación de recojo y campos configurables de prueba. |
| production-capacity.json | Semana normal, día lleno, capacidad reducida, cierre y horarios del sábado. |
| shalom-agencies.json | Siete agencias representativas, incluida una no pública para probar filtrado. |
| cart.json | Cuatro líneas válidas, tramo compartido y coordinaciones sintéticas para recojo y Shalom. |
| capture-scenarios.json | Rutas, perfiles de almacenamiento y objetivo de cada captura. |
| source-inventory.json | Conteos, referencias cruzadas y diagnóstico de imágenes del seed canónico. |
| manifest.json | SHA-256 y tamaño de cada fuente y archivo generado. |
| generate.mjs | Generador y verificador sin dependencias npm. |
| dump_default_settings.dart | Exporta los textos por defecto desde el modelo Dart actual. |
| verify_models.dart | Prueba que los JSON todavía los interpretan los modelos actuales. |

No se copian imágenes. catalog.json conserva rutas hacia los assets ya versionados en el repositorio. Las 22 imágenes únicas elegidas existen.

## Comandos

Comprobar que todos los archivos siguen siendo exactamente reproducibles:

~~~bash
node docs/migracion/fixtures/generate.mjs --check
dart docs/migracion/fixtures/verify_models.dart
~~~

Regenerarlos intencionalmente después de cambiar una fuente:

~~~bash
node docs/migracion/fixtures/generate.mjs --write
git diff -- docs/migracion/fixtures
~~~

Ejecutar el gate estricto de la fuente canónica:

~~~bash
node docs/migracion/fixtures/generate.mjs --check --strict-source
~~~

El comando valida los fixtures y la semilla pública vigente (`scripts/catalog_seed_publico.json`). Las 80 imágenes satinadas retiradas aparecen solo en el inventario histórico, que sigue disponible mediante `--check --strict-legacy-source` y `source-inventory.json`.

El validador del catálogo público también puede ejecutarse por separado:

~~~bash
node scripts/seed_supabase.mjs
~~~

## Uso recomendado en capturas Playwright

La nueva web deberá ofrecer un adaptador de datos exclusivo de pruebas que lea estos archivos. No debe activarse por una variable pública en producción. Un flujo esperado para la futura suite es:

1. Arrancar el sitio local o el preview con modo de datos fixture.
2. Bloquear toda salida de red salvo localhost y los assets locales.
3. Cargar clock.json y congelar el reloj antes de navegar.
4. Elegir un escenario de capture-scenarios.json.
5. Insertar su storageProfile antes de la primera carga.
6. Esperar document.fonts.ready, imágenes visibles y estado estable.
7. Desactivar animaciones y tomar la captura.

Ejemplo de precarga del estado, adaptable a la futura configuración Playwright:

~~~js
import fs from 'node:fs/promises';

const scenarios = JSON.parse(
  await fs.readFile('docs/migracion/fixtures/capture-scenarios.json', 'utf8'),
);
const entries = Object.entries(scenarios.storageProfiles.cartPickup);

await page.addInitScript((storageEntries) => {
  for (const [key, value] of storageEntries) {
    localStorage.setItem(key, value);
  }
}, entries);
~~~

Para la web Flutter de referencia existen los perfiles legacyFlutterCartPickup y legacyFlutterCartShalom, que usan el prefijo de SharedPreferences Web. Estos perfiles solo precargan carrito y coordinación; el Flutter actual seguirá leyendo su catálogo normal porque todavía no posee un adaptador de fixtures.

Las rutas de imagen son relativas a la raíz del repositorio. El servidor de capturas debe servir o mapear assets/ sin duplicar esos archivos.

## Reglas de seguridad

- Nunca enviar el WhatsApp, formulario o cotización de estos datos.
- Bloquear acciones externas y red no local en el entorno de captura.
- No añadir usuarios, sesiones, correos, contraseñas, tokens ni claves a estos JSON.
- El admin debe autenticarse únicamente contra Supabase local con una identidad QA creada fuera de estos fixtures.
- No reutilizar estos archivos como seed de producción.
- Todo cambio requiere ejecutar --check, revisar el diff y comprobar los SHA-256 del manifest.

## Cobertura intencional

- Catálogo activo e inactivo.
- Producto con variantes, colores, disponibilidad y tramo por cantidad.
- Dos variantes de una misma familia que juntas alcanzan 12 unidades.
- Producto agotado.
- Configuración editable de textos y campos del checkout.
- Recojo y envío Shalom.
- Agencia visible/elegible, Punto PRO y agencia no pública.
- Capacidad disponible, casi llena, llena, reducida y cerrada.
- Reloj Lima estable para que calendario, precios y capturas no cambien por fecha.

No contiene autenticación admin, Storage subido ni respuestas reales de Supabase; esas piezas pertenecen a fixtures del ambiente local de integración, nunca a archivos con secretos.

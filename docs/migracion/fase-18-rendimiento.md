# Fase 18. Rendimiento y cuotas

## Mediciones de navegación

La decisión de producto de Fase 19 prioriza la paridad y calidad originales sin umbrales de velocidad o peso. Se conservan todas las mediciones de Lighthouse y las cinco visitas móviles por ruta. Los límites de esta tabla que correspondían a rendimiento pasan a ser informativos. Se mantienen los controles funcionales, de seguridad, caché del backend y cuotas del servicio.

| Medición | Aprobación |
|---|---:|
| LCP móvil p75, INP p75 y CLS | Medición informativa por ruta |
| TTFB p95 de una página estática, ejecutado desde Perú | Medición informativa |
| Lighthouse móvil en las seis rutas | Tres mediciones por ruta, sin puntuación mínima de rendimiento |
| JavaScript comprimido por ruta y del build | Medición informativa |
| Transferencia inicial y peso de fotografías | Se registran sin límite de bytes; calidad original prioritaria por decisión de Fase 19 |
| Fuentes WOFF2 iniciales y snapshot comprimido con Brotli | Medición informativa |
| Catálogo desde caché p95 y tasa de aciertos | <300 ms y >95 % |
| WebSockets públicos y peticiones prematuras de mapa, exportación o admin | 0 |

Playwright ejecuta cinco visitas nuevas por ruta a 390×844, con Chromium, CPU ralentizada 4×, latencia de 80 ms y descarga limitada a 400 KB/s. El reporte registra la ventana inicial de transferencia y las interacciones ensayadas de búsqueda, variante y coordinación. Los percentiles proceden de estas visitas de laboratorio en staging. Se obtienen percentiles de campo cuando haya muestras suficientes de visitantes reales.

## Carga e integridad

El escenario k6 ejecuta 50 usuarios durante cinco minutos y un pico de 100 durante 30 segundos. Cada usuario consulta el catálogo cada diez segundos, con arranques escalonados. La ruta legal comprueba el TTFB de los archivos estáticos. El ensayo realiza solo lecturas en el dominio canónico de staging. La etiqueta `hit` cuenta exclusivamente respuestas calientes. Las regeneraciones de la caché durante la corrida también entran en el denominador.

Vitest comprueba la caché fría, los errores 429 y 500, el origen lento y su límite de 2,5 s. Con 50 solicitudes concurrentes y el caché vencido se sirve la última copia y se agrupa una sola llamada al origen por instancia. El catálogo usa una única RPC por renovación. Los contratos SQL y de integración verifican el acceso público y los permisos de administración.

La prueba administrativa de staging usa dos cuentas temporales con TOTP AAL2, diez actualizaciones de un borrador y un conflicto concurrente que devuelve HTTP 409. Verifica la revisión, la auditoría de cada guardado y la ausencia del borrador en el catálogo público. La limpieza elimina el borrador y sus entradas de auditoría, y coteja el snapshot con el anterior a la prueba. Al finalizar se retiran las cuentas temporales y la credencial temporal de Cloudflare Access.

## Uso del plan gratuito

La proyección versionada usa 10.000 visitas al mes y un pico de 2.000 en un día. Supone hasta 24 llamadas a Pages Functions por visita y que el 20 % de las vistas de imagen llegan al origen. Presupuesta 500 MB iniciales en Storage, 50 reemplazos mensuales con 600 KB por pareja, y 125 MB de base de datos. Cada tipo de egreso de Supabase se contrasta con su propia cuota. Las cuotas de las cuentas de proveedor incluyen el consumo de sus demás recursos. [Supabase Free](https://supabase.com/pricing) · [Egreso en Supabase](https://supabase.com/docs/guides/platform/manage-your-usage/egress) · [Cuota de Pages Functions](https://developers.cloudflare.com/pages/functions/pricing/)

| Indicador | Uso proyectado |
|---|---:|
| Supabase DB | 25 % |
| Supabase Storage | 53 % |
| Egreso sin caché de Supabase | 65,25 % |
| Egreso con caché de Supabase | 50 % |
| Pages Functions en el día pico | 48 % |
| Auth de Supabase | 2 de 50.000 usuarios activos al mes |
| Realtime de Supabase | 0 conexiones y 0 mensajes |

Revisar el uso en **Usage** de la organización Supabase y en las métricas de **Workers & Pages** de Cloudflare. Conservar un perfil de proyección actualizado y ejecutar el verificador tras cambios de tráfico y catálogo. Al 60 % se registra el aviso y se revisa la tendencia. Al 70 % se corrige el origen del consumo y el verificador falla. Al 85 % activar `CATALOG_PAUSE_UPLOADS=1` en las variables del despliegue autorizado. La API protege las subidas nuevas con HTTP 503 y las tareas administrativas de limpieza siguen disponibles. Para reabrir las subidas, retirar la variable y verificar un nuevo despliegue. La variable de Actions aplica al proyecto aislado de staging.

```sh
pnpm -C apps/web verify
node apps/web/tests/performance/quotas.mjs
node apps/web/tests/performance/mobile.mjs
k6 run --summary-export /tmp/expresiones-k6.json apps/web/tests/performance/staging.k6.js
ADMIN_SMOKE_PERFORMANCE=1 node --test apps/web/tests/staging/admin.mjs
```

La última prueba requiere una credencial de servicio temporal autorizada por Access para staging, suministrada al proceso como `CF_ACCESS_CLIENT_ID` y `CF_ACCESS_CLIENT_SECRET`. El acceso a Auth y PostgreSQL se obtiene de la sesión del CLI vinculada al proyecto sintético.

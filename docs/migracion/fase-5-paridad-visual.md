# Fase 5. Paridad visual

La referencia es Flutter Web de la Fase 0. Se conservaron las tres navegaciones. El encabezado móvil ocupa 60 px desde 320 hasta 767 px. De 768 a 1023 px se muestra la barra inferior. A partir de 1024 px se usa el lateral de 248 px. El escaparate mantiene un ancho máximo de 1180 px con márgenes de 20 px.

La portada usa el mismo titular, la fotografía de estantes, las tarjetas de servicio, la selección visual de productos y la guía de Jashy. Las fotografías provienen de los recursos de Expresiones y el WebP de cinta blanca se tomó del objeto público ya indicado en el inventario. Los datos de la selección y los estados de prueba están fijados para reproducir el aspecto. La conexión al catálogo vivo y el acceso administrativo pertenecen a sus fases del plan.

Los tokens CSS provienen de `AppTheme` de Flutter. Los cuatro WOFF2 se reproducen desde los TTF del repositorio ejecutando `python3 apps/web/scripts/convert-storefront-fonts.py` con `fonttools[woff]`. Se conservaron los perfiles de Lora y Montserrat para las letras y signos más usados en español. Los nombres internos identifican las versiones reducidas. Los avisos OFL se incluyen en el artefacto.

## Comprobación

- Las referencias de Flutter de la Fase 0 viven en `output/playwright/fase-0`. Las pruebas Playwright contrastan dimensiones del encabezado, contenedores, márgenes y posición de la fotografía principal, además de visibilidad y orden de la navegación. Se cotejan las capturas de Flutter por estructura, recorte y textos.
- Las capturas Astro se versionan en `apps/web/tests/browser/visual.spec.ts-snapshots`. El límite es 0,2 % en componentes y 0,5 % en páginas con fotografías. Las pruebas usan 320×568, 390×844, 768×1024 y 1440×900.
- Se cotejaron las 24 imágenes de Fedora 44 y Ubuntu 24.04. Tienen las mismas dimensiones. Cada entorno usa sus propios PNG para conservar el umbral estricto pese a las diferencias de rasterización de textos y bordes.
- Las fotos tienen un marco reservado. Se verifica el marco con una respuesta de imagen detenida y después de un error. Desde la Fase 19, el hero, los logos, Jashy y los recursos de las tarjetas conservan los archivos originales sin recodificar. Su manifiesto SHA-256 se valida contra el build. Las tarjetas inician la descarga cuando entran en pantalla.
- Las pruebas incluyen reflujo y texto al 200 %, teclado, foco al abrir y cerrar diálogos, resumen de errores, axe y Lighthouse sin cambiar los umbrales de la fase anterior.

```sh
pnpm -C apps/web build
pnpm -C apps/web verify:bundle
pnpm -C apps/web test:e2e
pnpm -C apps/web test:visual
pnpm -C apps/web test:a11y
pnpm -C apps/web test:lighthouse
```

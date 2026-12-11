# Fase 19. Compatibilidad, accesibilidad y aceptación

## Verificación automatizada

CI conserva Chromium 1440×900 y 390×844 en cada PR. La matriz de release añade Chrome actual, Edge, Firefox, WebKit escritorio, iPhone 390×844, Android 360×800 y 412×915, y tablet 768×1024. Los tamaños de escritorio cubren 1366×768, 1440×900 y 1920×1080. WebKit y los perfiles móviles del runner permiten comparar motores y tamaños. Las pruebas en Safari, Chrome móvil y lectores de pantalla en dispositivos reales se documentan en la aceptación humana. [Navegadores de Playwright](https://playwright.dev/docs/browsers)

La matriz ejecuta la tienda y el panel con datos sintéticos, fecha controlada, `es-PE` y `America/Lima`. Las capturas de regresión conservan sus baselines y tolerancias en los cuatro proyectos Chromium. Se revisa en los demás motores el flujo funcional, el desborde, el estado de carga y error, el foco y las auditorías de accesibilidad.

Se conserva la resolución y calidad original de las fotografías y marcas de Flutter. Por indicación expresa de producto, el rendimiento, los tiempos y el peso se miden y se publican sin umbrales de aprobación. Lighthouse conserva las 18 mediciones y el gate de accesibilidad. Seguridad, integridad, funcionamiento, regresiones visuales y cuotas del servicio siguen siendo obligatorios.

Los 18 recursos estáticos de portada, tarjetas de respaldo, logos, pagos y Jashy se copian sin recodificar desde sus originales. `apps/web/scripts/storefront-assets.json` registra su procedencia y SHA-256; `pnpm -C apps/web verify:bundle` exige que el build publique exactamente esos bytes. La portada usa la foto de 1600×1200 publicada por el administrador y observada en producción, en los cuatro tamaños, sin la versión móvil reducida de 440 px. La variante Verde Militar también usa su foto publicada, en lugar de la semilla antigua. La medición local del commit `f6dad969` registró 76/100 de rendimiento y una mediana de LCP de 8.182,624 ms en la portada con la simulación móvil de Lighthouse. Esta cifra documenta el coste de los originales; no se presenta como una mejora de velocidad frente a Flutter.

La referencia de Flutter se actualizó a `main` en `afdd5b4`. La tienda envía la cotización solo por WhatsApp, sin controles de PDF, Excel, copiar o Web Share. Shalom se selecciona manualmente sin solicitar geolocalización. Las subidas administrativas conservan los parámetros de Flutter: WebP de 1200 px a 0,88 para detalle y 480 px a 0,82 para miniatura, con reducción progresiva y suavizado de alta calidad. Los archivos existentes del catálogo no se recodifican durante la migración.

La regla de Lighthouse Accessibility exige al menos 98/100. Axe comprueba las superficies públicas y administrativas, incluido el tamaño de objetivos en la ficha. Las verificaciones automáticas comprueban el foco con las barras fijas, los errores enfocados, el retorno de foco del diálogo, el anuncio de estados y el reflujo a 320 px. Los 320 px equivalen al ancho CSS de una ventana de 1280 px al 400 %. El recorrido humano incluye zoom del navegador, contraste elevado, movimiento reducido y lectura en voz alta. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

La matriz de trazabilidad registra los 171 títulos reales de Flutter en 51 suites y sus comprobaciones web o SQL. Las equivalencias web comprueban el recorrido o resultado vigente. Los retiros comprueban la ausencia de las cuentas de cliente, el pago simulado y las escrituras de analítica. Los cambios de presentación o interacción se cotejan durante la revisión visual. La línea base Flutter se ejecuta sin cambiar sus fuentes.

```sh
flutter test --no-pub --machine > /tmp/expresiones-flutter-fase19.jsonl
node scripts/tests/fase19-trazabilidad.mjs /tmp/expresiones-flutter-fase19.jsonl
pnpm -C apps/web test:release:browser
pnpm -C apps/web verify:release
```

El comando de release requiere dependencias de Playwright, Supabase local, Gitleaks y k6. Ensaya el respaldo cifrado y la restauración en la instancia local. Ejecuta las verificaciones públicas de CSP, ZAP pasivo, navegación móvil y carga en el staging canónico, junto con el control del bundle y la proyección de cuotas. Se verifica que el staging canónico tenga la revisión candidata antes de usar esos resultados como evidencia del corte.

## Aceptación humana

Registrar el commit y el enlace del candidato, fecha, navegador, sistema, tamaño de pantalla, pasos, resultado y evidencia. Identificar a las personas mediante códigos internos. Usar compras, mensajes y archivos sintéticos. En los recorridos de WhatsApp validar el enlace y el texto en la vista previa.

| Participante | Recorrido que valida |
|---|---|
| 5 a 10 visitantes representativos | Buscar por nombre, color o SKU. Abrir ficha, elegir variante, usar precio por volumen y editar un carrito que sobrevive a una recarga. Probar recojo y selección manual de Shalom. Revisar fecha, precio y mensaje completo de WhatsApp, incluso con notas largas. Comprobar la ausencia de acciones de PDF, Excel, copiar y Web Share. Usar ayuda, legales y Jashy. |
| Administrador A | Acceder con credencial temporal y TOTP, crear un producto de prueba, agregar variante y tramo, cambiar imagen, reordenar y comprobar la tienda. |
| Administrador B | Acceder con credencial temporal y TOTP, revisar auditoría y ajustar capacidad. Comprobar guardado válido y conflicto de revisión con A. Retirar los fixtures al cerrar. |
| Revisión accesible | En Windows, NVDA con Chrome y teclado. En iPhone o macOS, VoiceOver con Safari. Verificar nombres y orden, diálogos, retorno de foco, errores, anuncios, zoom 200 %, reflujo 400 %, contraste elevado y movimiento reducido. |
| Revisión visual lado a lado | Comparar Flutter y Astro en 320×568, 390×844, 768×1024 y 1440×900. Anotar diferencias de contenido, orden, recortes, fotos, cifras, mensajes y exportaciones. Registrar la decisión de cada diferencia. |

El preview del PR permite recorrer el catálogo, carrito y coordinación hasta la pantalla de revisión. El guardado del consentimiento con Turnstile y el envío por WhatsApp se ensayan en el [staging canónico](https://expresiones-astro-staging.pages.dev/). Para operar el panel con el código candidato antes de fusionar el PR, usar una copia del commit en Pages local y Supabase local aislado, con dos credenciales de ensayo y permisos administrativos. Para ensayar la operación bajo Cloudflare Access y TOTP, usar el panel del staging canónico. Registrar el origen y la revisión probada en cada evidencia. Una prueba sobre el staging de la fase anterior se registra con esa revisión.

### Registro de aprobación

| Control | Estado inicial | Evidencia |
|---|---|---|
| Recorridos de 5 a 10 visitantes | Pendiente de participantes | |
| Administrador A y Administrador B | Pendiente de participantes | |
| NVDA, VoiceOver y dispositivos reales | Pendiente de revisión | |
| Diferencias visuales revisadas | Pendiente de revisión | |
| Aprobación formal de tienda | Pendiente de aprobación | |
| Aprobación formal de administración | Pendiente de aprobación | |

La Fase 19 se cierra al aprobar la matriz, registrar las revisiones humanas y resolver los defectos dentro del alcance. La Fase 20 requiere autorización explícita para el corte de producción.

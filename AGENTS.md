# AGENTS.md · Expresiones 2.0 (migración web)

Memoria compartida: la bóveda de Obsidian en `D:\ExpresionesBo`. **Léela antes de cambiar nada**, empezando por `00 Inicio.md`, luego `21 Pendientes y errores.md`, `22 Historial de cambios.md` y `02 Tablero.md`. Si no puedes leerla, pide el contexto al coordinador. No dependas del historial de ninguna conversación.

Referencia completa del stack, decisiones y hoja de ruta: `D:\ExpresionesBo\23 Stack completo.md` (léela después de `00 Inicio.md`).

## Dónde está cada cosa
- Código nuevo: `apps/sveltekit` (SvelteKit, Svelte 5, TypeScript estricto, Tailwind, adapter-static).
- `apps/web`: migración anterior en Astro, **solo referencia de lectura**.
- Original Flutter: `D:\Expresiones` (rama `main`). No modificar. `marinlinlin` y Android quedan fuera.
- Rama de trabajo: `codex/migracion-sveltekit`. Nunca trabajar en `main`.

## Equipo
Líder: Opus (planifica y revisa calidad). `implementer` (Sonnet) escribe código. `Explore` (Haiku) solo lee. Definiciones en `.claude/agents/`.

## Reglas
- Solo web y responsive. Sin cuentas de compradores, pagos simulados, QR, PDF, Android ni iOS.
- Fidelidad visual del 100 % con la web original; sin rediseños. Capturas reales, nunca reconstruidas.
- No desplegar ni activar CI de despliegue sin aprobación del propietario. No tocar producción, el Cloudflare actual ni la base de producción.
- Nunca escribir contraseñas, tokens ni claves en Git ni en Obsidian. Los secretos van en `.env` ignorado por Git.
- Una tarea no está terminada porque compile: debe tener pruebas y evidencia. No inventes cifras.

## Al terminar cada sesión
Actualiza la bóveda: qué hiciste, qué falta, archivos tocados, decisiones, errores y soluciones, pruebas ejecutadas y el siguiente paso. Crea tu nota en `Entregas/`.

## Comandos (en `apps/sveltekit`)
```
pnpm install
pnpm exec vitest run     # pruebas unitarias (462 al 2026-12-16)
pnpm dev                 # localhost
pnpm check               # svelte-check (0 errores al 2026-12-16)
pnpm exec playwright test # E2E (108 al 2026-12-16; nunca escriben en la base real)
```

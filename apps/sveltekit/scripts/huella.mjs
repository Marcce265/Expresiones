// @ts-nocheck — se ejecuta con Node al compilar; el proyecto no instala los tipos de Node.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Huella del guion escrito en `app.html`: la política de seguridad no admite otros guiones en línea.
 * @returns {`sha256-${string}`} */
export function earlyScriptHash() {
	const [, script] = /<script[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync('src/app.html', 'utf8'));
	return `sha256-${createHash('sha256').update(script).digest('base64')}`;
}

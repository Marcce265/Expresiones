import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const app = fileURLToPath(new URL('../', import.meta.url));
const useInstalledCli = process.env.CI === 'true';
const supabase = useInstalledCli ? 'supabase' : 'npx';
const prefix = useInstalledCli ? [] : ['--offline', 'supabase'];
const run = (command, args, cwd, options = {}) =>
  execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: process.env,
    ...options,
  });

for (const check of ['format:check', 'lint', 'check', 'test:unit'])
  run('pnpm', [check], app);
run('bash', ['docs/migracion/fixtures/fase-4/verify.sh'], root);
const status = JSON.parse(
  run(supabase, [...prefix, 'status', '--output', 'json'], root, {
    stdio: ['ignore', 'pipe', 'ignore'],
    encoding: 'utf8',
  }),
);
if (
  !['http://localhost:54321', 'http://127.0.0.1:54321'].includes(status.API_URL)
) {
  throw new Error(
    'La suite requiere una instancia de Supabase local en el puerto 54321.',
  );
}
run(supabase, [...prefix, 'db', 'reset', '--local'], root);
run(supabase, [...prefix, 'test', 'db', 'supabase/tests'], root);
run('pnpm', ['test:integration'], app, {
  env: {
    ...process.env,
    SUPABASE_TEST_URL: status.API_URL,
    SUPABASE_TEST_SERVER_KEY: status.SERVICE_ROLE_KEY,
    SUPABASE_TEST_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  },
});
for (const check of [
  'build',
  'verify:bundle',
  'test:e2e',
  'test:images:webkit',
  'test:visual',
  'test:a11y',
  'test:lighthouse',
]) {
  run('pnpm', [check], app);
}

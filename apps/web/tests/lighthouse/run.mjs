import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const chromiumPath = process.env.CHROME_PATH || chromium.executablePath();
await access(chromiumPath, constants.X_OK);

const result = spawnSync(
  'pnpm',
  ['exec', 'lhci', 'autorun', '--config=./lighthouserc.cjs'],
  {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    env: { ...process.env, CHROME_PATH: chromiumPath },
    stdio: 'inherit',
  },
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

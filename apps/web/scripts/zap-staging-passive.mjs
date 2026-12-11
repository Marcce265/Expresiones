import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stage =
  process.env.RELEASE_STAGING_URL ??
  'https://expresiones-astro-staging.pages.dev';
assert.match(
  stage,
  /^https:\/\/(?:[a-f0-9]{8}\.)?expresiones-astro-staging\.pages\.dev$/u,
);
const routes = [
  '/',
  '/ayuda/',
  '/privacidad/',
  '/catalogo/',
  '/producto/fase6-muestra-catalogo/',
  '/carrito/',
  '/coordinar/',
  '/revisar/',
  '/api/catalog',
  '/sitemap.xml',
  '/media/catalog/products/fase6-qa/2026120301-detalle.webp',
];
const folder = await mkdtemp(join(tmpdir(), 'expresiones-zap-passive-'));
try {
  const archive = join(folder, 'zap.tgz');
  const url =
    'https://github.com/zaproxy/zaproxy/releases/download/v2.17.1/ZAP_2.17.1_Linux.tar.gz';
  const hash =
    '422ef5424c291a6ed7154894e83df3f4e6fbad511465c0ceaf0fc47b0eb24a58';
  execFileSync(
    'curl',
    ['-fsSL', '--retry', '3', '--max-time', '90', '-o', archive, url],
    { timeout: 120_000 },
  );
  execFileSync('sha256sum', ['-c', '-'], {
    input: hash + '  ' + archive + '\n',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  execFileSync('tar', ['-xzf', archive, '-C', folder]);
  const plan = {
    env: { contexts: [{ name: 'Expresiones staging público', urls: [stage] }] },
    jobs: [
      { type: 'passiveScan-config', parameters: { scanOnlyInScope: true } },
      {
        type: 'requestor',
        requests: routes.map((path) => ({
          url: stage + path,
          method: 'GET',
          responseCode: 200,
        })),
      },
      { type: 'passiveScan-wait', parameters: { maxDuration: 4 } },
      {
        type: 'report',
        parameters: {
          template: 'traditional-json',
          reportDir: folder,
          reportFile: 'resultado',
          reportTitle: 'Expresiones · ZAP pasivo',
        },
      },
      {
        type: 'exitStatus',
        parameters: {
          errorLevel: 'High',
          warnLevel: 'Medium',
          warnExitValue: 0,
        },
      },
    ],
  };
  const planFile = join(folder, 'plan.yml');
  await writeFile(planFile, JSON.stringify(plan));
  execFileSync(
    join(folder, 'ZAP_2.17.1', 'zap.sh'),
    [
      '-cmd',
      '-silent',
      '-dir',
      join(folder, 'zap-home'),
      '-config',
      'autoupdate.checkOnStart=false',
      '-autorun',
      planFile,
    ],
    { stdio: 'inherit', timeout: 330_000 },
  );
  const reportName = (await readdir(folder)).find(
    (name) => name.startsWith('resultado') && name.endsWith('.json'),
  );
  assert.ok(reportName, 'ZAP no escribió el informe.');
  const report = JSON.parse(await readFile(join(folder, reportName), 'utf8'));
  assert.ok(
    report.site.some((site) => site['@name'] === stage),
    'ZAP no observó el staging esperado.',
  );
  const alerts = report.site.flatMap((site) => site.alerts);
  const summary = Object.fromEntries(
    [3, 2, 1, 0].map((level) => [
      level,
      alerts.filter((alert) => Number(alert.riskcode) === level).length,
    ]),
  );
  for (const { riskdesc, name, instances } of alerts) {
    const paths = [
      ...new Set(instances.map(({ uri }) => new URL(uri).pathname)),
    ];
    console.log(riskdesc + ' · ' + name + ' · ' + paths.join(', '));
  }
  assert.equal(summary[3], 0, 'ZAP informó alertas altas.');
  console.log(
    JSON.stringify({
      rutas: routes.length,
      alta: summary[3],
      media: summary[2],
      baja: summary[1],
      informativa: summary[0],
    }),
  );
} finally {
  await rm(folder, { recursive: true, force: true });
}

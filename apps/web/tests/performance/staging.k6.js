/* global __ENV */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import exec from 'k6/execution';

const staging =
  __ENV.RELEASE_STAGING_URL || 'https://expresiones-astro-staging.pages.dev';
if (
  !/^https:\/\/(?:[a-f0-9]{8}\.)?expresiones-astro-staging\.pages\.dev$/u.test(
    staging,
  )
)
  throw new Error('La carga solo se puede ejecutar en staging de Expresiones.');
const hit = new Rate('catalog_hit');
const warm = new Trend('catalog_warm_ms', true);
const ttfb = new Trend('static_ttfb_ms', true);

export const options = {
  discardResponseBodies: true,
  scenarios: {
    steady: {
      executor: 'constant-vus',
      vus: 50,
      duration: '5m',
      gracefulStop: '10s',
    },
    peak: {
      executor: 'constant-vus',
      vus: 100,
      startTime: '5m10s',
      duration: '30s',
      gracefulStop: '10s',
    },
  },
  thresholds: {
    catalog_hit: ['rate>0.95'],
    catalog_warm_ms: ['p(95)<300'],
    static_ttfb_ms: ['p(95)<=800'],
    http_req_failed: [
      { threshold: 'rate==0', abortOnFail: true, delayAbortEval: '15s' },
    ],
    checks: ['rate==1'],
  },
  summaryTrendStats: ['med', 'p(75)', 'p(95)', 'max'],
};

export function setup() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = http.get(staging + '/api/catalog', { timeout: '6s' });
    if (
      response.status === 200 &&
      response.headers['X-Catalog-Cache'] === 'hit'
    )
      return;
    sleep(1);
  }
  exec.test.abort('El catálogo de staging no confirmó la caché caliente.');
}

export default function () {
  const iteration = exec.vu.iterationInScenario;
  // Distribute the initial wave and bound each user to one catalogue request every ten seconds.
  if (iteration === 0) sleep((exec.vu.idInTest % 20) * 0.15);
  if (iteration % 5 === 0) {
    const legal = http.get(staging + '/terminos/', {
      timeout: '6s',
      tags: { route: 'legal-static' },
    });
    check(legal, {
      'legal estático 200': (response) => response.status === 200,
    });
    ttfb.add(legal.timings.waiting);
  }
  const catalog = http.get(staging + '/api/catalog', {
    timeout: '6s',
    tags: { route: 'catalog' },
  });
  check(catalog, {
    'catálogo 200 con ETag': (response) =>
      response.status === 200 && Boolean(response.headers.Etag),
  });
  const cached = catalog.headers['X-Catalog-Cache'] === 'hit';
  hit.add(cached);
  if (cached) warm.add(catalog.timings.duration);
  sleep(10 + (exec.vu.idInTest % 7) / 10);
}

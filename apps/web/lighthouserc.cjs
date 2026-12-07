const median = (value) => ({ ...value, aggregationMethod: 'median' });
const base = {
  'categories:accessibility': ['error', median({ minScore: 0.95 })],
  'first-contentful-paint': ['error', median({ maxNumericValue: 2000 })],
  'largest-contentful-paint': ['error', median({ maxNumericValue: 2500 })],
  'total-blocking-time': ['error', median({ maxNumericValue: 200 })],
  'cumulative-layout-shift': ['error', median({ maxNumericValue: 0.1 })],
};
const profile = (matchingUrlPattern, score, bytes) => ({
  matchingUrlPattern,
  assertions: {
    ...base,
    'categories:performance': ['error', median({ minScore: score })],
    'total-byte-weight': ['error', median({ maxNumericValue: bytes })],
  },
});

module.exports = {
  ci: {
    collect: {
      staticDistDir: './dist',
      url: [
        'http://localhost/',
        'http://localhost/admin/',
        'http://localhost/catalogo/',
        'http://localhost/cotizacion/',
        'http://localhost/producto/cinta-satinada-100m/',
        'http://localhost/terminos/',
      ],
      numberOfRuns: 3,
      settings: {
        chromeFlags: '--headless --no-sandbox --disable-dev-shm-usage',
      },
    },
    assert: {
      assertMatrix: [
        profile('^https?://[^/]+/$', 0.95, 100_000),
        profile('/admin/$', 0.9, 100_000),
        profile('/(?:producto/[^/]+|terminos)/$', 0.95, 700_000),
        profile('/(?:catalogo|cotizacion)/$', 0.9, 700_000),
      ],
    },
    upload: { target: 'filesystem', outputDir: './test-results/lighthouse' },
  },
};

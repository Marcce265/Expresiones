const median = (value) => ({ ...value, aggregationMethod: 'median' });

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
      // Producto prioriza paridad y originales. Lighthouse conserva sus 18
      // mediciones de rendimiento sin convertir peso o velocidad en un gate.
      assertions: {
        'categories:accessibility': ['error', median({ minScore: 0.98 })],
      },
    },
    upload: { target: 'filesystem', outputDir: './test-results/lighthouse' },
  },
};

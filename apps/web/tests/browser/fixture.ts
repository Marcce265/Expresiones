import { expect, test as base } from '@playwright/test';
import { guideSeenKey } from '../../src/components/storefront/jashy-controls';

export const test = base.extend<{
  enforceLocalNetwork: void;
  serveCatalog: boolean;
  firstVisit: boolean;
}>({
  serveCatalog: false,
  firstVisit: false,
  enforceLocalNetwork: [
    async ({ context, baseURL, page, serveCatalog, firstVisit }, use) => {
      if (!baseURL) {
        throw new Error('Las pruebas de navegador requieren una URL local.');
      }

      const { hostname, origin, protocol } = new URL(baseURL);
      if (hostname !== '127.0.0.1' || protocol !== 'http:') {
        throw new Error('Las pruebas deben usar HTTP en 127.0.0.1.');
      }

      const externalOrigins = new Set<string>();
      if (!firstVisit)
        await context.addInitScript((key) => {
          try {
            localStorage.setItem(key, 'true');
          } catch {
            // Esta prueba puede simular un navegador sin almacenamiento.
          }
        }, guideSeenKey);
      await context.route('**/*', async (route) => {
        const requestURL = new URL(route.request().url());
        const requestOrigin = requestURL.origin;
        if (origin === requestOrigin) {
          if (
            requestURL.pathname === '/catalog-fallback.json' ||
            (requestURL.pathname === '/api/catalog' && !serveCatalog)
          ) {
            await route.fulfill({ status: 503 });
            return;
          }
          await route.continue();
          return;
        }

        externalOrigins.add(requestOrigin);
        await route.abort('blockedbyclient');
      });
      await context.route(
        'https://www.openstreetmap.org/export/embed.html?**',
        (route) =>
          route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><html lang="es"><title>Mapa de entrega</title><body><p>Mapa de entrega simulado</p></body></html>',
          }),
      );

      await page.clock.setFixedTime(new Date('2026-01-15T12:00:00-05:00'));
      await use();
      expect(
        [...externalOrigins],
        'El sitio debe funcionar con recursos locales',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

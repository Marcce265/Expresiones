import { expect, test as base } from '@playwright/test';

export const test = base.extend<{
  enforceLocalNetwork: void;
  serveCatalog: boolean;
}>({
  serveCatalog: false,
  enforceLocalNetwork: [
    async ({ context, baseURL, page, serveCatalog }, use) => {
      if (!baseURL) {
        throw new Error('Las pruebas de navegador requieren una URL local.');
      }

      const { hostname, origin, protocol } = new URL(baseURL);
      if (hostname !== '127.0.0.1' || protocol !== 'http:') {
        throw new Error('Las pruebas deben usar HTTP en 127.0.0.1.');
      }

      const externalOrigins = new Set<string>();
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

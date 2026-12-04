import svelte from '@astrojs/svelte';
import { defineConfig } from 'astro/config';
import { validateBuildEnvironment } from './scripts/environment.mjs';
import { siteOrigin } from './site-origin.mjs';

validateBuildEnvironment(process.env);

export default defineConfig({
  site: siteOrigin,
  output: 'static',
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'never',
  },
  integrations: [svelte()],
  vite: {
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'ordering',
                test: /\/node_modules\/nanostores\/|\/src\/(?:stores\/cart|lib\/(?:cart\/(?:draft|repository)|domain\/(?:cart|pricing)|catalog\/product-view))\.ts$/,
              },
              {
                name: 'catalog-client',
                test: /\/src\/lib\/(?:catalog\/(?:browser|document)|domain\/(?:search|validation))\.ts$/,
              },
            ],
          },
        },
      },
    },
  },
  markdown: { syntaxHighlight: false },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'none'",
        "object-src 'none'",
        "form-action 'self'",
      ],
    },
  },
});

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
      target: 'es2022',
      sourcemap: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'svelte-runtime',
                priority: 50,
                test: /\/node_modules\/svelte\//,
              },
              {
                name: 'browser-runtime',
                priority: 30,
                test: /vite\/preload-helper\.js$|rolldown:runtime|\/src\/(?:lib\/cart\/keys|components\/storefront\/cart-badge)\.ts$/,
              },
              {
                name: 'quote-flow',
                test: /\/src\/(?:lib\/(?:catalog\/(?:browser|document|home-browser)|domain\/(?:search|validation))\.ts$|components\/storefront\/CatalogPage\.astro\?astro)|\/node_modules\/nanostores\/|\/src\/(?:scripts\/(?:coordination|review)\.ts|stores\/cart\.ts|lib\/(?:cart\/(?:draft|repository)|domain\/(?:cart|pricing|quote)|catalog\/product-view|coordination\/(?:form|protocol|request|session)|review\/(?:details|consent))\.ts|components\/storefront\/(?:CartWorkspace\.svelte|ProductOptions\.svelte|product-client\.ts))$/,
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
        "base-uri 'self'",
        "object-src 'none'",
        "form-action 'self'",
      ],
    },
  },
});

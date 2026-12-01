import svelte from '@astrojs/svelte';
import { defineConfig } from 'astro/config';
import { validateBuildEnvironment } from './scripts/environment.mjs';

validateBuildEnvironment(process.env);

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'never',
  },
  integrations: [svelte()],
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

import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default [
  {
    ignores: [
      '.astro/**',
      '.wrangler/**',
      '.lighthouseci/**',
      'coverage/**',
      'dist/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...astro.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ['**/*.{cjs,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.astro', '**/*.svelte'],
    languageOptions: {
      parserOptions: { parser: ts.parser },
      globals: globals.browser,
    },
  },
];

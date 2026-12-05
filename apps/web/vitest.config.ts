import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte(), svelteTesting()],
  test: {
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    coverage: {
      include: [
        'src/lib/**/*.ts',
        'src/stores/**/*.ts',
        'src/components/**/*.svelte',
        'scripts/environment.mjs',
        'src/components/storefront/jashy-controls.ts',
        'functions/api/admin/session.ts',
        'functions/api/admin/catalog.ts',
        'functions/admin/*.ts',
        'functions/api/consent.ts',
        'functions/api/catalog.ts',
        'functions/api/coordination.ts',
        'functions/catalog-runtime.ts',
        'functions/media/catalog/*.ts',
      ],
      exclude: ['**/*.test.ts'],
      reporter: ['text', 'json-summary', 'html'],
      thresholds: {
        branches: 90,
        functions: 90,
        lines: 90,
        statements: 90,
        'src/lib/domain/*.ts': { branches: 90, perFile: true },
        'src/lib/domain/{pricing,cart,capacity,validation}.ts': {
          branches: 95,
          perFile: true,
        },
        'functions/api/consent.ts': { branches: 95 },
        'functions/api/admin/session.ts': { branches: 95 },
        'functions/admin/catalog-fields.ts': { branches: 95 },
        'functions/admin/catalog-view.ts': { branches: 90 },
        'functions/api/admin/catalog.ts': { branches: 90 },
      },
    },
  },
});

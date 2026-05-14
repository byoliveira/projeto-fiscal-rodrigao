import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  {
    extends: false,
    test: {
      name: 'unit',
      include: ['src/**/*.{test,spec}.ts', 'tests/unit/**/*.{test,spec}.ts'],
      exclude: ['**/node_modules/**', '**/dist/**', 'tests/integration/**', 'tests/e2e/**'],
      environment: 'node',
      reporters: ['default'],
    },
  },
  {
    extends: false,
    test: {
      name: 'integration',
      include: ['tests/integration/**/*.{test,spec}.ts'],
      exclude: ['**/node_modules/**', '**/dist/**'],
      environment: 'node',
      // Integration tests podem compartilhar DB; rode sequencial para
      // evitar conflitos com Testcontainers/transações.
      fileParallelism: false,
      hookTimeout: 60_000,
      testTimeout: 30_000,
      reporters: ['default'],
    },
  },
]);

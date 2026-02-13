import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      include: ['index.ts'],
      exclude: ['node_modules', '**/*.test.ts', '**/*.spec.ts'],
      all: true,
    },
  },
});

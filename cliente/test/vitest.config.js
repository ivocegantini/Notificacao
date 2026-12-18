import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// A configuração fica dentro de test/ para não alterar nenhum arquivo do código-fonte.
const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root,
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.js'],
    clearMocks: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'], // vite.config.js é testado, mas o Vitest não o instrumenta
      reportsDirectory: 'coverage',
      reporter: ['text', 'text-summary', 'html', 'lcov', 'json-summary'],
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 80,
      },
    },
  },
});

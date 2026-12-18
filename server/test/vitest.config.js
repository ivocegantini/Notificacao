import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// A configuração fica dentro de test/ para não alterar nenhum arquivo do código-fonte.
const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root,
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    setupFiles: ['test/setup.js'],
    // Cada arquivo roda em processo isolado: server.js tem efeitos colaterais no import
    pool: 'forks',
    clearMocks: false, // as chamadas da inicialização (import) são verificadas depois
    testTimeout: 15000,
    hookTimeout: 15000,
    coverage: {
      provider: 'v8',
      include: ['server.js'],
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

/**
 * Configura o Vitest para executar os testes end-to-end da API,
 * identificados pelos arquivos com o padrão *.e2e-spec.ts.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    // A timed-out HTTP request can still be writing when the next case truncates.
    bail: 1,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    hookTimeout: 60_000,
    testTimeout: 120_000,
  },
});

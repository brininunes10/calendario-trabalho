import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['testes/**/*.test.js'],
    exclude: ['testes/e2e/**', 'node_modules/**'],
  },
});

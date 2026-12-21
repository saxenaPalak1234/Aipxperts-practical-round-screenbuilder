import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/globalSetup.ts'],
    setupFiles: ['test/setup.ts'],
    env: { NODE_ENV: 'test' },
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});

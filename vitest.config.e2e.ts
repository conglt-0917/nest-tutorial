import { defineConfig } from 'vitest/config';
import { E2E_ENV } from './test/support/e2e-env.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    fileParallelism: false,
    globalSetup: ['./test/support/global-setup.ts'],
    env: E2E_ENV,
  },
});

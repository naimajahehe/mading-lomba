import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '../test-results',
  testMatch: '*.spec.js',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: '../test-results/playwright-report', open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'off',
    video: 'off',
  },
});

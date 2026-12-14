import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60000,
  use: { baseURL: process.env.APP_ORIGIN || 'http://localhost:3000', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node api/server.js',
      url: 'http://127.0.0.1:4000/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command: 'node node_modules/next/dist/bin/next start web -p 3000',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 90000,
    },
  ],
});

import { defineConfig } from '@playwright/test';

// Drives the real Electron app (built main + copied web build). See e2e/README in apps/desktop/README.md.
export default defineConfig({
    testDir: 'e2e',
    workers: 1,
    timeout: 60_000,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : 'line',
});

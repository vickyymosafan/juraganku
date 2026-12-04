import type { PlaywrightTestConfig } from '@playwright/test';

const isPreview = process.env.E2E_PREVIEW === '1';
const baseURL = isPreview ? 'http://127.0.0.1:4173' : 'http://127.0.0.1:5173';
const useSwiftShader = process.env.PW_SWIFTSHADER === '1';

const config: PlaywrightTestConfig = {
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 8_000,
  },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  outputDir: 'test-results',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || 'chrome',
    headless: true,
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        ...(useSwiftShader ? ['--use-gl=angle', '--use-angle=swiftshader'] : []),
      ],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: {
    command: isPreview ? 'npm run preview' : 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
};

export default config;

import { defineConfig, devices } from '@playwright/test';

const port = 4179;
const large = { viewport: { width: 1440, height: 900 } };
/** Chromium by default. `BROWSER=firefox` or `BROWSER=webkit` runs the same tests in another. */
const projects = {
  chromium: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...large } },
    { name: 'mobile', use: devices['Pixel 7'], grep: /@mobile/ },
  ],
  firefox: [{ name: 'firefox', use: { ...devices['Desktop Firefox'], ...large } }],
  webkit: [
    { name: 'webkit', use: { ...devices['Desktop Safari'], ...large } },
    { name: 'webkit-mobile', use: devices['iPhone 14'], grep: /@mobile/ },
  ],
}[process.env.BROWSER ?? 'chromium'];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${port}`, trace: 'on-first-retry' },
  // The production build is tested, because that is what users get.
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
  projects,
});

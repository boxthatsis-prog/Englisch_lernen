import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// In Umgebungen mit vorinstalliertem Chromium wird nichts nachgeladen.
const eigener = '/opt/pw-browsers/chromium';
const start = { launchOptions: { ...(existsSync(eigener) ? { executablePath: eigener } : {}), args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } };

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:5197/', locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' },
  projects: [
    { name: 'handy', testDir: 'tests/oberflaeche', use: { ...devices['Pixel 7'], ...start } },
    { name: 'breit', testDir: 'tests/oberflaeche', use: { ...devices['Desktop Chrome'], ...start } },
    // Das PC-Programm startet jeder Test selbst.
    { name: 'pc', testDir: 'tests/pc', workers: 1 },
  ],
  // Das PC-Programm bringt seine Oberfläche selbst mit.
  ...(process.argv.includes('--project=pc') ? {} : { webServer: { command: 'npx vite preview --host 127.0.0.1 --port 5197 --strictPort', url: 'http://127.0.0.1:5197/', reuseExistingServer: !process.env.CI } }),
});

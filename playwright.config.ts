import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests against a production build (`pnpm build` first). They run with
 * no Clerk keys and no database, so they check what must hold everywhere:
 * nothing but the sign-in page is reachable, every API refuses, and the
 * security headers are set.
 */
const PORT = 3199;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec next start --port ${PORT}`,
    url: `http://localhost:${PORT}/sign-in`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '',
      CLERK_SECRET_KEY: '',
      DATABASE_URL: '',
    },
  },
});

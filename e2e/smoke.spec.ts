import { expect, test } from '@playwright/test';

import { NAV } from '../src/lib/nav';

const PAGES = NAV.flatMap((group) => group.links.map((link) => link.href));
const APIS = [
  'overview',
  'users',
  'activity',
  'subscriptions',
  'jobs',
  'razorpay-failures',
  'funnel',
  'quality',
  'feedback',
  'struggles',
  'costs',
  'notifications',
  'messages',
  'ai-usage',
  'support',
  'ads',
  'app-config',
  'test-users',
].map((slug) => `/api/admin/${slug}`);

test('the sign-in page names the missing Clerk keys', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByText('Sign-in is not configured')).toBeVisible();
  await expect(page.getByText('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', { exact: false })).toBeVisible();
  await expect(page).toHaveTitle(/Sign in · Aura Admin/);
});

test('there is no sign-up page', async ({ request }) => {
  const response = await request.get('/sign-up', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toMatch(/\/sign-in$/);
});

for (const path of PAGES) {
  test(`page ${path} sends a signed-out visitor to sign-in`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  });
}

for (const path of [...APIS, '/api/admin/users/11111111-1111-1111-1111-111111111111']) {
  test(`API ${path} returns no data when signed out`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toMatch(/\/sign-in$/);
  });
}

test('every response carries the security headers', async ({ request }) => {
  const response = await request.get('/sign-in');
  const headers = response.headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-robots-tag']).toContain('noindex');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
});

// @ts-check
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test('guest can request a demo from sign-in screen', async ({ page }) => {
  const calls = [];
  await page.route('**/rest/v1/rpc/request_demo*', async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify('Demo requested. Watch your email for an invite.') });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  await page.locator('#demo-email').fill('visitor@example.com');
  await page.locator('#demo-request-btn').click();
  await expect(page.locator('#demo-request-status')).toContainText('Demo requested');
  expect(calls[0].p_email).toBe('visitor@example.com');
});

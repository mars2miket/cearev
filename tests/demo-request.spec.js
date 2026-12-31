// @ts-check
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test('guest can request a demo from sign-in screen', async ({ page }) => {
  const calls = [];
  await page.route('**/functions/v1/demo-invite*', async (route) => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ message: 'Demo requested. Watch your email for an invite.' }) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  await expect(page.locator('label[for="cloud-email"]')).toHaveCount(0);
  await expect(page.locator('label[for="cloud-password"]')).toHaveCount(0);
  await expect(page.locator('label[for="demo-email"]')).toHaveCount(0);
  await expect(page.locator('#cloud-login-modal')).not.toContainText('decks');
  await page.locator('#demo-email').fill('visitor@example.com');
  await page.locator('#demo-request-btn').click();
  await expect(page.locator('#demo-request-status')).toContainText('Demo requested');
  expect(calls[0].email).toBe('visitor@example.com');
});

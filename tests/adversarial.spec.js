const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test('governance shows blocked attempt log, no attack buttons', async ({ page }) => {
  await page.route('**/rest/v1/rpc/get_governance_metrics*', route =>
    route.fulfill({ json: [{ blocked_attempts: 1, decisions_logged: 42 }] }));
  await page.route('**/rest/v1/rpc/get_blocked_attempts*', route =>
    route.fulfill({ json: [{ kind: 'self_approval', created_at: '2026-12-31T18:31:00Z' }] }));
  await page.goto('/#/ai-governance');
  await expect(page.getByText('Adversarial testing')).toBeVisible();
  await expect(page.locator('#gov-blocked-count')).toHaveText('1');
  await expect(page.getByText('Self-approval of own evidence')).toBeVisible();
  await expect(page.getByText('Blocked', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Try / })).toHaveCount(0);
});

// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.use({ serviceWorkers: 'block' });

const OUT = path.join(process.cwd(), 'screenshots', 'demo-steps');
const USER = {
  id: '00000000-0000-4000-8000-000000000301',
  email: 'demo@example.com',
  aud: 'authenticated',
  role: 'authenticated',
};

async function shot(page, name) {
  await page.waitForTimeout(500);
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
}

async function mockDemo(page) {
  await page.addInitScript((user) => {
    localStorage.setItem('cearev:supabase-auth', JSON.stringify({
      access_token: 'test-token',
      refresh_token: 'test-refresh',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    }));
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
  }, USER);
  await page.route('**/auth/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(USER),
  }));
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ first_name: 'Demo', last_name: 'User', avatar_url: null }),
  }));
  await page.route('**/rest/v1/user_consents*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ policy_version: '2026-12.5' }]),
  }));
  await page.route('**/rest/v1/rpc/*', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    let result = null;
    if (name === 'get_my_role') result = 'user';
    if (name === 'is_admin' || name === 'is_auditor' || name === 'is_reviewer') result = false;
    if (name === 'validate_evidence_action') result = [];
    if (name === 'submit_evidence') result = { id: 'demo-ev-1', status: 'submitted' };
    if (name === 'get_my_demo_status') result = [{ is_demo: true, expires_at: '2027-01-07T00:00:00Z' }];
    if (name === 'log_blocked_attempt') result = null;
    if (name === 'get_governance_metrics') result = [{ blocked_attempts: 1, decisions_logged: 1 }];
    if (name === 'get_blocked_attempts') result = [{ kind: 'self_approval', created_at: '2026-12-31T18:31:00Z' }];
    if (name === 'decide_evidence') {
      await route.fulfill({
        status: 400, contentType: 'application/json',
        body: JSON.stringify({ message: 'Self-approval is not allowed' }),
      });
      return;
    }
    if (name === 'list_evidence') {
      result = [{
        id: 'demo-ev-1', owner_id: USER.id, title: 'Quarterly access review',
        requirement_ref: 'AC-2', description: 'Demo evidence item.',
        status: 'approved', expires_at: '2027-01-31T00:00:00Z',
        created_at: '2026-12-31T12:00:00Z', submitter_name: 'Demo User',
        decision_action: 'approved', reviewer_name: 'Assigned Reviewer',
        decision_at: '2026-12-31T13:00:00Z', decision_comment: 'Approved.',
      }];
    }
    await route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(result),
    });
  });
}

test('capture demo step screenshots', async ({ page }) => {
  // Step 1: sign-in screen with demo request.
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  await expect(page.locator('#demo-request-btn')).toBeVisible();
  await shot(page, '01-sign-in.png');

  // Steps 2 to 6: signed-in demo submitter flow with mocked data.
  await mockDemo(page);
  await page.reload();
  await page.goto('/#/evidence');
  await expect(page.locator('#evidence-submit-form')).toBeVisible();
  await shot(page, '02-evidence-home.png');

  await page.locator('#evidence-title').fill('Quarterly access review');
  await page.locator('#evidence-requirement').fill('AC-2');
  await shot(page, '03-submit-evidence.png');
  await page.locator('#evidence-submit-btn').click();

  // Negative authorization: demo modal runs the forbidden call.
  await expect(page.getByRole('button', { name: 'Run forbidden call' })).toBeVisible();
  await shot(page, '03b-forbidden-call-modal.png');
  await page.getByRole('button', { name: 'Run forbidden call' }).click();
  await expect(page.locator('#forbidden-result')).toContainText('Blocked');
  await shot(page, '03c-forbidden-call-blocked.png');
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('link', { name: 'Evidence Records' }).click();
  await expect(page.locator('[data-evidence-id="demo-ev-1"]')).toContainText('Approved');
  // Own item has no decision buttons: self-approval is blocked.
  await expect(page.locator('[data-evidence-id="demo-ev-1"] [data-evidence-action]'))
    .toHaveCount(0);
  await shot(page, '04-decision-logged.png');

  // Step 7: Verify page.
  await page.goto('/#/verify');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true }))
    .toContainText('Verify');
  await shot(page, '05-verify-hash.png');

  // Step 8: Governance controls.
  await page.goto('/#/ai-governance');
  await shot(page, '06-governance.png');
});

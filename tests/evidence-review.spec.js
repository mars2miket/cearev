// @ts-check
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

const USER = {
  id: '00000000-0000-4000-8000-000000000201',
  email: 'evidence-test@example.com',
  aud: 'authenticated',
  role: 'authenticated',
};
const OTHER = '00000000-0000-4000-8000-000000000202';

async function seed(page) {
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
}

async function mockEvidence(page, calls, isAuditor, isReviewer, isAdmin) {
  await page.route('**/auth/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(USER),
  }));
  // Valid profile name so the name gate never opens over Evidence.
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ first_name: 'Evidence', last_name: 'Tester', avatar_url: null }),
  }));
  await page.route('**/rest/v1/user_consents*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ policy_version: '2026-12.5' }]),
  }));
  await page.route('**/storage/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ Key: 'evidence/mock', signedURL: '/mock' }),
  }));
  await page.route('**/rest/v1/rpc/*', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    const body = route.request().postDataJSON() || {};
    calls.push({ name, body });
    let result = null;
    if (name === 'is_auditor') result = isAuditor;
    if (name === 'is_reviewer') result = !!isReviewer;
    if (name === 'is_admin') result = !!isAdmin;
    if (name === 'list_evidence') {
      result = [
        {
          id: 'ev-1', owner_id: OTHER, title: 'Access review export',
          requirement_ref: 'AC-2', description: 'Quarterly export.',
          status: 'submitted', expires_at: '2027-01-31T00:00:00Z',
          created_at: '2026-12-30T12:00:00Z', submitter_name: 'Sam Submitter',
          attachment_path: OTHER + '/access-review.pdf', attachment_name: 'access-review.pdf',
          attachment_hash: 'a'.repeat(64), attachment_size: 2048, attachment_type: 'application/pdf',
        },
        {
          id: 'ev-4', owner_id: USER.id, title: 'My submitted item',
          requirement_ref: null, description: null,
          status: 'submitted', expires_at: null,
          created_at: '2026-12-30T10:00:00Z', submitter_name: 'Evidence Tester',
        },
        {
          id: 'ev-2', owner_id: USER.id, title: 'My policy attestation',
          requirement_ref: null, description: null,
          status: 'changes_requested', expires_at: null,
          created_at: '2026-12-30T11:00:00Z', submitter_name: 'Evidence Tester',
          decision_action: 'changes_requested', reviewer_name: 'Rae Reviewer',
          decision_at: '2026-12-30T13:00:00Z', decision_comment: 'Add the export date.',
        },
      ];
    }
    if (name === 'validate_evidence_action') {
      result = [];
      if (body.p_action === 'submitted' && !(body.p_title || '').trim()) result.push('Title is required.');
      if ((body.p_action === 'rejected' || body.p_action === 'changes_requested') &&
          !(body.p_comment || '').trim()) result.push('A reason is required to reject or send back for changes.');
    }
    if (name === 'submit_evidence' || name === 'decide_evidence' ||
        name === 'resubmit_evidence') {
      result = { id: 'ev-3', status: 'submitted' };
    }
    await route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(result),
    });
  });
}

test('assigned reviewer submits evidence and reviews another user item', async ({ page }) => {
  const calls = [];
  await seed(page);
  await mockEvidence(page, calls, false, true);
  await page.goto('/#/evidence');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Home');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Evidence');
  await expect(page.getByRole('link', { name: 'Back' })).toHaveCount(0);
  await expect(page.getByText('Submit audit evidence for independent review')).toBeVisible();
  await expect(page.locator('#count-awaiting')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Submit Evidence' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Evidence Records' })).toBeVisible();
  await expect(page.locator('#submit-evidence')).toBeVisible();
  await expect(page.locator('#evidence-records')).toBeHidden();
  await page.getByRole('link', { name: 'Evidence Records' }).click();
  await expect(page.locator('#evidence-records')).toBeVisible();
  await expect(page.locator('#submit-evidence')).toBeHidden();
  await page.getByRole('link', { name: 'Submit Evidence' }).click();
  await expect(page.locator('#submit-evidence')).toBeVisible();
  await expect(page.locator('#evidence-records')).toBeHidden();
  await page.getByRole('link', { name: 'Evidence Records' }).click();
  await expect(page.locator('#evidence-records')).toBeVisible();
  await expect(page.locator('[data-evidence-id="ev-1"]')).toContainText('Title: Access review export');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Requirement or control reference: AC-2');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Description: Quarterly export.');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Expiry or review date: 2027-01-31');
  await expect(page.locator('[data-evidence-id="ev-1"]')).toContainText('Submitted');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Attachment: access-review.pdf (2 KB)');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Attachment hash: ' + 'a'.repeat(16));
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Submitted by: Sam Submitter.');
  await expect(page.locator('[data-evidence-id="ev-2"]'))
    .toContainText('Submitted by: Evidence Tester (you).');
  await expect(page.locator('[data-evidence-id="ev-2"]'))
    .toContainText('Decision: Changes requested by Rae Reviewer on 2026-12-30.');
  await expect(page.locator('[data-evidence-id="ev-2"]'))
    .toContainText('Reason: Add the export date.');
  // Own item gets Resubmit, never decision buttons.
  await expect(page.locator('[data-evidence-id="ev-2"] [data-evidence-action="resubmit"]'))
    .toBeVisible();
  await expect(page.locator('[data-evidence-id="ev-2"] [data-evidence-action="approved"]'))
    .toHaveCount(0);
  // Even as an assigned reviewer, own submitted item gets no decision buttons.
  await expect(page.locator('[data-evidence-id="ev-4"] [data-evidence-action]'))
    .toHaveCount(0);

  await page.locator('[data-evidence-id="ev-2"] [data-evidence-action="resubmit"]').click();
  await expect(page.locator('#evidence-resubmit-dialog')).toBeVisible();
  await expect(page.locator('#evidence-resubmit-reason'))
    .toContainText('Reviewer reason: Add the export date.');
  await expect(page.locator('#evidence-resubmit-title'))
    .toHaveValue('My policy attestation');
  await page.locator('#evidence-resubmit-title').fill('My corrected policy attestation');
  await page.locator('#evidence-resubmit-btn').click();
  await expect.poll(() => calls.some((c) => c.name === 'resubmit_evidence' &&
    c.body.p_evidence_id === 'ev-2' &&
    c.body.p_title === 'My corrected policy attestation')).toBe(true);

  await page.getByRole('link', { name: 'Submit Evidence' }).click();
  await page.locator('#evidence-title').fill('Vendor SOC report');
  await page.locator('#evidence-requirement').fill('VM-4');
  await page.locator('#evidence-file').setInputFiles({
    name: 'soc-report.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('mock pdf'),
  });
  await page.locator('#evidence-submit-btn').click();
  await expect.poll(() => calls.some((c) => c.name === 'attach_evidence_file' &&
    c.body.p_name === 'soc-report.pdf' && /^[0-9a-f]{64}$/.test(c.body.p_hash)))
    .toBe(true);
  await expect.poll(() => calls.some((c) => c.name === 'submit_evidence' &&
    c.body.p_title === 'Vendor SOC report' && c.body.p_requirement_ref === 'VM-4'))
    .toBe(true);

  await page.getByRole('link', { name: 'Evidence Records' }).click();
  // Reject without a reason is blocked before any call.
  await page.locator('[data-evidence-id="ev-1"] [data-evidence-action="rejected"]').click();
  await expect(page.locator('[data-evidence-id="ev-1"] .evidence-warning')).toContainText('reason is required');
  expect(calls.some((c) => c.name === 'decide_evidence')).toBe(false);

  await page.locator('[data-evidence-id="ev-1"] [data-evidence-action="approved"]').click();
  await expect.poll(() => calls.some((c) => c.name === 'decide_evidence' &&
    c.body.p_evidence_id === 'ev-1' && c.body.p_action === 'approved')).toBe(true);
});

test('auditor sees evidence read-only', async ({ page }) => {
  const calls = [];
  await seed(page);
  await mockEvidence(page, calls, true);
  await page.goto('/#/evidence');
  await page.getByRole('link', { name: 'Evidence Records' }).click();

  await expect(page.locator('[data-evidence-id="ev-1"]')).toContainText('Access review export');
  await expect(page.locator('#evidence-submit-form')).toBeHidden();
  await expect(page.locator('[data-evidence-action]')).toHaveCount(0);
  await expect(page.locator('#evidence-status-msg')).toContainText('Read-only');
});

test('signed-in non-reviewer gets no decision buttons', async ({ page }) => {
  const calls = [];
  await seed(page);
  await mockEvidence(page, calls, false, false);
  await page.goto('/#/evidence');
  await expect(page.locator('#evidence-submit-form')).toBeVisible();
  await page.getByRole('link', { name: 'Evidence Records' }).click();

  await expect(page.locator('#evidence-submit-form')).toBeHidden();
  await expect(page.locator('[data-evidence-id="ev-1"]')).toContainText('Access review export');
  await expect(page.locator('[data-evidence-action="approved"]')).toHaveCount(0);
  await expect(page.locator('[data-evidence-action="rejected"]')).toHaveCount(0);
  await expect(page.locator('[data-evidence-action="changes_requested"]')).toHaveCount(0);
  await expect(page.locator('.evidence-reason')).toHaveCount(0);
  expect(calls.some((c) => c.name === 'decide_evidence')).toBe(false);
});

test('admin sees evidence identity without bypassing reviewer assignment', async ({ page }) => {
  const calls = [];
  await seed(page);
  await mockEvidence(page, calls, false, false, true);
  await page.goto('/#/evidence');
  await page.getByRole('link', { name: 'Evidence Records' }).click();

  await expect(page.locator('#evidence-status-msg')).not.toContainText('Admin view.');
  await expect(page.locator('[data-evidence-id="ev-1"]'))
    .toContainText('Submitted by: Sam Submitter.');
  await expect(page.locator('[data-evidence-id="ev-1"] [data-evidence-action]'))
    .toHaveCount(0);
  await expect(page.locator('[data-evidence-id="ev-2"] [data-evidence-action="resubmit"]'))
    .toBeVisible();
});

import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('checklist template form: source and control sections, publish validation, countdown', async ({ page }) => {
  // Publish validation lives in Supabase; mock the RPC with the same rules.
  await page.route('**/rest/v1/rpc/validate_checklist_publish*', async (route) => {
    const body = route.request().postDataJSON() || {};
    const missing = [];
    if (!body.p_frequency) missing.push('frequency');
    if (!body.p_owner) missing.push('owner');
    if (!body.p_reviewer) missing.push('reviewer');
    if (!body.p_due_date) missing.push('due date');
    const blockers = [];
    if (missing.length) blockers.push('To publish: select ' + missing.join(', ') + '.');
    if (body.p_owner && body.p_reviewer && body.p_owner === body.p_reviewer) {
      blockers.push('Owner and reviewer cannot be the same person.');
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(blockers) });
  });
  await page.route('**/rest/v1/rpc/publish_checklist*', route =>
    route.fulfill({ json: [{ id: 'c1', version: 1, status: 'published' }] }));
  await page.route('**/rest/v1/rpc/save_checklist_draft*', route =>
    route.fulfill({ json: [{ id: 'c1', version: 0, status: 'draft' }] }));
  await page.route('**/rest/v1/rpc/list_checklist_items*', route =>
    route.fulfill({ json: [] }));
  await page.goto('/#/control-register');
  const ws = page.locator('#checklist-workspace');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Home');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Control Register');
  await expect(page.getByRole('link', { name: 'Back' })).toHaveCount(0);

  await ws.getByRole('button', { name: 'Imported Controls' }).click();
  await expect(ws.getByText('Version: assigned when published')).toBeVisible();
  await expect(ws.getByText('Rule type: Final · binding')).toBeVisible();
  await expect(ws.getByText('Link to official rules')).toBeVisible();
  await ws.getByRole('button', { name: 'New Control' }).click();
  await expect(ws.getByLabel('Title')).toHaveValue('OCC cybersecurity notification');
  for (const label of ['Requirement', 'Policy reference', 'Frequency', 'Owner', 'Reviewer', 'Due date', 'Evidence valid through']) {
    await expect(ws.getByLabel(label, { exact: false })).toBeVisible();
  }
  await expect(ws.getByLabel('Version', { exact: true })).toHaveCount(0);
  await expect(ws.getByLabel('Approver', { exact: false })).toHaveCount(0);
  await expect(ws.getByLabel('Expiry', { exact: true })).toHaveCount(0);
  await expect(ws.locator('input[type="file"]')).toHaveCount(0);

  const publish = ws.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(ws.locator('#checklist-blockers')).toContainText('To publish: select frequency, owner, reviewer, due date.');

  await ws.getByLabel('Frequency').selectOption('Quarterly');
  await ws.getByLabel('Owner').selectOption({ index: 1 });
  await ws.getByLabel('Reviewer').selectOption({ index: 1 });
  const d = new Date(); d.setDate(d.getDate() + 16);
  const future = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  await ws.getByLabel('Due date').fill(future);
  await ws.getByLabel('Due date').dispatchEvent('input');
  await ws.getByLabel('Due date').dispatchEvent('change');
  await expect(ws.locator('#checklist-countdown')).toContainText('Due in 16 days');
  await publish.click();
  await expect(ws.locator('#checklist-blockers')).toContainText('Owner and reviewer cannot be the same person.');

  await ws.getByLabel('Reviewer').selectOption({ index: 2 });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(ws.locator('#checklist-note')).toContainText('Published version 1.');

  await ws.getByRole('button', { name: 'Save draft' }).click();
  await expect(ws.locator('#checklist-note')).toContainText('Draft saved.');
});

test('top nav Control Register link opens page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#checklist-nav-btn')).toHaveText('Control Register');
  await expect(page.locator('#checklist-nav-btn')).toHaveAttribute('href', '#/control-register');
  await expect(page.locator('#mobile-nav-checklist')).toHaveAttribute('href', '#/control-register');
});

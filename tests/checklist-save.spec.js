const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
test('checklist draft saves and publish lists version', async ({ page }) => {
  await page.route('**/rest/v1/rpc/*', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    let result = null;
    if (name === 'validate_checklist_publish') result = [];
    if (name === 'save_checklist_draft') result = [{ id: 'c1', version: 0, status: 'draft' }];
    if (name === 'publish_checklist') result = [{ id: 'c1', version: 1, status: 'published' }];
    if (name === 'list_checklist_items') result = [{
      id: 'c1', title: 'OCC cybersecurity notification', owner: 'Jane Smith',
      reviewer: 'Mark Lee', due_date: '2027-01-31', status: 'published', version: 1,
    }];
    await route.fulfill({ json: result });
  });
  await page.goto('/#/checklist');
  await page.locator('#checklist-save-draft').click();
  await expect(page.locator('#checklist-note')).toHaveText('Draft saved.');
  await page.locator('#checklist-publish').click();
  await expect(page.locator('#checklist-note')).toHaveText('Published version 1.');
  await expect(page.locator('#checklist-list')).toContainText('OCC cybersecurity notification');
});

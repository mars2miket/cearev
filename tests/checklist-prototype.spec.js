import { test, expect } from '@playwright/test';

test('checklist prototype: fields shown, pretend attachment modal, nothing uploads', async ({ page }) => {
  await page.goto('/#/checklist');
  await expect(page.getByText(/Prototype only/)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Home');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true })).toContainText('Checklist');
  await expect(page.getByRole('link', { name: 'Back' })).toHaveCount(0);
  for (const label of ['Template title','Version','Requirement','Description','Owner','Approver','Due date','Frequency','Evidence type','Policy reference','Risk level','Status','Expiry']) {
    await expect(page.locator('#checklist-workspace').getByLabel(label, { exact: false })).toBeVisible();
  }
  await expect(page.locator('#checklist-workspace input[type="file"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Attach evidence' }).click();
  await expect(page.getByText(/pretend attachment function/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#attach-modal')).toBeHidden();
  await page.getByRole('button', { name: 'Attach evidence' }).click();
  await page.locator('#attach-modal').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('#attach-modal')).toBeHidden();
});

test('top nav Checklist link opens prototype page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#checklist-nav-btn')).toHaveText('Checklist');
  await expect(page.locator('#checklist-nav-btn')).toHaveAttribute('href', '#/checklist');
  await expect(page.locator('#mobile-nav-checklist')).toHaveAttribute('href', '#/checklist');
});

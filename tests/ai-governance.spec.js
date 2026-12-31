// @ts-check
const { test, expect } = require('@playwright/test');

// AI Governance round: public page, mobile link row and shield, menu
// exclusivity. Runs as a guest — the governance page must work signed-out
// and must not call Supabase.

async function dismissOnboarding(page) {
  const dismiss = page.locator('#onboarding-dismiss');
  if (await dismiss.isVisible().catch(() => false)) {
    await dismiss.click();
    await expect(page.locator('#onboarding-hint')).toBeHidden();
  }
}

async function boot(page, path = '/#/home') {
  await page.goto(path);
  await expect(page.locator('#settings-toggle')).toBeVisible();
  await dismissOnboarding(page);
}

async function revealWorkspace(page) {
  await dismissOnboarding(page);
  const item = page.locator('.library-item-main').first();
  if (await item.isVisible().catch(() => false)) await item.click();
}

async function openSection(page, mode) {
  // Mobile: student links sit in the row, governance behind the
  // shield. Desktop tabs are hidden on mobile, so never fall
  // through to a .seg-btn click there.
  if (await page.locator('#mobile-nav').isVisible().catch(() => false)) {
    if (mode === 'audit' || mode === 'review') {
      await page.locator('#mobile-nav-shield').click();
      await expect(page.locator('#mobile-nav-menu')).toBeVisible();
    }
    await page.locator(`#mobile-nav .mobile-nav-item[data-mode="${mode}"]`).click();
  } else {
    await page.locator(`.seg-btn[data-mode="${mode}"]`).click();
  }
}

async function expectActiveSection(page, mode) {
  if (await page.locator('#mobile-nav').isVisible().catch(() => false)) {
    await expect(page.locator(`#mobile-nav .mobile-nav-item[data-mode="${mode}"]`))
      .toHaveClass(/active/);
    if (mode === 'audit' || mode === 'review') {
      await expect(page.locator('#mobile-nav-shield')).toHaveClass(/active/);
    }
  } else {
    await expect(page.locator(`.seg-btn[data-mode="${mode}"]`)).toHaveClass(/active/);
  }
}

test.describe('Governance page (guest)', () => {
  test('renders audit controls signed-out', async ({ page }) => {
    await boot(page);
    await openSection(page, 'governance');
    const ws = page.locator('#governance-workspace');
    await expect(ws).toBeVisible();
    await expect(ws).toContainText('Controls CEAREV enforces');
    await expect(ws).toContainText('Approval evidence');
    await expect(ws).toContainText('Cryptographic integrity verification');
    await expect(ws).toContainText('One-click audit verification');
    await expect(ws.locator('.gov-pill.is-live')).toHaveCount(3);
    await expect(ws.locator('.gov-pill.is-dev')).toHaveCount(2);
  });
});

test.describe('Mobile link row and shield', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('tabs hide, row shows Home, Verify, Governance, no shield for guests, governance opens from row', async ({ page }) => {
    await boot(page);
    await expect(page.locator('#seg-toggle')).toBeHidden();
    const row = page.locator('.mobile-nav-row .mobile-nav-item:visible');
    await expect(row).toHaveText(['Home', 'Verify', 'Governance']);
    await expect(page.locator('.mobile-nav-row .mobile-nav-item[data-mode="home"]'))
      .toHaveClass(/active/);
    await expect(page.locator('#mobile-nav-menu')).toBeHidden();
    await expect(page.locator('#mobile-nav-shield')).toBeHidden();
    await row.filter({ hasText: 'Governance' }).click();
    await expect(page.locator('#governance-workspace')).toBeVisible();
  });
});


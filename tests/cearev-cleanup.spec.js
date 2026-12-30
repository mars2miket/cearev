// @ts-check
const { test, expect } = require('@playwright/test');

// CEAREV cleanup regression: the new CEAREV database has no Vault
// Recall study tables or deck-review RPCs. Sign-in must not show the
// syncing/delayed banner, the guest merge prompt, or Review entry.
// Supabase is fully mocked; nothing writes to a live database.

test.use({ serviceWorkers: 'block' });

const USER = {
  id: '00000000-0000-4000-8000-000000000101',
  email: 'cleanup-test@example.com',
  aud: 'authenticated',
  role: 'authenticated',
};

test('missing study tables: no sync banner, no merge prompt, Review hidden', async ({ page }) => {
  await page.addInitScript((user) => {
    localStorage.setItem('vault-recall:supabase-auth', JSON.stringify({
      access_token: 'test-token', refresh_token: 'test-refresh',
      token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, user,
    }));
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
    // Guest deck on this device: must not trigger a merge prompt.
    localStorage.setItem('vault-recall:lists', JSON.stringify({
      'Guest Deck': 'Term one\tDefinition one',
    }));
    localStorage.setItem('vault-recall:activeList', JSON.stringify('Guest Deck'));
  }, USER);

  await page.route('**/auth/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(USER),
  }));
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ first_name: 'Test', last_name: 'User', avatar_url: null }),
  }));
  await page.route('**/rest/v1/user_consents*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify([{ policy_version: '2026-12.5' }]),
  }));
  // Study tables do not exist in the CEAREV project.
  await page.route('**/rest/v1/decks*', (route) => route.fulfill({
    status: 404, contentType: 'application/json',
    body: JSON.stringify({
      code: 'PGRST205',
      message: "Could not find the table 'public.decks' in the schema cache",
    }),
  }));
  // Deck-review RPCs do not exist either.
  await page.route('**/rest/v1/rpc/*', (route) => route.fulfill({
    status: 404, contentType: 'application/json',
    body: JSON.stringify({
      code: 'PGRST202',
      message: 'Could not find the function public.list_assigned_deck_review_requests in the schema cache',
    }),
  }));
  await page.route('**/rest/v1/audit_access*', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]',
  }));

  await page.goto('/#/home');
  // Let hydration and the badge check settle.
  await page.waitForTimeout(1500);

  await expect(page.locator('#cloud-sync-banner')).toBeHidden();
  await expect(page.locator('body')).not.toContainText('Sync is delayed');
  await expect(page.locator('body')).not.toContainText('Syncing your data');
  await expect(page.locator('body'))
    .not.toContainText('Decks and notes from before you signed in');
  await expect(page.locator('#pending-review-badge')).toBeHidden();
  await expect(page.locator('#mobile-nav-review')).toBeHidden();
});

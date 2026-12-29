// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// 2026-12-23 backlog bundle: folder persistence across sign-out,
// Home on mobile, move-to-folder order,
// set-password eye, privacy email full policy body.
test.use({ serviceWorkers: 'block' });

async function seed(page) {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:activeList', JSON.stringify('Alpha Deck'));
    localStorage.setItem('vault-recall:lists', JSON.stringify({
      'Alpha Deck': 'Hola\tHello',
      'Beta Deck': 'Gracias\tThanks',
    }));
    localStorage.setItem('vault-recall:rows', JSON.stringify([{ a: 'Hola', b: 'Hello' }]));
    localStorage.setItem('vault-recall:notes', JSON.stringify({
      '__DEFAULT_NOTE__': 'Click Play to hear your notes read aloud.',
      'First Note': 'note body one',
    }));
  });
}

async function seedFolders(page) {
  await page.waitForFunction(() => window.libraryOrg);
  await page.evaluate(() => {
    window.libraryOrg.save({
      folders: [
        { id: 'f-vr', kind: 'deck', name: 'VR', parent_id: null },
        { id: 'f-ai', kind: 'deck', name: 'AI', parent_id: null },
        { id: 'f-job', kind: 'deck', name: 'Jobbing', parent_id: null },
      ],
      tags: [],
      decks: { 'Alpha Deck': { folder_id: 'f-ai', tags: [], is_favorite: false, archived_at: null } },
      notes: {},
    });
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
}




test('set-password screen has a working show-password eye', async ({ page }) => {
  await seed(page);
  await page.route('**/auth/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify(route.request().url().includes('/user')
      ? { id: '00000000-0000-4000-8000-000000000101', email: 'a@example.com', aud: 'authenticated', role: 'authenticated' }
      : { access_token: 'eyJhbGciOiAibm9uZSIsICJ0eXAiOiAiSldUIn0.eyJzdWIiOiAiMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMTAxIiwgImV4cCI6IDQxMDI0NDQ4MDAsICJhdWQiOiAiYXV0aGVudGljYXRlZCIsICJyb2xlIjogImF1dGhlbnRpY2F0ZWQifQ.test', refresh_token: 'test', token_type: 'bearer', expires_in: 3600,
          user: { id: '00000000-0000-4000-8000-000000000101', email: 'a@example.com' } }),
  }));
  await page.goto('/#access_token=eyJhbGciOiAibm9uZSIsICJ0eXAiOiAiSldUIn0.eyJzdWIiOiAiMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMTAxIiwgImV4cCI6IDQxMDI0NDQ4MDAsICJhdWQiOiAiYXV0aGVudGljYXRlZCIsICJyb2xlIjogImF1dGhlbnRpY2F0ZWQifQ.test&refresh_token=test&type=invite');
  const input = page.locator('#set-password-input');
  await expect(input).toBeVisible();
  await input.fill('secret-password');
  await expect(input).toHaveAttribute('type', 'password');
  await page.locator('#set-password-eye').click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(page.locator('#set-password-eye')).toHaveAttribute('aria-label', 'Hide password');
  await page.locator('#set-password-eye').click();
  await expect(input).toHaveAttribute('type', 'password');
});

test('privacy email function embeds the full policy, not only a link', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..',
    'supabase/functions/notify-privacy-policy/index.ts'), 'utf8');
  expect(src).toContain('POLICY_TEXT');
  expect(src).toContain('1. Information We Collect and Store');
  expect(src).toContain('8. Changes to This Policy');
  expect(src).toContain('Full Privacy Policy');
  expect(src).toContain('Read it online');
});

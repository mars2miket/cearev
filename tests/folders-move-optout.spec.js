// @ts-check
const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

async function seedLibrary(page) {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:activeList', JSON.stringify('Deck One'));
    localStorage.setItem('vault-recall:lists', JSON.stringify({
      'Deck One': 'Term\tDefinition',
    }));
    localStorage.setItem('vault-recall:rows', JSON.stringify([{ a: 'Term', b: 'Definition' }]));
  });
  await page.goto('/#/home');
  await page.waitForFunction(() => window.libraryOrg && document.querySelector('#library-select-mode'));
  await page.evaluate(() => {
    window.libraryOrg.save({
      folders: [{ id: 'folder-1', kind: 'deck', name: 'Study', parent_id: null }],
      tags: [],
      decks: { 'Deck One': { folder_id: 'folder-1', tags: [], is_favorite: false, archived_at: null } },
      notes: {},
    });
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
}



test('AI quiz feedback opt-out toggle is in Settings, disabled for guests (item 51)', async ({ page }) => {
  await seedLibrary(page);
  const toggle = page.locator('#ai-feedback-optout');
  await expect(toggle).toHaveCount(1);
  await expect(toggle).toBeDisabled();
  await expect(page.locator('#settings-modal')).toContainText('AI quiz feedback');
});

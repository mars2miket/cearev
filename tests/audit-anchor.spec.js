import { test, expect } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// publish-anchor.mjs is ESM. A static import here gets transpiled to
// require(), which cannot load an .mjs file, so load it dynamically.
let anchorHash;
let appendAnchor;
let verifyAnchor;

const entry = {
  date: '2026-12-28',
  record_count: 16,
  chain_head_hash: 'abc123',
  key_id: 'vault-recall-audit-2026-12',
};

test.beforeAll(async () => {
  const scriptUrl = pathToFileURL(
    path.join(__dirname, '..', 'scripts', 'publish-anchor.mjs'),
  ).href;
  ({ anchorHash, appendAnchor, verifyAnchor } = await import(scriptUrl));
  entry.anchor_hash = anchorHash(entry);
});

test('anchor verifies against matching manifest and fails on tamper', () => {
  expect(verifyAnchor(entry, { record_count: 16, chain_head_hash: 'abc123' })).toBe(true);
  expect(verifyAnchor(entry, { record_count: 15, chain_head_hash: 'abc123' })).toBe(false);
  expect(verifyAnchor(entry, { record_count: 16, chain_head_hash: 'changed' })).toBe(false);
});

test('appendAnchor adds once per date', () => {
  const first = appendAnchor({ anchors: [] }, entry);
  expect(first.added).toBe(true);
  const second = appendAnchor(first.doc, entry);
  expect(second.added).toBe(false);
  expect(second.doc.anchors).toHaveLength(1);
});

test('anchors page lists published hashes with download link', async ({ page }) => {
  await page.route('**/anchors.json', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ anchors: [entry] }),
  }));
  await page.goto('/anchors.html');
  await expect(page.getByText('2026-12-28')).toBeVisible();
  await expect(page.getByText(entry.anchor_hash)).toBeVisible();
  await expect(page.locator('#anchors-download'))
    .toHaveAttribute('href', /raw\.githubusercontent\.com\/mars2miket\/cearev\/main\/anchors\.json/);
});

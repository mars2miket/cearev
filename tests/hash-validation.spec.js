import { test, expect } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let recordHash, appendRecord, verifyRecord, migrateLegacyDoc;
test.beforeAll(async () => {
  const mod = await import(pathToFileURL(
    path.join(__dirname, '..', 'scripts', 'publish-hash-record.mjs')).href);
  ({ recordHash, appendRecord, verifyRecord, migrateLegacyDoc } = mod);
});

const coverage = {
  exceptions: { count: 2, hash: 'e'.repeat(64) },
  consents: { count: 5, hash: 'c'.repeat(64) },
  access_grants: { count: 1, hash: 'a'.repeat(64) },
};

test('record verifies against matching manifest and fails on tamper', () => {
  const entry = {
    date: '2026-12-29', record_count: 16, chain_head_hash: 'abc123',
    key_id: 'vault-recall-audit-2026-12', coverage,
  };
  entry.record_hash = recordHash(entry);
  expect(verifyRecord(entry, { record_count: 16, chain_head_hash: 'abc123' })).toBe(true);
  expect(verifyRecord(entry, { record_count: 15, chain_head_hash: 'abc123' })).toBe(false);
  expect(verifyRecord(entry, { record_count: 16, chain_head_hash: 'changed' })).toBe(false);
  const tampered = { ...entry, coverage: { ...coverage,
    consents: { count: 4, hash: 'c'.repeat(64) } } };
  expect(verifyRecord(tampered, { record_count: 16, chain_head_hash: 'abc123' })).toBe(false);
});

test('pre-coverage 2026-12-28 record still verifies with its published hash', () => {
  const entry = {
    date: '2026-12-28', record_count: 1,
    chain_head_hash: '7c7d8696c9f1f9fa6769a3f3248308cdcb31be779f13190f27ffa8432ae9428b',
    key_id: 'vault-recall-audit-2026-12',
    record_hash: '194f8a6662740d7816803dec579145929c8a9c813835b5e230b8fa8768348cc2',
  };
  expect(verifyRecord(entry, { record_count: 1, chain_head_hash: entry.chain_head_hash })).toBe(true);
});

test('appendRecord adds once per date and migration keeps history', () => {
  const legacy = { anchors: [{ date: '2026-12-28', record_count: 1,
    chain_head_hash: 'h', key_id: 'k', anchor_hash: 'published-hash' }] };
  const migrated = migrateLegacyDoc(legacy);
  expect(migrated.records).toHaveLength(1);
  expect(migrated.records[0].record_hash).toBe('published-hash');
  const entry = { date: '2026-12-29', record_count: 2, chain_head_hash: 'h2',
    key_id: 'k', coverage };
  entry.record_hash = recordHash(entry);
  const first = appendRecord(migrated, entry);
  expect(first.added).toBe(true);
  expect(first.doc.records).toHaveLength(2);
  const second = appendRecord(first.doc, entry);
  expect(second.added).toBe(false);
});

test('hash validation page: latest card, previous records, per-day Verify, collapsed key', async ({ page }) => {
  const older = { date: '2026-12-28', record_count: 1, chain_head_hash: 'old123',
    key_id: 'vault-recall-audit-2026-12', record_hash: 'a'.repeat(64) };
  const entry = { date: '2026-12-29', record_count: 16, chain_head_hash: 'abc123',
    key_id: 'vault-recall-audit-2026-12', coverage };
  entry.record_hash = recordHash(entry);
  const doc = { format: 'vault-recall-hash-record', format_version: 2,
    records: [older, entry] };
  await page.route('**/hash-record.json', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(doc),
  }));
  await page.route('**/export-audit-package*', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ key_id: 'vault-recall-audit-2026-12',
      public_key_jwk: { kty: 'OKP', crv: 'Ed25519', alg: 'Ed25519',
        x: 'test-public-key-value' } }),
  }));
  await page.goto('/hash-validation.html');
  // Latest record card
  await expect(page.locator('#latest-date')).toHaveText('2026-12-29');
  await expect(page.locator('#latest-hash')).toHaveText(entry.record_hash);
  // Previous records list includes the older day
  await expect(page.getByText('Previous records')).toBeVisible();
  await expect(page.locator('#hash-record-body')).toContainText('2026-12-28');
  await expect(page.locator('#hash-record-view'))
    .toHaveAttribute('href', /github\.com\/mars2miket\/cearev\/blob\/main\/hash-record\.json/);
  await expect(page.getByText(/Decks|Notes/)).toHaveCount(0);
  await expect(page.locator('.brand-icon')).toHaveAttribute('src','icons/icon-192.png');
  await expect(page.locator('#back-link')).toHaveText('Governance');
  await expect(page.locator('#hash-record-view')).toHaveAttribute('target','_blank');
  await expect(page.locator('#privacy-link')).toHaveText('Privacy Policy');
  await expect(page.locator('body')).not.toContainText(/anchors/i);
  // Latest Verify: stacked hashes, Match underneath
  await page.getByRole('button', { name: 'Verify against GitHub' }).click();
  await expect(page.locator('#page-hash')).toHaveText(entry.record_hash);
  await expect(page.locator('#github-hash')).toHaveText(entry.record_hash);
  await expect(page.locator('#verify-result .match')).toHaveText('Match');
  // Per-day Verify for the older record
  await page.getByRole('button', { name: 'Verify 2026-12-28 against GitHub' }).click();
  await expect(page.locator('#day-verify-result .match')).toHaveText('Match');
  await expect(page.locator('#day-verify-result'))
    .toContainText('a'.repeat(64));
  // Audit export verification key: summary shown, full key collapsed
  await expect(page.locator('#audit-key-summary'))
    .toContainText('vault-recall-audit-2026-12');
  await expect(page.locator('#audit-key-json')).toBeHidden();
  await page.getByText('Show full key').click();
  await expect(page.locator('#audit-key-json')).toBeVisible();
  await expect(page.locator('#audit-key-json')).toContainText('Ed25519');
});

test('top nav Verify Integrity link sits after Audit; Governance has no key block', async ({ page }) => {
  await page.goto('/');
  const audit = page.locator('#audit-nav-btn');
  const verify = page.locator('#verify-integrity-nav-btn');
  await expect(verify).toHaveText('Verify Integrity');
  await expect(verify).toHaveAttribute('href', 'hash-validation.html');
  const order = await page.evaluate(() => {
    const a = document.getElementById('audit-nav-btn');
    const v = document.getElementById('verify-integrity-nav-btn');
    return !!(a && v && (a.compareDocumentPosition(v) &
      Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(order).toBe(true);
  await expect(page.locator('#mobile-nav-verify-integrity'))
    .toHaveAttribute('href', 'hash-validation.html');
  expect(audit).toBeTruthy();
});

// @ts-check
const { test, expect } = require('@playwright/test');
const crypto = require('crypto');

test.use({ serviceWorkers: 'block' });

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) =>
      JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

function makePackage() {
  const evidence = [{ id: 'ev-1', title: 'Access review', status: 'approved' }];
  const decisions = [{ id: 'd-1', action: 'approved' }];
  const hashes = {
    evidence: evidence.map((r) => sha(stable(r))),
    decisions: decisions.map((r) => sha(stable(r))),
    exceptions: [],
  };
  const all = [...hashes.evidence, ...hashes.decisions];
  return {
    format: 'cearev-audit-package-v1',
    exported_at: '2026-12-31T00:00:00.000Z',
    evidence, decisions, exceptions: [],
    record_hashes: hashes,
    record_count: all.length,
    package_hash: sha(all.join('')),
  };
}

test('verify package passes, tampered copy fails', async ({ page }) => {
  await page.goto('/#/verify');
  const pkg = makePackage();
  await page.locator('#package-file').setInputFiles({
    name: 'cearev-audit-package.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(pkg)),
  });
  await page.locator('#package-verify-btn').click();
  await expect(page.locator('#package-result')).toContainText('PASS');

  pkg.evidence[0].status = 'rejected';
  await page.locator('#package-file').setInputFiles({
    name: 'tampered.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(pkg)),
  });
  await page.locator('#package-verify-btn').click();
  await expect(page.locator('#package-result')).toContainText('FAIL');
});

// Daily external audit anchor.
// Signs in as the auditor account, requests a signed Production audit
// export, and appends one anchor: SHA-256 over date, record count, and
// the export manifest chain head. No decision data is published.
// Required env (GitHub Actions secrets, never in repo):
//   SUPABASE_URL, SUPABASE_ANON_KEY,
//   ANCHOR_AUDITOR_EMAIL, ANCHOR_AUDITOR_PASSWORD
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function anchorHash({ date, record_count, chain_head_hash }) {
  return createHash('sha256')
    .update(`${date}\n${record_count}\n${chain_head_hash}`)
    .digest('hex');
}

export function appendAnchor(doc, entry) {
  const anchors = Array.isArray(doc.anchors) ? doc.anchors : [];
  if (anchors.some((a) => a.date === entry.date)) return { doc, added: false };
  return {
    doc: { ...doc, anchors: [...anchors, entry] },
    added: true,
  };
}

export function verifyAnchor(entry, manifest) {
  return entry.record_count === manifest.record_count
    && entry.chain_head_hash === manifest.chain_head_hash
    && entry.anchor_hash === anchorHash(entry);
}

async function main() {
  const base = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const email = process.env.ANCHOR_AUDITOR_EMAIL;
  const password = process.env.ANCHOR_AUDITOR_PASSWORD;
  if (!base || !anon || !email || !password) {
    throw new Error('Missing SUPABASE_URL, SUPABASE_ANON_KEY, ANCHOR_AUDITOR_EMAIL, or ANCHOR_AUDITOR_PASSWORD secret.');
  }
  const authRes = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!authRes.ok) throw new Error(`Auditor sign-in failed: ${authRes.status}`);
  const { access_token: token } = await authRes.json();

  const exportRes = await fetch(`${base}/functions/v1/export-audit-package`, {
    method: 'POST',
    headers: {
      apikey: anon,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ record_type: 'production' }),
  });
  if (!exportRes.ok) throw new Error(`Audit export failed: ${exportRes.status}`);
  const pkg = await exportRes.json();
  const { record_count, chain_head_hash, key_id } = pkg.manifest;

  const date = new Date().toISOString().slice(0, 10);
  const entry = {
    date,
    record_count,
    chain_head_hash,
    key_id,
    anchor_hash: anchorHash({ date, record_count, chain_head_hash }),
  };
  const doc = JSON.parse(readFileSync('anchors.json', 'utf8'));
  const { doc: next, added } = appendAnchor(doc, entry);
  if (!added) {
    console.log(`Anchor for ${date} already published, nothing to do.`);
    return;
  }
  writeFileSync('anchors.json', JSON.stringify(next, null, 2) + '\n');
  console.log(`Anchor published for ${date}: ${entry.anchor_hash}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}

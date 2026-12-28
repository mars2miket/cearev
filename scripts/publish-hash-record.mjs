// Daily hash anchoring for cryptographic integrity verification.
// Signs in as the auditor account, requests the signed Production audit
// export (decision log, which also records exception and access-grant
// actions), fetches exception-register, user-consent, and access-grant
// fingerprints from the get_hash_validation_fingerprints RPC, and
// appends one record to hash-record.json: SHA-256 over date, record
// count, export chain head, and the coverage fingerprints. No record
// data is published, only hashes and counts.
// Required env (GitHub Actions secrets, never in repo). Secret names
// keep their original ANCHOR_ prefix so existing secrets keep working:
//   SUPABASE_URL, SUPABASE_ANON_KEY,
//   ANCHOR_AUDITOR_EMAIL, ANCHOR_AUDITOR_PASSWORD
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function recordHash({ date, record_count, chain_head_hash, coverage }) {
  // Records published before coverage existed (2026-12-28) hash the
  // original three lines, so their published hash still verifies.
  const lines = [`${date}`, `${record_count}`, `${chain_head_hash}`];
  if (coverage) lines.push(JSON.stringify(coverage));
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

export function appendRecord(doc, entry) {
  const records = Array.isArray(doc.records) ? doc.records : [];
  if (records.some((r) => r.date === entry.date)) return { doc, added: false };
  return { doc: { ...doc, records: [...records, entry] }, added: true };
}

export function verifyRecord(entry, manifest) {
  return entry.record_count === manifest.record_count
    && entry.chain_head_hash === manifest.chain_head_hash
    && entry.record_hash === recordHash(entry);
}

// One-time migration: carry every previously published record over
// unchanged (same date, count, chain head, key id, and hash value;
// only the field name changes) so no published history is lost.
export function migrateLegacyDoc(doc) {
  if (Array.isArray(doc.records)) return doc;
  const records = (Array.isArray(doc.anchors) ? doc.anchors : []).map((a) => ({
    date: a.date,
    record_count: a.record_count,
    chain_head_hash: a.chain_head_hash,
    key_id: a.key_id,
    record_hash: a.anchor_hash,
  }));
  return { format: 'vault-recall-hash-record', format_version: 2, records };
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

  // Exceptions, consents, and access grants live outside the decision
  // log export, so their fingerprints come from the RPC in
  // sql/hash-validation-fingerprints.sql. Fail loudly rather than
  // publish a record that silently covers less than it claims.
  const fpRes = await fetch(`${base}/rest/v1/rpc/get_hash_validation_fingerprints`, {
    method: 'POST',
    headers: {
      apikey: anon,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: '{}',
  });
  if (!fpRes.ok) {
    throw new Error(`Coverage fingerprints failed: ${fpRes.status}. ` +
      'Run sql/hash-validation-fingerprints.sql in Supabase first.');
  }
  const coverage = await fpRes.json();

  const date = new Date().toISOString().slice(0, 10);
  const entry = {
    date,
    record_count,
    chain_head_hash,
    key_id,
    coverage,
    record_hash: recordHash({ date, record_count, chain_head_hash, coverage }),
  };
  const source = existsSync('hash-record.json') ? 'hash-record.json' : 'anchors.json';
  const doc = migrateLegacyDoc(JSON.parse(readFileSync(source, 'utf8')));
  const { doc: next, added } = appendRecord(doc, entry);
  if (!added) {
    console.log(`Hash record for ${date} already published, nothing to do.`);
    return;
  }
  writeFileSync('hash-record.json', JSON.stringify(next, null, 2) + '\n');
  console.log(`Hash record published for ${date}: ${entry.record_hash}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}

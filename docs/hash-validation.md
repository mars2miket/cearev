# Hash Validation — Cryptographic Integrity Verification

Once a day, a scheduled job signs in as the auditor account, requests
the signed Production audit export, and appends one record to
`hash-record.json` in this public repository: the date, the decision
record count, the export chain head hash, the signing key id, coverage
fingerprints for the exception register, user consents, and access
grants, and a SHA-256 record hash over those values. This daily hash
anchoring is the tamper evidence. No record data is published, only
hashes and counts.

`hash-validation.html` is the standalone public page. Its Verify
button fetches the hash record from GitHub and shows the hash on the
page, the hash on GitHub underneath it, and Match or Does not match
below both. The Governance page links to it.

## Coverage, stated plainly

- Decision log: covered by the signed export chain head. Exception
  and access-grant actions are also recorded in the decision log.
- Exception register, user consents, access grants: covered by the
  fingerprints from `get_hash_validation_fingerprints`
  (`sql/hash-validation-fingerprints.sql`, run once in Supabase).
  Each fingerprint is SHA-256 over every row of the table, so
  altering or deleting a row changes it.
- The 2026-12-28 record predates coverage fingerprints and covers the
  decision log only. Its hash value is unchanged by the rename.

## Trust limits, stated plainly

- The hash record proves covered data has not changed since the
  record date. It does not prove the data was correct before then.
- Branch protection on `main` blocks force pushes and deletions, so
  published records cannot be quietly replaced. Do not require a pull
  request, or the daily job cannot push.
- The daily job itself records an `audit_exported` decision, so the
  record count grows by at least one each day.

## Migration from the previous names

`anchors.json` became `hash-record.json`, `anchors.html` became
`hash-validation.html`, and the publish script, workflow, docs, and
spec were renamed to match. The bundled `hash-record.json` already
carries the 2026-12-28 record with its original hash value; the
publish script also migrates a legacy file automatically if the new
one is missing. Delete the old files listed in the bundle manifest
after unzipping. GitHub secret names keep their `ANCHOR_` prefix so
the existing secrets keep working.

## Setup

1. Run `sql/hash-validation-fingerprints.sql` once in Supabase.
2. Unzip the bundle into the repo root, keeping paths, then delete
   the old files named in the manifest.
3. Run the "Publish hash record" workflow once by hand and confirm a
   new commit appends today's record.
4. Open `hash-validation.html` on the published site and click Verify
   against GitHub. Expect Match.

The scheduled run is daily at 06:17 UTC.

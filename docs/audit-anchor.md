# External Audit Anchor

Once a day, a scheduled job signs in as the auditor account, requests
the signed Production audit export, and appends one anchor to
`anchors.json` in this public repository: the date, the record count,
the export chain head hash, the signing key id, and a SHA-256 anchor
hash over those values. No decision data is published.

An auditor downloads `anchors.json` from the Anchors page or the raw
repository link, then checks that a fresh export still hashes to the
published anchor for that date. If records were changed or deleted
after publication, the chain head changes and verification fails.

## Trust limits, stated plainly

- The anchor proves the log has not changed since the anchor date.
  It does not prove the log was correct before that date.
- The repository owner could force-push rewritten history. Turn on
  branch protection for `main` (block force pushes) so published
  anchors cannot be quietly replaced. A trusted timestamp authority
  is the stronger step later.
- The daily job itself records an `audit_exported` decision, so the
  record count grows by at least one each day.

## Setup, one step at a time

1. Copy these files into the repo, keeping paths.
2. In the repo on GitHub, open Settings, then Secrets and
   variables, then Actions. Add four repository secrets:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ANCHOR_AUDITOR_EMAIL`, and
   `ANCHOR_AUDITOR_PASSWORD`. The email and password belong to an
   account with the auditor or admin role. Never put values in chat
   or in the repo.
3. Turn on branch protection for `main`: require a pull request or
   at minimum block force pushes and deletions.
4. Open Actions, choose "Publish audit anchor", and run it once by
   hand. Confirm a new commit appends today's anchor.
5. Open `anchors.html` on the published site and confirm the date,
   record count, and hash appear, and the download button fetches
   the file from GitHub.

Until step 4 succeeds, nothing here is proven live. The scheduled
run is daily at 06:17 UTC.

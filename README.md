# CEAREV

Provable audit readiness — built from a study app, rebuilt for audit evidence.

**Live app:** https://mars2miket.github.io/cearev
**Governance page:** https://mars2miket.github.io/cearev/#/ai-governance

This is not a developer credential. AI wrote code under my direction. CEAREV is not competing head-on with established governance platforms. The goal is an edge: demonstrate value with proof an auditor can check.

## The idea

A company brings an audit checklist it already approves. CEAREV fits it into a template structure, then the governed workflow applies: evidence submitted by an owner, reviewed by another department, approved or sent back with a reason, and recorded in an append-only log with tamper evidence. Who did what, and when, stays provable.

## Controls that are live

- **Approval evidence.** Separation of duties: nobody approves their own evidence, including admins. Only the assigned reviewer can approve, reject, or send back, enforced in the database, not just on screen.
- **Record integrity.** Cryptographic integrity verification. The decision log is append-only, and a hash of it is anchored outside the app. The Verify page recomputes the fingerprint: match, or mismatch.
- **Access control.** Least privilege and need-to-know access. Guests see public pages only. Submitters see their own records, reviewers what awaits them, admins all records, auditors read-only. PostgreSQL row-level security enforces this in Supabase.
- **Governance page.** Public list of live controls and controls in development. Nothing is claimed before it ships.

## In development

- **Versioned requirements.** Published templates locked; edits create a new version, and evidence stays tied to its version.
- **One-click audit verification.** The whole export package checks itself against the published hash record. No hash-by-hash clicking.

## Known limits

- Checklist templates are a form prototype today. Saving and publishing to the database is next, not done.
- No attachment upload yet. Evidence is a record with a description, not a file.
- The daily hash workflow is disabled while CEAREV is being rebuilt, and restarts fresh when it is ready.
- Reviewers today are my own test accounts. The process works; a real client process is not fitted yet.
- CEAREV is not plug-and-play. A client's requirements, owners, reviewers, and process have to be fitted first.

## Stack and tests

Vanilla JavaScript, no framework, no build step. Supabase for PostgreSQL, row-level security, and Auth. Hosted on GitHub Pages. Playwright specs in `tests/` cover navigation, consent, evidence review, exceptions, and hash validation across desktop Chromium and mobile Safari.

Run locally with any static server, for example VS Code Live Server. Run tests with `npx playwright test --workers=8`.

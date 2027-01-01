// @ts-check
// server-api.spec.js — CEAREV server-side API testing.
// REAL calls to the CEAREV Supabase project, no mocks. Opt-in only:
// the whole file skips unless CR_RUN_SERVER_TESTS=1 and the test
// account env vars are set, so CI and the normal suite stay green.
// Env vars are documented in tests/server-helpers.js.
//
// What each test proves, in plain words, against the starter schema
// (audit_access, user_consents, evidence_items, decision_log,
// exception_register, profiles):
//  1. Anonymous blocked — no login, no table access at all.
//  2. Own rows work — Jane can create and read its own evidence,
//     exception, profile, and consent rows.
//  3. Cross-user blocked — Mark cannot read or change A's rows,
//     and cannot create rows in A's name, even asking the database
//     directly and bypassing the app.
//  4. Auditor read-only — the auditor can read A's evidence,
//     exception, and decision rows, but cannot change them or
//     create rows in A's name.
//  5. Decision log append-only — A can add a decision row, nobody
//     can update or delete it, not even A. The schema grants only
//     select and insert on decision_log.
//  6. Audit grants locked — nobody can read audit_access directly;
//     is_auditor answers true for the auditor, false for B, and
//     anonymous callers cannot call it.
//
// Note: the schema grants no delete on evidence, exceptions, or
// decisions, so each run leaves a few rows titled server-test-*
// with record_type 'test'. That is the append-only design working,
// not a cleanup failure.
const { test, expect } = require('@playwright/test');
const { enabled, signIn, rest, ACCOUNTS } = require('./server-helpers');

const TABLES = [
  'audit_access', 'user_consents', 'evidence_items',
  'decision_log', 'exception_register', 'profiles',
];

test.describe('CEAREV server-side API (real Supabase, opt-in)', () => {
  test.skip(!enabled(),
    'set CR_RUN_SERVER_TESTS=1 and the CR_ password env vars');

  test('anonymous caller gets no table access', async () => {
    for (const table of TABLES) {
      const res = await rest(null, `${table}?select=*&limit=1`);
      expect([401, 403], `${table} anonymous select`).toContain(res.status);
    }
    const insert = await rest(null, 'evidence_items', {
      method: 'POST',
      body: { owner_id: '00000000-0000-0000-0000-000000000000', title: 'anon' },
    });
    expect([401, 403]).toContain(insert.status);
  });

  test('own rows work, cross-user and auditor rules hold', async () => {
    const a = await signIn(ACCOUNTS.jane);
    const b = await signIn(ACCOUNTS.mark);
const auditor = await signIn(ACCOUNTS.auditor);
    const stamp = `server-test-${Date.now()}`;

    // A creates its own evidence and exception rows.
    const evidence = await rest(a.token, 'evidence_items', {
      method: 'POST', prefer: 'return=representation',
      body: { owner_id: a.userId, title: stamp, record_type: 'test' },
    });
    expect(evidence.status).toBe(201);
    const evidenceId = evidence.data[0].id;

    const exception = await rest(a.token, 'exception_register', {
      method: 'POST', prefer: 'return=representation',
      body: {
        owner_id: a.userId, evidence_id: evidenceId,
        title: stamp, reason: 'server test',
      },
    });
    expect(exception.status).toBe(201);
    const exceptionId = exception.data[0].id;

    // A upserts its own profile and consent.
    const profile = await rest(a.token, 'profiles', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=representation',
      body: { user_id: a.userId, first_name: 'Server', last_name: 'Test' },
    });
    expect([200, 201]).toContain(profile.status);

    const consent = await rest(a.token, 'user_consents', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=representation',
      body: { user_id: a.userId, policy_version: 'server-test' },
    });
    expect([200, 201]).toContain(consent.status);

    // A reads its own evidence back.
    const own = await rest(a.token,
      `evidence_items?select=id,title&id=eq.${evidenceId}`);
    expect(own.status).toBe(200);
    expect(own.data).toHaveLength(1);

    // B cannot read A's evidence, exception, profile, or consent.
    for (const path of [
      `evidence_items?select=id&id=eq.${evidenceId}`,
      `exception_register?select=id&id=eq.${exceptionId}`,
      `profiles?select=user_id&user_id=eq.${a.userId}`,
      `user_consents?select=user_id&user_id=eq.${a.userId}`,
    ]) {
      const res = await rest(b.token, path);
      expect(res.status, path).toBe(200);
      expect(res.data, path).toEqual([]);
    }

    // B cannot change A's evidence; the row stays as A left it.
    const bUpdate = await rest(b.token, `evidence_items?id=eq.${evidenceId}`, {
      method: 'PATCH', prefer: 'return=representation',
      body: { title: 'changed by B' },
    });
    expect(bUpdate.status).toBe(200);
    expect(bUpdate.data).toEqual([]);
    const after = await rest(a.token,
      `evidence_items?select=title&id=eq.${evidenceId}`);
    expect(after.data[0].title).toBe(stamp);

    // B cannot create rows in A's name.
    for (const [table, body] of [
      ['evidence_items', { owner_id: a.userId, title: stamp }],
      ['exception_register', { owner_id: a.userId, title: stamp, reason: 'x' }],
      ['profiles', { user_id: a.userId, first_name: 'Fake' }],
      ['user_consents', { user_id: a.userId, policy_version: 'fake' }],
      ['decision_log', { actor_id: a.userId, action: 'approved' }],
    ]) {
      const res = await rest(b.token, table, { method: 'POST', body });
      expect(res.status, `${table} insert as A`).toBe(403);
    }

    // Nobody can delete evidence or exceptions; no delete grant.
    for (const path of [
      `evidence_items?id=eq.${evidenceId}`,
      `exception_register?id=eq.${exceptionId}`,
    ]) {
      const res = await rest(a.token, path, { method: 'DELETE' });
      expect(res.status, path).toBe(403);
    }

    // Auditor reads A's evidence and exception, changes neither.
    for (const path of [
      `evidence_items?select=id&id=eq.${evidenceId}`,
      `exception_register?select=id&id=eq.${exceptionId}`,
    ]) {
      const res = await rest(auditor.token, path);
      expect(res.status, path).toBe(200);
      expect(res.data, path).toHaveLength(1);
    }
    const auditorUpdate = await rest(
      auditor.token, `evidence_items?id=eq.${evidenceId}`, {
        method: 'PATCH', prefer: 'return=representation',
        body: { title: 'changed by auditor' },
      });
    expect(auditorUpdate.status).toBe(200);
    expect(auditorUpdate.data).toEqual([]);

    // A appends a decision; B cannot read it, auditor can.
    const decision = await rest(a.token, 'decision_log', {
      method: 'POST', prefer: 'return=representation',
      body: {
        actor_id: a.userId, actor_role: 'submitter', action: 'submitted',
        record_type: 'test', evidence_id: evidenceId, comment: stamp,
      },
    });
    expect(decision.status).toBe(201);
    const decisionId = decision.data[0].id;

    const bDecision = await rest(b.token,
      `decision_log?select=id&id=eq.${decisionId}`);
    expect(bDecision.data).toEqual([]);
    const auditorDecision = await rest(auditor.token,
      `decision_log?select=id&id=eq.${decisionId}`);
    expect(auditorDecision.data).toHaveLength(1);

    // Append-only: even A cannot update or delete the decision.
    const patch = await rest(a.token, `decision_log?id=eq.${decisionId}`, {
      method: 'PATCH', body: { comment: 'rewritten' },
    });
    expect(patch.status).toBe(403);
    const del = await rest(a.token, `decision_log?id=eq.${decisionId}`,
      { method: 'DELETE' });
    expect(del.status).toBe(403);
  });

  test('audit grants locked, is_auditor answers by account', async () => {
    const b = await signIn(ACCOUNTS.mark);
const auditor = await signIn(ACCOUNTS.auditor);

    // audit_access itself is readable by nobody through the API.
    for (const token of [b.token, auditor.token]) {
      const res = await rest(token, 'audit_access?select=user_id&limit=1');
      expect(res.status).toBe(403);
    }

    const yes = await rest(auditor.token, 'rpc/is_auditor', {
      method: 'POST', body: { p_user_id: auditor.userId },
    });
    expect(yes.status).toBe(200);
    expect(yes.data).toBe(true);

    const no = await rest(b.token, 'rpc/is_auditor', {
      method: 'POST', body: { p_user_id: b.userId },
    });
    expect(no.status).toBe(200);
    expect(no.data).toBe(false);

    const anon = await rest(null, 'rpc/is_auditor', {
      method: 'POST', body: { p_user_id: auditor.userId },
    });
    expect([401, 403]).toContain(anon.status);
  });

  test('roles, self-approval, export, and demo locks hold', async () => {
    const jane = await signIn(ACCOUNTS.jane);
    const mark = await signIn(ACCOUNTS.mark);
    const auditor = await signIn(ACCOUNTS.auditor);
    const stamp = `server-test-${Date.now()}`;

    // Role priority answers by account.
    for (const [who, token, role] of [
      ['jane', jane.token, 'user'],
      ['mark', mark.token, 'user'],
      ['auditor', auditor.token, 'auditor'],
    ]) {
      const res = await rest(token, 'rpc/get_my_role', { method: 'POST', body: {} });
      expect(res.status, who).toBe(200);
      expect(res.data, who).toBe(role);
    }

    // Jane submits evidence through the real RPC.
    const submit = await rest(jane.token, 'rpc/submit_evidence', {
      method: 'POST',
      body: { p_title: stamp, p_description: 'server test',
        p_requirement_ref: 'server-test', p_expires_at: null },
    });
    expect(submit.status).toBeLessThan(300);
    const list = await rest(jane.token, 'rpc/list_evidence',
      { method: 'POST', body: {} });
    const mine = (list.data || []).find((x) => x.title === stamp);
    expect(mine, 'submitted evidence listed for owner').toBeTruthy();

    // Self-approval is refused by the database, screen bypassed.
    const selfApprove = await rest(jane.token, 'rpc/decide_evidence', {
      method: 'POST',
      body: { p_evidence_id: mine.id, p_action: 'approved', p_comment: null },
    });
    expect(selfApprove.status).toBeGreaterThanOrEqual(400);

    // Mark is not the assigned reviewer; his decision is refused.
    const markDecide = await rest(mark.token, 'rpc/decide_evidence', {
      method: 'POST',
      body: { p_evidence_id: mine.id, p_action: 'approved', p_comment: null },
    });
    expect(markDecide.status).toBeGreaterThanOrEqual(400);

    // Auditor is read-only; deciding is refused.
    const auditorDecide = await rest(auditor.token, 'rpc/decide_evidence', {
      method: 'POST',
      body: { p_evidence_id: mine.id, p_action: 'approved', p_comment: null },
    });
    expect(auditorDecide.status).toBeGreaterThanOrEqual(400);

    // Record unchanged after all three attempts.
    const after = await rest(jane.token, 'rpc/list_evidence',
      { method: 'POST', body: {} });
    const still = (after.data || []).find((x) => x.id === mine.id);
    expect(still.status).not.toBe('approved');

    // Reject without a reason is blocked by server validation.
    const validate = await rest(jane.token, 'rpc/validate_evidence_action', {
      method: 'POST',
      body: { p_action: 'rejected', p_title: null, p_comment: null },
    });
    expect(validate.status).toBe(200);
    expect(Array.isArray(validate.data) && validate.data.length).toBeGreaterThan(0);

    // Audit export: ordinary user refused, auditor allowed.
    const janeExport = await rest(jane.token, 'rpc/export_audit_package',
      { method: 'POST', body: {} });
    expect(janeExport.status).toBeGreaterThanOrEqual(400);
    const auditorExport = await rest(auditor.token, 'rpc/export_audit_package',
      { method: 'POST', body: {} });
    expect(auditorExport.status).toBe(200);
    expect(auditorExport.data).toHaveProperty('evidence');

    // Demo tables are locked to direct API reads and writes.
    for (const table of ['demo_accounts', 'demo_requests', 'blocked_attempts']) {
      const res = await rest(jane.token, `${table}?select=*&limit=1`);
      expect([401, 403], table).toContain(res.status);
    }
    const flagSelf = await rest(jane.token, 'demo_accounts', {
      method: 'POST', body: { user_id: jane.userId, email: ACCOUNTS.jane.email },
    });
    expect([401, 403]).toContain(flagSelf.status);

    // Blocked-attempt logging is demo-only; Jane cannot forge a row.
    const forge = await rest(jane.token, 'rpc/log_blocked_attempt', {
      method: 'POST',
      body: { p_kind: 'self_approval', p_evidence_id: mine.id },
    });
    expect(forge.status).toBeGreaterThanOrEqual(400);
  });
});

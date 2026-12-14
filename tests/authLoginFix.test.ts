import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAdminSecretInput,
  extractAndCleanCode,
  isAnonymousAuthRestrictedError,
  formatAuthInitFailureMessage,
  ensureStudentAuthSession,
} from '../src/utils/authHelpers.ts';

test('normalizeAdminSecretInput preserves full admin secrets without truncation', () => {
  assert.equal(normalizeAdminSecretInput('  clipzone-admin-2026  '), 'CLIPZONE-ADMIN-2026');
  assert.equal(normalizeAdminSecretInput('“CLIP-ADMIN-999”'), 'CLIP-ADMIN-999');
  assert.equal(normalizeAdminSecretInput('my — secret – key'), 'MY-SECRET-KEY');
});

test('extractAndCleanCode never truncates CLIPZONE or multi-segment secrets', () => {
  assert.equal(extractAndCleanCode('CLIPZONE-ADMIN-2026'), 'CLIPZONE-ADMIN-2026');
  assert.equal(extractAndCleanCode('CLIP-ADMIN-2026'), 'CLIP-ADMIN-2026');
  assert.equal(extractAndCleanCode('subject-secret-1'), 'SUBJECT-SECRET-1');
});

test('extractAndCleanCode still normalizes student CLIP and sub-admin SUB codes', () => {
  assert.equal(extractAndCleanCode('Your code is clip 849201!'), 'CLIP-849201');
  assert.equal(extractAndCleanCode('CLIP123456'), 'CLIP-123456');
  assert.equal(extractAndCleanCode('clip-ab12cd'), 'CLIP-AB12CD');
  assert.equal(extractAndCleanCode('sub rijal12'), 'SUB-RIJAL12');
  assert.equal(extractAndCleanCode('SUB-MYCOURSE-1'), 'SUB-MYCOURSE-1');
  assert.equal(extractAndCleanCode('SUB998877'), 'SUB-998877');
});

test('isAnonymousAuthRestrictedError detects Firebase ADMIN_ONLY_OPERATION', () => {
  assert.equal(
    isAnonymousAuthRestrictedError({ code: 'auth/admin-restricted-operation', message: 'Firebase: Error' }),
    true
  );
  assert.equal(
    isAnonymousAuthRestrictedError(new Error('HTTP 400 ADMIN_ONLY_OPERATION')),
    true
  );
  assert.equal(isAnonymousAuthRestrictedError(new Error('network timeout')), false);

  const adminMsg = formatAuthInitFailureMessage(
    { code: 'auth/admin-restricted-operation' },
    { needsAdminSetup: true, context: 'admin' }
  );
  assert.match(adminMsg, /Google Admin/i);
  assert.match(adminMsg, /Anonymous Sign-In/i);

  const studentMsg = formatAuthInitFailureMessage({ code: 'auth/admin-restricted-operation' });
  assert.match(studentMsg, /Continue with Google/i);
  assert.doesNotMatch(studentMsg, /Admin Login/i);
});

test('ensureStudentAuthSession uses /api/auth/guest-token when Anonymous Auth is disabled', async () => {
  const fakeUser = { uid: 'stu_abc123' } as any;
  const mockAuth = { currentUser: null } as any;

  const result = await ensureStudentAuthSession({
    auth: mockAuth,
    signInAnonymouslyFn: async () => {
      const err: any = new Error('ADMIN_ONLY_OPERATION');
      err.code = 'auth/admin-restricted-operation';
      throw err;
    },
    signInWithCustomTokenFn: async (_a, token) => {
      assert.equal(token, 'custom_tok_123');
      return { user: fakeUser } as any;
    },
    deviceId: 'dev_1',
    fetchFn: (async () =>
      new Response(JSON.stringify({ ok: true, customToken: 'custom_tok_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as any,
  });

  assert.equal(result.ok, true);
  assert.equal(result.user?.uid, 'stu_abc123');
});

test('ensureStudentAuthSession reports anonymousRestricted when both Anonymous Auth and Admin SDK are unavailable', async () => {
  const mockAuth = { currentUser: null } as any;

  const result = await ensureStudentAuthSession({
    auth: mockAuth,
    signInAnonymouslyFn: async () => {
      const err: any = new Error('ADMIN_ONLY_OPERATION');
      err.code = 'auth/admin-restricted-operation';
      throw err;
    },
    signInWithCustomTokenFn: async () => {
      throw new Error('should not be called');
    },
    deviceId: 'dev_1',
    fetchFn: (async () =>
      new Response(JSON.stringify({ ok: false, code: 'SERVER_CONFIG_REQUIRED' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })) as any,
  });

  assert.equal(result.ok, false);
  assert.equal(result.anonymousRestricted, true);
});

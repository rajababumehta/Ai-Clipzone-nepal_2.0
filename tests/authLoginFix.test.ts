import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeAdminSecretInput,
  extractAndCleanCode,
  isAnonymousAuthRestrictedError,
  isUnauthorizedDomainError,
  formatAuthInitFailureMessage,
  formatGoogleSignInErrorMessage,
  ensureStudentAuthSession,
  ENTER_COURSE_CODE_MESSAGE,
  resolveStudentGoogleAuthAction,
} from '../src/utils/authHelpers.ts';
import { parseActivationCodesHeader } from '../server/authAndEnrollment.ts';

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

test('formatGoogleSignInErrorMessage formats auth/unauthorized-domain with exact hostname guidance', () => {
  assert.equal(
    isUnauthorizedDomainError({ code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' }),
    true
  );
  assert.equal(isUnauthorizedDomainError(new Error('network error')), false);

  const formatted = formatGoogleSignInErrorMessage(
    { code: 'auth/unauthorized-domain' },
    'hamrolms.vercel.app'
  );
  assert.equal(formatted.isUnauthorizedDomain, true);
  assert.equal(formatted.type, 'error');
  assert.match(formatted.message, /hamrolms\.vercel\.app/);
  assert.match(formatted.message, /Authorized domains/i);

  const cancelled = formatGoogleSignInErrorMessage({ code: 'auth/popup-closed-by-user' });
  assert.equal(cancelled.isUnauthorizedDomain, false);
  assert.equal(cancelled.type, 'info');
});

test('resolveStudentGoogleAuthAction claims & merges code when student enters a course code', () => {
  const res = resolveStudentGoogleAuthAction({
    enteredCodeRaw: 'clip 998877',
    restoredActiveCourseIds: [],
  });
  assert.deepEqual(res, { action: 'claim_and_login', code: 'CLIP-998877' });
});

test('resolveStudentGoogleAuthAction restores returning student courses via Gmail when code is left blank', () => {
  const res = resolveStudentGoogleAuthAction({
    enteredCodeRaw: '   ',
    restoredActiveCourseIds: ['course-1', 'course-2'],
  });
  assert.deepEqual(res, {
    action: 'restore_returning_login',
    restoredCourseIds: ['course-1', 'course-2'],
  });
});

test('resolveStudentGoogleAuthAction blocks new user without a course code with exact prompt', () => {
  const res = resolveStudentGoogleAuthAction({
    enteredCodeRaw: '',
    restoredActiveCourseIds: [],
  });
  assert.deepEqual(res, {
    action: 'reject_missing_code',
    message: ENTER_COURSE_CODE_MESSAGE,
  });
  assert.equal(ENTER_COURSE_CODE_MESSAGE, 'Please enter your course code to continue.');
});

test('parseActivationCodesHeader parses CSV, JSON array strings, array headers, and body fields with deduplication', () => {
  assert.deepEqual(
    parseActivationCodesHeader({ headers: { 'x-activation-codes': 'clip-xhzuu3, CLIP-ABC123 ,clip-xhzuu3' } }),
    ['CLIP-XHZUU3', 'CLIP-ABC123']
  );
  assert.deepEqual(
    parseActivationCodesHeader({ headers: { 'x-activation-codes': '["clip-111", "CLIP-222"]' } }),
    ['CLIP-111', 'CLIP-222']
  );
  assert.deepEqual(
    parseActivationCodesHeader({
      headers: { 'x-activation-codes': ['clip-a', 'clip-b,clip-c'] },
      body: { activationCodes: ['clip-b', 'clip-d'], activationCode: 'clip-e' },
    }),
    ['CLIP-A', 'CLIP-B', 'CLIP-C', 'CLIP-D', 'CLIP-E']
  );
});

test('Client auth flow contains zero signInAnonymously calls and sends CSV x-activation-codes', () => {
  const appSource = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf-8');
  const enrollSource = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CourseEnrollPage.tsx'), 'utf-8');
  assert.equal(appSource.includes('signInAnonymously'), false);
  assert.equal(enrollSource.includes('signInAnonymously'), false);
  assert.match(appSource, /headers\['x-activation-codes'\]\s*=\s*activeCodes\.join\(', '\)|headers\['x-activation-codes'\]\s*=\s*activeCodes\.join\(','\)/);
  assert.doesNotMatch(appSource, /headers\['x-activation-codes'\]\s*=\s*JSON\.stringify/);
});


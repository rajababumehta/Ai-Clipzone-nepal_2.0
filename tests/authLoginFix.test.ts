import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatFirebaseAuthError,
  getSubAdminPublicProfileId,
  isFirebaseUserAdmin,
  isVerifiedGoogleUser,
  resolveGoogleCourseLoginDecision,
  toSubAdminPublicProfile,
} from '../src/utils/authHelpers.ts';

test('isFirebaseUserAdmin allows only verified allowlisted main admin emails', () => {
  assert.equal(
    isFirebaseUserAdmin({
      uid: 'uid-admin-1',
      email: 'ai.clipzone.edu@gmail.com',
      emailVerified: true,
      isAnonymous: false,
    }),
    true
  );
  assert.equal(
    isFirebaseUserAdmin({
      uid: 'uid-admin-2',
      email: 'RAJABABUM426@GMAIL.COM',
      emailVerified: true,
      isAnonymous: false,
    }),
    true
  );

  // Rejects unverified, anonymous, and admin* prefix spoofs
  assert.equal(
    isFirebaseUserAdmin({
      uid: 'uid-spoof',
      email: 'ai.clipzone.edu@gmail.com',
      emailVerified: false,
      isAnonymous: false,
    }),
    false
  );
  assert.equal(
    isFirebaseUserAdmin({
      uid: 'uid-anon',
      email: 'ai.clipzone.edu@gmail.com',
      emailVerified: true,
      isAnonymous: true,
    }),
    false
  );
  assert.equal(
    isFirebaseUserAdmin({
      uid: 'uid-prefix',
      email: 'admin123@gmail.com',
      emailVerified: true,
      isAnonymous: false,
    }),
    false
  );
});

test('isVerifiedGoogleUser rejects anonymous, unverified, and local_ fallback users', () => {
  assert.equal(
    isVerifiedGoogleUser({ uid: 'google-123', emailVerified: true, isAnonymous: false }),
    true
  );
  assert.equal(
    isVerifiedGoogleUser({ uid: 'anon-123', emailVerified: false, isAnonymous: true }),
    false
  );
  assert.equal(
    isVerifiedGoogleUser({ uid: 'local_abc', emailVerified: true, isAnonymous: false }),
    false
  );
  assert.equal(isVerifiedGoogleUser(null), false);
});

test('resolveGoogleCourseLoginDecision handles new, returning, coded, and admin flows', () => {
  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      enteredCode: ' clip-xyz123 ',
      isMainAdminUser: false,
      existingLinkedActiveCourseCount: 0,
    }),
    { action: 'claim_and_merge_code', code: 'CLIP-XYZ123' }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      enteredCode: '',
      isMainAdminUser: false,
      existingLinkedActiveCourseCount: 2,
    }),
    { action: 'login_existing_gmail_courses', activeCount: 2 }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      enteredCode: '',
      isMainAdminUser: true,
      existingLinkedActiveCourseCount: 0,
    }),
    { action: 'main_admin_login' }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      enteredCode: '',
      isMainAdminUser: false,
      existingLinkedActiveCourseCount: 0,
    }),
    {
      action: 'reject_new_user_no_code',
      message: 'Please enter your course code to continue',
    }
  );
});

test('formatFirebaseAuthError clearly reports auth/unauthorized-domain with hostname', () => {
  const formatted = formatFirebaseAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'example.run.app'
  );
  assert.equal(formatted.isUnauthorizedDomain, true);
  assert.equal(formatted.isCancelled, false);
  assert.match(formatted.message, /example\.run\.app/);
  assert.match(formatted.message, /Authorized domains/);

  const cancelled = formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(cancelled.isCancelled, true);
});

test('toSubAdminPublicProfile produces deterministic profileId without leaking secret SUB-* code', () => {
  const account = {
    id: 'SUB-SECRET99',
    code: 'SUB-SECRET99',
    name: 'Instructor Ram',
    courseId: 'ai-masterclass',
    courseTitle: 'AI Masterclass',
    status: 'active' as const,
    createdAt: 1700000000000,
    activeUid: 'uid-sub-1',
  };

  const profileId = getSubAdminPublicProfileId(account);
  assert.match(profileId, /^subprof_[a-z0-9]+$/);
  assert.equal(profileId, getSubAdminPublicProfileId('SUB-SECRET99'));

  const profile = toSubAdminPublicProfile(account);
  assert.equal(profile.id, profileId);
  assert.equal((profile as any).code, undefined);
  assert.equal(JSON.stringify(profile).includes('SUB-SECRET99'), false);
});

test('codebase contains zero signInAnonymously calls', () => {
  const root = process.cwd();
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  for (const file of [...walk(path.join(root, 'src')), ...walk(path.join(root, 'server'))]) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('signInAnonymously'),
      false,
      `Found forbidden signInAnonymously in ${file}`
    );
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { User } from 'firebase/auth';
import {
  isMainAdminEmail,
  isVerifiedGoogleUser,
  isFirebaseUserAdmin,
  getSubAdminPublicProfileId,
  toSubAdminPublicProfile,
  formatFirebaseAuthError,
  resolveGoogleCourseLoginDecision,
} from '../src/utils/authHelpers.ts';

function mockFirebaseUser(overrides: Partial<User>): User {
  return {
    uid: 'user_123',
    email: 'student@gmail.com',
    emailVerified: true,
    isAnonymous: false,
    ...overrides,
  } as User;
}

test('isMainAdminEmail accepts exact allowlisted Main Admin emails only', () => {
  assert.equal(isMainAdminEmail('ai.clipzone.edu@gmail.com'), true);
  assert.equal(isMainAdminEmail('  RAJABABUM426@GMAIL.COM  '), true);
  assert.equal(isMainAdminEmail('admin@evil.com'), false);
  assert.equal(isMainAdminEmail('admin123@gmail.com'), false);
  assert.equal(isMainAdminEmail(''), false);
  assert.equal(isMainAdminEmail(null), false);
});

test('isVerifiedGoogleUser & isFirebaseUserAdmin reject anonymous or unverified accounts', () => {
  const anon = mockFirebaseUser({ isAnonymous: true, emailVerified: false, email: null });
  const unverifiedAdmin = mockFirebaseUser({
    email: 'ai.clipzone.edu@gmail.com',
    emailVerified: false,
    isAnonymous: false,
  });
  const verifiedStudent = mockFirebaseUser({
    email: 'student@gmail.com',
    emailVerified: true,
    isAnonymous: false,
  });
  const verifiedAdmin = mockFirebaseUser({
    email: 'ai.clipzone.edu@gmail.com',
    emailVerified: true,
    isAnonymous: false,
  });

  assert.equal(isVerifiedGoogleUser(anon), false);
  assert.equal(isVerifiedGoogleUser(unverifiedAdmin), false);
  assert.equal(isVerifiedGoogleUser(verifiedStudent), true);
  assert.equal(isFirebaseUserAdmin(unverifiedAdmin), false);
  assert.equal(isFirebaseUserAdmin(verifiedStudent), false);
  assert.equal(isFirebaseUserAdmin(verifiedAdmin), true);
});

test('getSubAdminPublicProfileId generates opaque subprof_* IDs without exposing SUB-* secrets', () => {
  const secretCode = 'SUB-79XK9P';
  const profileId = getSubAdminPublicProfileId(secretCode);
  assert.equal(profileId.startsWith('subprof_'), true);
  assert.equal(profileId.includes('SUB-'), false);
  assert.equal(profileId.includes('79XK9P'), false);
  assert.equal(getSubAdminPublicProfileId(secretCode), profileId);

  const pubProfile = toSubAdminPublicProfile({
    id: secretCode,
    code: secretCode,
    name: 'Mentor Ram',
    courseId: 'course-1',
    courseTitle: 'AI Masterclass',
    status: 'active',
    createdAt: 1000,
    activeUid: 'sub_uid_1',
  });
  assert.equal(pubProfile.id, profileId);
  assert.equal('code' in (pubProfile as unknown as Record<string, unknown>), false);
});

test('formatFirebaseAuthError clearly formats unauthorized-domain and ADMIN_ONLY_OPERATION errors', () => {
  const domainErr = { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' };
  const domainMsg = formatFirebaseAuthError(domainErr);
  assert.match(domainMsg, /Authorized domains/i);

  const anonErr = { code: 'auth/admin-restricted-operation', message: 'ADMIN_ONLY_OPERATION' };
  const anonMsg = formatFirebaseAuthError(anonErr);
  assert.match(anonMsg, /Continue with Google/i);

  const popupErr = { code: 'auth/popup-closed-by-user' };
  assert.match(formatFirebaseAuthError(popupErr), /popup was closed/i);
});

test('resolveGoogleCourseLoginDecision handles new course claim, forgotten code restore, and empty new-user rejection', () => {
  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      rawCourseCode: ' clip-ab12cd ',
      linkedActiveKeyCount: 0,
      isMainAdmin: false,
    }),
    { action: 'claim_code', code: 'CLIP-AB12CD' }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      rawCourseCode: '',
      linkedActiveKeyCount: 2,
      isMainAdmin: false,
    }),
    { action: 'restore_linked_courses' }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      rawCourseCode: '',
      linkedActiveKeyCount: 0,
      isMainAdmin: true,
    }),
    { action: 'admin_bypass' }
  );

  assert.deepEqual(
    resolveGoogleCourseLoginDecision({
      rawCourseCode: '   ',
      linkedActiveKeyCount: 0,
      isMainAdmin: false,
    }),
    {
      action: 'require_course_code',
      message: 'Please enter your course code to continue',
    }
  );
});

test('client source contains zero signInAnonymously calls or legacy Add course triggers', () => {
  const filesToScan = [
    'src/App.tsx',
    'src/components/CourseEnrollPage.tsx',
    'src/components/AskChatModal.tsx',
    'src/components/AdminAskTab.tsx',
  ];

  for (const relPath of filesToScan) {
    const content = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
    assert.equal(content.includes('signInAnonymously'), false, `${relPath} must not call signInAnonymously`);
    assert.equal(content.includes('+ Add course'), false, `${relPath} must not render + Add course`);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeCourseCode,
  validateCourseCodeInput,
  getOrCreateCourseStudentUid,
  getSubAdminPublicProfileId,
  toSubAdminPublicProfile,
  formatFirebaseAuthError,
  formatGoogleSignInErrorMessage,
} from '../src/utils/authHelpers.ts';

test('normalizeCourseCode extracts clean CLIP-*, SUB-*, or FREE-* codes and trims whitespace', () => {
  assert.equal(normalizeCourseCode('  clip-xhzuu3  '), 'CLIP-XHZUU3');
  assert.equal(normalizeCourseCode('Code: sub-79xk9p!!'), 'SUB-79XK9P');
  assert.equal(normalizeCourseCode('free-ai-masterclass'), 'FREE-AI-MASTERCLASS');
  assert.equal(normalizeCourseCode('  mycode_123  '), 'MYCODE_123');
  assert.equal(normalizeCourseCode('   '), '');
  assert.equal(normalizeCourseCode(null), '');
});

test('validateCourseCodeInput rejects empty codes and returns normalized code on valid input', () => {
  assert.deepEqual(validateCourseCodeInput(''), {
    ok: false,
    message: 'Please enter your course code to continue',
  });
  assert.deepEqual(validateCourseCodeInput('   '), {
    ok: false,
    message: 'Please enter your course code to continue',
  });
  assert.deepEqual(validateCourseCodeInput(' clip-ab12cd '), {
    ok: true,
    code: 'CLIP-AB12CD',
  });
});

test('getOrCreateCourseStudentUid derives deterministic stu_<code_lower> UIDs or preserves claimed UID', () => {
  assert.equal(getOrCreateCourseStudentUid('CLIP-XHZUU3', 'stu_existing_123'), 'stu_existing_123');
  assert.equal(getOrCreateCourseStudentUid('CLIP-XHZUU3'), 'stu_clip-xhzuu3');
  assert.notEqual(getOrCreateCourseStudentUid(undefined), 'local_student');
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

test('formatFirebaseAuthError and formatGoogleSignInErrorMessage format network and auth errors', () => {
  const domainErr = { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' };
  assert.match(formatFirebaseAuthError(domainErr), /Authorized domains/i);

  const netErr = { code: 'auth/network-request-failed' };
  assert.match(formatFirebaseAuthError(netErr), /Network error/i);

  const fallbackMsg = formatGoogleSignInErrorMessage(new Error('Invalid code'), 'Fallback message');
  assert.equal(fallbackMsg, 'Fallback message');
});

test('client source enforces Course-Code-Only login with zero Google popup or anonymous auth calls', () => {
  const filesToScan = [
    'src/App.tsx',
    'src/components/CourseEnrollPage.tsx',
    'src/components/AskChatModal.tsx',
    'src/components/AdminAskTab.tsx',
    'src/components/AdminDashboardModal.tsx',
  ];

  for (const relPath of filesToScan) {
    const content = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
    assert.equal(content.includes('signInAnonymously'), false, `${relPath} must not call signInAnonymously`);
    assert.equal(content.includes('signInWithPopup'), false, `${relPath} must not call signInWithPopup`);
    assert.equal(content.includes('Continue with Google'), false, `${relPath} must not render Continue with Google`);
  }
});

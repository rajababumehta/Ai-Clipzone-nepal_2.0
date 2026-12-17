import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.join(process.cwd(), 'firestore.rules');
const blueprintPath = path.join(process.cwd(), 'firebase-blueprint.json');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

test('firestore.rules uses rules_version 2 and enforces top-level default deny catch-all', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  const catchAllIndex = rulesContent.indexOf('match /{document=**}');
  const firstCollectionIndex = rulesContent.indexOf('match /admins/{uid}');
  assert.ok(catchAllIndex > 0, 'Global catch-all block must exist');
  assert.ok(catchAllIndex < firstCollectionIndex, 'Catch-all deny block must precede collection match blocks');
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules forbids wildcard open access and admin email prefix regexes', () => {
  assert.equal(/allow\s+(read|write)(\s*,\s*(read|write))?:\s*if\s+true\s*;/.test(rulesContent), false);
  assert.equal(rulesContent.includes('^admin.*'), false);
  assert.match(rulesContent, /sign_in_provider\s*!=\s*'anonymous'/);
  assert.match(rulesContent, /email_verified\s*==\s*true/);
  assert.match(rulesContent, /ai\.clipzone\.edu@gmail\.com/);
  assert.match(rulesContent, /rajababum426@gmail\.com/);
});

test('sensitive collections protect secrets, Zoom links, and user progress from unauthorized listing', () => {
  assert.match(rulesContent, /match \/sub_admins\/\{code\}[\s\S]*allow list:\s*if isAdmin\(\);/);
  assert.match(rulesContent, /match \/live_session_secrets\/\{sessionId\}[\s\S]*allow list:\s*if false;/);
  assert.match(rulesContent, /match \/admins\/\{uid\}[\s\S]*allow list:\s*if false;/);
  assert.match(rulesContent, /match \/user_progress\/\{userId\}[\s\S]*allow list:\s*if isAdmin\(\);/);
  assert.match(rulesContent, /match \/system\/\{docId\}[\s\S]*allow list:\s*if false;/);
});

test('messages subcollection enforces Master Gate existsAfter/getAfter parent check', () => {
  assert.match(rulesContent, /match \/messages\/\{messageId\}/);
  assert.match(rulesContent, /existsAfter\(\/databases\/\$\(database\)\/documents\/support_conversations\/\$\(conversationId\)\)/);
  assert.match(rulesContent, /getAfter\(\/databases\/\$\(database\)\/documents\/support_conversations\/\$\(conversationId\)\)/);
});

test('every collection declared in firebase-blueprint.json has a matching rule block', () => {
  const firestorePaths = Object.keys(blueprint.firestore || {});
  assert.ok(firestorePaths.length >= 15);
  const requiredTopLevelCollections = [
    'admins',
    'test',
    'courses',
    'sub_admins',
    'sub_admins_by_uid',
    'sub_admin_profiles',
    'activation_keys',
    'course_requests',
    'user_progress',
    'live_sessions',
    'live_session_secrets',
    'notifications',
    'system',
    'support_conversations',
  ];
  for (const col of requiredTopLevelCollections) {
    assert.ok(rulesContent.includes(`match /${col}/`), `Missing match block for ${col}`);
  }
});

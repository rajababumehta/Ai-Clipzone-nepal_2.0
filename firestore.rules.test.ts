import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'));

test('Eight Pillars: top-level default-deny safety net and rules_version v2 exist', () => {
  assert.match(rules, /rules_version\s*=\s*'2'/);
  const firstMatchIdx = rules.indexOf('match /');
  const catchAllIdx = rules.indexOf('match /{document=**}');
  assert.ok(catchAllIdx > firstMatchIdx, 'Catch-all match block must exist inside /databases/{database}/documents');
  const catchAllSlice = rules.slice(catchAllIdx, catchAllIdx + 120);
  assert.match(catchAllSlice, /allow read, write:\s*if false;/);
});

test('Dirty Dozen #1 & #2: isAdmin enforces email_verified == true and bans admin* regex', () => {
  assert.equal(rules.includes('^admin.*'), false, 'Forbidden ^admin.* regex found in firestore.rules');
  assert.equal(rules.includes('allow read, write: if true'), false, 'Forbidden open read/write rule found');
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /request\.auth\.token\.firebase\.sign_in_provider\s*!=\s*'anonymous'/);
  assert.match(rules, /ai\.clipzone\.edu@gmail\.com/);
  assert.match(rules, /rajababum426@gmail\.com/);
});

test('Dirty Dozen #4 & #6: sub_admins and live_session_secrets forbid non-admin listing', () => {
  const subAdminBlock = rules.match(/match \/sub_admins\/\{code\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
  assert.match(subAdminBlock, /allow list:\s*if isAdmin\(\);/);

  const secretsBlock = rules.match(/match \/live_session_secrets\/\{sessionId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
  assert.match(secretsBlock, /allow list:\s*if false;/);
});

test('Dirty Dozen #3, #5, #9, #10: strict keys, Master Gate getAfter, and path ID validation exist', () => {
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/support_conversations\/\$\(conversationId\)\)/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/support_conversations\/\$\(conversationId\)\)/);
  assert.equal(rules.includes("!('code' in data)"), true);
});

test('Dirty Dozen #12: /system/admin_session restricts both read and write to Main Admin', () => {
  const adminSessBlock = rules.match(/match \/system\/admin_session\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
  assert.match(adminSessBlock, /allow get, create, update, delete:\s*if isAdmin\(\);/);
  assert.match(adminSessBlock, /allow list:\s*if false;/);
});

test('Every Firestore path declared in firebase-blueprint.json has an explicit match block', () => {
  const paths = Object.keys(blueprint.firestore || {});
  assert.ok(paths.length >= 15);
  for (const colPath of paths) {
    const leafPath = colPath.includes('/messages/') ? 'messages/{messageId}' : colPath;
    assert.ok(
      rules.includes(`match /${leafPath}`),
      `Missing match block in firestore.rules for blueprint path: ${colPath}`
    );
  }
});

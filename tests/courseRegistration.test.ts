import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  formatRegistrationCloseDate,
  isCourseRegistrationClosed,
  parseRegistrationCloseTimestamp,
} from '../src/utils/courseRegistration';

test('empty or invalid registrationCloseDate keeps registration open', () => {
  assert.equal(parseRegistrationCloseTimestamp(''), null);
  assert.equal(parseRegistrationCloseTimestamp(undefined), null);
  assert.equal(parseRegistrationCloseTimestamp('2026-02-31'), null);
  assert.equal(isCourseRegistrationClosed(''), false);
  assert.equal(isCourseRegistrationClosed(undefined), false);
  assert.equal(isCourseRegistrationClosed('not-a-date'), false);
});

test('date-only close date stays open until end of that day and closes immediately after', () => {
  const endOfDay = new Date(2026, 11, 20, 23, 59, 59, 999).getTime();
  assert.equal(parseRegistrationCloseTimestamp('2026-12-20'), endOfDay);
  assert.equal(isCourseRegistrationClosed('2026-12-20', endOfDay), false);
  assert.equal(isCourseRegistrationClosed('2026-12-20', endOfDay + 1), true);
  assert.equal(formatRegistrationCloseDate('2026-12-20'), '20 Dec 2026');
});

test('CourseEnrollPage renders only Registration Closed state with no QR payment when closed', () => {
  const source = fs.readFileSync('src/components/CourseEnrollPage.tsx', 'utf8');
  assert.match(source, /isCourseRegistrationClosed\(course\.registrationCloseDate\)/);
  assert.match(source, /!isRegistrationClosed && !isFreeCourse && !paymentConfig\.qrImageUrl/);
  assert.match(source, /Registration Closed/);
  assert.match(source, /Back to Courses/);
});

test('firestore.rules allows optional registrationCloseDate on courses', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /'registrationCloseDate'/);
  assert.match(rules, /data\.registrationCloseDate is string && data\.registrationCloseDate\.size\(\) <= 40/);
});

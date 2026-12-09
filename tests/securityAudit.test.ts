import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import vercelHandler from '../server/vercelApp.ts';
import { createSignedAdminToken, createSignedSubAdminToken, sanitizeHttpUrl } from '../server/liveCrypto.ts';
import {
  buildPublicInstructors,
  resolveCourseInstructor,
  resolveExplicitCourseInstructor,
} from '../src/data/instructors.ts';
import { deriveSubAdminProfileId, subAdminHasCourse, toPublicSubAdmins } from '../src/utils/subAdminCourses.ts';

let server: http.Server;
let baseUrl = '';

const dataDir = path.join(process.cwd(), 'data');
const trackedFiles = [
  path.join(dataDir, 'site-snapshot.json'),
  path.join(dataDir, 'private-subadmins.json'),
  path.join(dataDir, 'private-course-contents.json'),
  path.join(dataDir, 'private-live-secrets.json'),
];
const originalContents = new Map<string, string | null>();

function postJson(urlPath: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

before(async () => {
  for (const filePath of trackedFiles) {
    originalContents.set(filePath, fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null);
  }
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  fs.writeFileSync(
    path.join(dataDir, 'site-snapshot.json'),
    JSON.stringify({
      courses: [
        {
          id: 'test-paid-course',
          title: 'Test Paid Course',
          price: 'Rs. 999',
          amount: 999,
          isFree: false,
          message: 'Test course',
          learn: ['Security'],
          image: 'https://example.com/thumb.jpg',
          videos: [{ title: 'Paid Lesson 1', duration: '10:00' }],
          pdfs: [{ title: 'Paid Notes 1', fileSize: '1 MB' }],
        },
      ],
      subAdmins: [],
      updatedAt: Date.now(),
    }),
    'utf-8'
  );

  fs.writeFileSync(
    path.join(dataDir, 'private-course-contents.json'),
    JSON.stringify({
      'test-paid-course': {
        courseId: 'test-paid-course',
        videos: [
          {
            title: 'Paid Lesson 1',
            duration: '10:00',
            videoUrl: 'https://cdn.example.com/private/lesson1.mp4',
          },
        ],
        pdfs: [
          {
            title: 'Paid Notes 1',
            url: 'https://cdn.example.com/private/notes1.pdf',
            fileSize: '1 MB',
          },
        ],
        updatedAt: Date.now(),
      },
    }),
    'utf-8'
  );

  fs.writeFileSync(
    path.join(dataDir, 'private-subadmins.json'),
    JSON.stringify([
      {
        id: 'SUBTEST1',
        code: 'SUBTEST1',
        name: 'Test Instructor',
        courseId: 'test-paid-course',
        courseIds: ['test-paid-course'],
        status: 'active',
        updatedAt: Date.now(),
      },
      {
        id: 'SUBDIS1',
        code: 'SUBDIS1',
        name: 'Disabled Instructor',
        courseId: 'test-paid-course',
        courseIds: ['test-paid-course'],
        status: 'disabled',
        updatedAt: Date.now(),
      },
      {
        id: 'SUBOTHER1',
        code: 'SUBOTHER1',
        name: 'Other Instructor',
        courseId: 'other-course',
        courseIds: ['other-course'],
        status: 'active',
        updatedAt: Date.now(),
      },
    ]),
    'utf-8'
  );

  await new Promise<void>((resolve) => {
    server = http.createServer((req, res) => vercelHandler(req, res));
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  for (const [filePath, prev] of originalContents.entries()) {
    if (prev === null) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } else {
      fs.writeFileSync(filePath, prev, 'utf-8');
    }
  }
});

test('Zero hardcoded admin secrets or password hashes in client or server source', () => {
  const filesToCheck = [
    path.join(process.cwd(), 'src', 'App.tsx'),
    path.join(process.cwd(), 'server', 'coreApiRoutes.ts'),
    path.join(process.cwd(), 'server', 'authAndEnrollment.ts'),
  ];
  const forbiddenTokens = [
    'AICLIPZONE-RAJA',
    'ADMIN_CODE_HASH',
    '8e24f1f895314fd0a7fa6773d08a40f8c1d67550a88f285ed9f401a35d8ec755',
  ];
  for (const file of filesToCheck) {
    const content = fs.readFileSync(file, 'utf-8');
    for (const token of forbiddenTokens) {
      assert.equal(content.includes(token), false, `Found forbidden literal in ${file}: ${token}`);
    }
  }
});

test('Firestore rules enforce default deny, non-anonymous admin check, and zero public listing of secrets/media', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf-8');
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /!isAnonymous\(\)/);
  assert.match(rules, /match \/course_contents\/\{courseId\}[\s\S]*?allow list:\s*if false;/);
  assert.match(rules, /match \/live_session_secrets\/\{sessionId\}[\s\S]*?allow list:\s*if false;/);
  assert.match(rules, /match \/system\/admin_credentials\s*\{\s*allow read, write:\s*if false;/);
  assert.doesNotMatch(rules, /match \/activation_keys\/\{code\}[\s\S]*?allow list:\s*if request\.time != null;/);
  assert.doesNotMatch(rules, /match \/sub_admins\/\{code\}[\s\S]*?allow list:\s*if request\.time != null;/);
});

test('sanitizeHttpUrl blocks SSRF hostnames, private IPs, and embedded credentials', () => {
  assert.equal(sanitizeHttpUrl('http://localhost:3000/secret'), null);
  assert.equal(sanitizeHttpUrl('http://127.0.0.1:8080'), null);
  assert.equal(sanitizeHttpUrl('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(sanitizeHttpUrl('http://192.168.1.10/admin'), null);
  assert.equal(sanitizeHttpUrl('http://[::1]:3000'), null);
  assert.equal(sanitizeHttpUrl('https://user:pass@zoom.us/j/123'), null);
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('https://zoom.us/j/123456789'), 'https://zoom.us/j/123456789');
});

test('Public catalog strips paid videoUrl and pdfUrl fields', async () => {
  const res = await fetch(`${baseUrl}/api/public-catalog?fresh=1`);
  assert.equal(res.status, 200);
  const data = (await res.json()) as any;
  assert.ok(Array.isArray(data.courses));
  const serialized = JSON.stringify(data.courses);
  assert.equal(serialized.includes('private/lesson1.mp4'), false);
  assert.equal(serialized.includes('private/notes1.pdf'), false);
});

test('/api/courses/:courseId/content enforces authorization and course scope', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/courses/test-paid-course/content`);
  assert.equal(unauthRes.status, 403);

  const deviceId = 'dev_test_device_1';
  const adminToken = createSignedAdminToken(deviceId);
  const adminRes = await fetch(`${baseUrl}/api/courses/test-paid-course/content`, {
    headers: { 'x-admin-session-id': adminToken, 'x-device-id': deviceId },
  });
  assert.equal(adminRes.status, 200);
  const adminJson = (await adminRes.json()) as any;
  assert.equal(adminJson.videos?.[0]?.videoUrl, 'https://cdn.example.com/private/lesson1.mp4');
  assert.equal(adminJson.pdfs?.[0]?.url, 'https://cdn.example.com/private/notes1.pdf');

  const assignedSubTok = createSignedSubAdminToken('SUBTEST1', deviceId, ['test-paid-course'], 'Test Instructor');
  const assignedSubRes = await fetch(`${baseUrl}/api/courses/test-paid-course/content`, {
    headers: { 'x-subadmin-token': assignedSubTok, 'x-device-id': deviceId },
  });
  assert.equal(assignedSubRes.status, 200);

  const otherSubTok = createSignedSubAdminToken('SUBOTHER1', deviceId, ['other-course'], 'Other Instructor');
  const otherSubRes = await fetch(`${baseUrl}/api/courses/test-paid-course/content`, {
    headers: { 'x-subadmin-token': otherSubTok, 'x-device-id': deviceId },
  });
  assert.equal(otherSubRes.status, 403);
});

test('/api/courses/free-enroll rejects unauthenticated requests', async () => {
  const res = await postJson('/api/courses/free-enroll', { courseId: 'test-paid-course' });
  assert.equal(res.status, 401);
});

test('/api/subadmin/login issues signed token for active sub-admin and rejects disabled accounts', async () => {
  const deviceId = 'dev_sub_login_1';
  const okRes = await postJson('/api/subadmin/login', { code: 'SUBTEST1', deviceId });
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as any;
  assert.equal(okJson.ok, true);
  assert.ok(String(okJson.subToken || '').startsWith('sub_tok_'));

  const disabledRes = await postJson('/api/subadmin/login', { code: 'SUBDIS1', deviceId });
  assert.equal(disabledRes.status, 403);
});

test('/api/live-encrypt requires admin/sub-admin auth and blocks SSRF URLs', async () => {
  const unauthRes = await postJson('/api/live-encrypt', {
    courseId: 'test-paid-course',
    zoomLink: 'https://zoom.us/j/123456',
  });
  assert.equal(unauthRes.status, 403);

  const deviceId = 'dev_live_admin_1';
  const adminToken = createSignedAdminToken(deviceId);
  const ssrfRes = await postJson(
    '/api/live-encrypt',
    { courseId: 'test-paid-course', zoomLink: 'http://127.0.0.1:9000/hook' },
    { 'x-admin-session-id': adminToken, 'x-device-id': deviceId }
  );
  assert.equal(ssrfRes.status, 400);

  const validRes = await postJson(
    '/api/live-encrypt',
    { courseId: 'test-paid-course', zoomLink: 'https://zoom.us/j/987654321' },
    { 'x-admin-session-id': adminToken, 'x-device-id': deviceId }
  );
  assert.equal(validRes.status, 200);
  const validJson = (await validRes.json()) as any;
  assert.ok(String(validJson.encryptedZoomLink || '').startsWith('enc_v1:'));
});

test('Instructor resolution prioritizes assigned Sub-Admin, prevents cross-course title hijack, and never misattributes unmatched courses to Rajababu Mehta', () => {
  const courses: any[] = [
    {
      id: 'course-physics-12',
      title: 'NEB Class 12 Course',
      price: 'Rs. 499',
      amount: 499,
      instructorName: 'Stale Name',
      instructorSlug: 'stale-name',
      learn: ['Physics'],
      image: '/institute-logo.png',
      videos: [],
      pdfs: [],
    },
    {
      id: 'course-social-12',
      title: 'NEB Class 12 Course',
      price: 'Rs. 499',
      amount: 499,
      learn: ['Social'],
      image: '/institute-logo.png',
      videos: [],
      pdfs: [],
    },
    {
      id: 'course-unassigned',
      title: 'Unassigned Workshop',
      price: 'Rs. 299',
      amount: 299,
      learn: ['Design'],
      image: '/institute-logo.png',
      videos: [],
      pdfs: [],
    },
  ];

  const profId = deriveSubAdminProfileId('SUB-PHY1');
  const publicSubs = toPublicSubAdmins([
    {
      id: profId,
      publicProfileId: profId,
      name: 'Upahar Rijal',
      courseId: 'course-physics-12',
      courseIds: ['course-physics-12'],
      courseTitle: 'NEB Class 12 Course',
      courseTitles: ['NEB Class 12 Course'],
      status: 'active',
    },
  ]);

  assert.equal(publicSubs[0].id, profId);
  assert.equal(subAdminHasCourse(publicSubs[0], 'course-physics-12', 'NEB Class 12 Course'), true);
  assert.equal(subAdminHasCourse(publicSubs[0], 'course-social-12', 'NEB Class 12 Course'), false);

  const instructors = buildPublicInstructors(courses, publicSubs);
  const resolvedPhysics = resolveExplicitCourseInstructor(courses[0], instructors);
  assert.equal(resolvedPhysics?.name, 'Upahar Rijal');

  // Duplicate course title on a different courseId must NOT hijack instructor, and unmatched course must NOT show Rajababu Mehta
  const resolvedSocial = resolveExplicitCourseInstructor(courses[1], instructors);
  assert.equal(resolvedSocial, null);

  const resolvedUnassignedExplicit = resolveExplicitCourseInstructor(courses[2], instructors);
  assert.equal(resolvedUnassignedExplicit, null);
  const resolvedUnassignedSchema = resolveCourseInstructor(courses[2], instructors);
  assert.equal(resolvedUnassignedSchema.name, 'Hamro LMS');
});

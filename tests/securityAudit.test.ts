import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { mountSharedApiMiddlewareAndRoutes } from '../server/coreApiRoutes.ts';
import { isEmailMainAdmin, isSubAdminAllowedForCourse } from '../server/authAndEnrollment.ts';
import { injectRouteSeoMeta } from '../server/seoRoutes.ts';

async function startCoreServer() {
  const app = express();
  mountSharedApiMiddlewareAndRoutes(app);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Security: isEmailMainAdmin rejects spoofed admin* emails and allows only exact allowlisted admins', () => {
  assert.equal(isEmailMainAdmin('admin@evil.com'), false);
  assert.equal(isEmailMainAdmin('admin123@gmail.com'), false);
  assert.equal(isEmailMainAdmin('ai.clipzone.edu@gmail.com'), true);
  assert.equal(isEmailMainAdmin('  RAJABABUM426@gmail.com '), true);
});

test('Security: multi-course Sub-Admin helper authorizes assigned courseIds only', () => {
  const subCtx = {
    role: 'sub_admin' as const,
    assignedCourseId: 'course-a',
    assignedCourseIds: ['course-a', 'course-b'],
  };
  assert.equal(isSubAdminAllowedForCourse(subCtx, 'course-a'), true);
  assert.equal(isSubAdminAllowedForCourse(subCtx, 'course-b'), true);
  assert.equal(isSubAdminAllowedForCourse(subCtx, 'course-c'), false);
});

test('Security: /api/live-encrypt, /api/live-join-token, /api/admin/login enforce fail-closed authentication', async () => {
  const prevSecret = process.env.ADMIN_SECRET_CODE;
  process.env.ADMIN_SECRET_CODE = 'TEST-ADMIN-SECRET-999';
  const srv = await startCoreServer();
  try {
    // 1. Unauthenticated /api/live-encrypt MUST fail closed with 403
    const encRes = await fetch(`${srv.baseUrl}/api/live-encrypt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoomLink: 'https://zoom.us/j/123456789' }),
    });
    assert.equal(encRes.status, 403);

    // 2. Non-enrolled student calling /api/live-join-token MUST fail with 403
    const joinRes = await fetch(`${srv.baseUrl}/api/live-join-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-id': 'unauth-dev',
        'x-student-uid': 'unauth-uid',
      },
      body: JSON.stringify({
        courseId: 'ai-masterclass',
        zoomLink: 'https://zoom.us/j/123456789',
      }),
    });
    assert.equal(joinRes.status, 403);
    const joinJson: any = await joinRes.json();
    assert.equal(joinJson.embedUrl, undefined);

    // 3. Invalid admin secret MUST fail with 401
    const badLogin = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'WRONG-CODE', deviceId: 'dev-admin-1' }),
    });
    assert.equal(badLogin.status, 401);

    // 4. Valid admin secret mints signed token allowing /api/live-encrypt
    const okLogin = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TEST-ADMIN-SECRET-999', deviceId: 'dev-admin-1' }),
    });
    assert.equal(okLogin.status, 200);
    const okLoginJson: any = await okLogin.json();
    assert.ok(typeof okLoginJson.sessionId === 'string' && okLoginJson.sessionId.startsWith('adm_tok_'));

    const okEncRes = await fetch(`${srv.baseUrl}/api/live-encrypt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-session-id': okLoginJson.sessionId,
        'x-device-id': 'dev-admin-1',
      },
      body: JSON.stringify({ zoomLink: 'https://zoom.us/j/123456789?pwd=xyz' }),
    });
    assert.equal(okEncRes.status, 200);
    const okEncJson: any = await okEncRes.json();
    assert.ok(typeof okEncJson.encryptedZoomLink === 'string' && okEncJson.encryptedZoomLink.startsWith('enc_v1:'));
  } finally {
    if (prevSecret === undefined) delete process.env.ADMIN_SECRET_CODE;
    else process.env.ADMIN_SECRET_CODE = prevSecret;
    await srv.close();
  }
});

import fs from 'node:fs';
import path from 'node:path';
import { buildPublicInstructors, findCourseInstructor, resolveCourseInstructor } from '../src/data/instructors.ts';

test('Performance & UX: injectRouteSeoMeta embeds __HAMROLMS_BOOTSTRAP__ with subAdminsResolved', async () => {
  const html = '<!DOCTYPE html><html><head><title>App</title></head><body><div id="root"></div></body></html>';
  const result = await injectRouteSeoMeta(html, '/', 'https://hamrolms.vercel.app');
  assert.equal(result.statusCode, 200);
  assert.ok(result.html.includes('window.__HAMROLMS_BOOTSTRAP__'));
  assert.ok(result.html.includes('"subAdminsResolved"'));
});

test('Instructors: active Sub-Admin claims assigned course over CORE_INSTRUCTORS and course.instructorSlug', () => {
  const courses = [
    {
      id: 'course-1',
      title: 'Premiere Pro Mastery',
      price: 'Rs. 1,499',
      amount: 1499,
      instructorName: 'Rajababu Mehta',
      instructorSlug: 'rajababu-mehta',
    } as any,
    {
      id: 'course-2',
      title: 'AI Filmmaking',
      price: 'Rs. 1,999',
      amount: 1999,
      instructorName: 'Rajababu Mehta',
      instructorSlug: 'rajababu-mehta',
    } as any,
  ];
  const subAdmins = [
    {
      id: 'pub_sub_1',
      code: '',
      name: 'Sita Sharma',
      courseId: 'course-1',
      courseIds: ['course-1'],
      courseTitle: 'Premiere Pro Mastery',
      courseTitles: ['Premiere Pro Mastery'],
      status: 'active' as const,
      createdAt: 0,
    },
  ];
  const instructors = buildPublicInstructors(courses, subAdmins);
  const matched = findCourseInstructor(courses[0], instructors);
  assert.ok(matched);
  assert.equal(matched?.name, 'Sita Sharma');
  assert.equal(matched?.isFounder, false);

  const founderMatched = findCourseInstructor(courses[1], instructors);
  assert.ok(founderMatched);
  assert.equal(founderMatched?.name, 'Rajababu Mehta');
});

test('Security & Quota Fallback: /api/local-catalog/sync enforces auth & sub-admin scoping while /api/public-catalog strips codes', async () => {
  const prevSecret = process.env.ADMIN_SECRET_CODE;
  process.env.ADMIN_SECRET_CODE = 'TEST-ADMIN-SECRET-999';
  const dataDir = path.join(process.cwd(), 'data');
  const hadDataDir = fs.existsSync(dataDir);
  const pubFile = path.join(dataDir, 'site-snapshot.json');
  const privFile = path.join(dataDir, 'private-subadmins.json');
  const prevPub = fs.existsSync(pubFile) ? fs.readFileSync(pubFile, 'utf8') : null;
  const prevPriv = fs.existsSync(privFile) ? fs.readFileSync(privFile, 'utf8') : null;

  const srv = await startCoreServer();
  try {
    // 1. Unauthenticated /api/local-catalog/sync MUST fail with 403
    const unauthSync = await fetch(`${srv.baseUrl}/api/local-catalog/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courses: [] }),
    });
    assert.equal(unauthSync.status, 403);

    // 2. Main Admin login + sync stores public catalog + private sub-admin records separately
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TEST-ADMIN-SECRET-999', deviceId: 'dev-sync-1' }),
    });
    assert.equal(loginRes.status, 200);
    const { sessionId } = (await loginRes.json()) as any;

    const syncRes = await fetch(`${srv.baseUrl}/api/local-catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-session-id': sessionId,
        'x-device-id': 'dev-sync-1',
      },
      body: JSON.stringify({
        subAdminRecords: [
          {
            id: 'SUB-TEST99',
            code: 'SUB-TEST99',
            name: 'Sub Instructor Test',
            courseId: 'course-1',
            courseIds: ['course-1'],
            status: 'active',
          },
        ],
        subAdmins: [
          {
            id: 'subp_test99',
            code: 'LEAK-SHOULD-STRIP',
            name: 'Sub Instructor Test',
            courseId: 'course-1',
            courseIds: ['course-1'],
            status: 'active',
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);

    // 3. /api/public-catalog MUST NOT leak secret Sub-Admin codes
    const catRes = await fetch(`${srv.baseUrl}/api/public-catalog`);
    assert.equal(catRes.status, 200);
    const catJson = (await catRes.json()) as any;
    const rawCat = JSON.stringify(catJson);
    assert.equal(rawCat.includes('SUB-TEST99'), false);
    assert.equal(rawCat.includes('LEAK-SHOULD-STRIP'), false);

    // 4. Sub-Admin login via server local cache fallback works & Sub-Admin sync cannot edit unassigned courses
    const subLoginRes = await fetch(`${srv.baseUrl}/api/subadmin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'SUB-TEST99', deviceId: 'sub-dev-1' }),
    });
    assert.equal(subLoginRes.status, 200);

    const badSubSync = await fetch(`${srv.baseUrl}/api/local-catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-subadmin-code': 'SUB-TEST99',
        'x-device-id': 'sub-dev-1',
      },
      body: JSON.stringify({
        courses: [{ id: 'course-unassigned', title: 'Hijack' }],
      }),
    });
    assert.equal(badSubSync.status, 403);
  } finally {
    if (prevSecret === undefined) delete process.env.ADMIN_SECRET_CODE;
    else process.env.ADMIN_SECRET_CODE = prevSecret;
    delete (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__;
    if (prevPub !== null) fs.writeFileSync(pubFile, prevPub, 'utf8');
    else if (fs.existsSync(pubFile)) fs.unlinkSync(pubFile);
    if (prevPriv !== null) fs.writeFileSync(privFile, prevPriv, 'utf8');
    else if (fs.existsSync(privFile)) fs.unlinkSync(privFile);
    if (!hadDataDir && fs.existsSync(dataDir) && fs.readdirSync(dataDir).length === 0) {
      fs.rmdirSync(dataDir);
    }
    await srv.close();
  }
});

test('Visibility: hidden courses stay hidden across /api/public-catalog and SSR bootstrap even when all courses are hidden', async () => {
  const prevSecret = process.env.ADMIN_SECRET_CODE;
  process.env.ADMIN_SECRET_CODE = 'TEST-ADMIN-SECRET-999';
  const dataDir = path.join(process.cwd(), 'data');
  const hadDataDir = fs.existsSync(dataDir);
  const pubFile = path.join(dataDir, 'site-snapshot.json');
  const prevPub = fs.existsSync(pubFile) ? fs.readFileSync(pubFile, 'utf8') : null;
  const { invalidateCatalogCache } = await import('../server/seoCatalog.js');

  const srv = await startCoreServer();
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TEST-ADMIN-SECRET-999', deviceId: 'dev-hide-1' }),
    });
    assert.equal(loginRes.status, 200);
    const { sessionId } = (await loginRes.json()) as any;

    // 1. Hide BOTH default seed courses (without explicitly passing coursesSeeded)
    const hideAllRes = await fetch(`${srv.baseUrl}/api/local-catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-session-id': sessionId,
        'x-device-id': 'dev-hide-1',
      },
      body: JSON.stringify({
        courses: [
          {
            id: 'Ai master class course by Ai clipzone',
            title: 'AI Master Class',
            price: 'Rs. 499',
            amount: 499,
            isHidden: true,
          },
          {
            id: 'youtube-blueprint-course-by-al-clipzone',
            title: 'YouTube Blueprint Course',
            price: 'Rs. 449',
            amount: 449,
            isHidden: true,
          },
        ],
      }),
    });
    assert.equal(hideAllRes.status, 200);

    // /api/public-catalog MUST return [] visible courses (never fall back to SEED_COURSES) and list both in hiddenCourseIds
    const catRes = await fetch(`${srv.baseUrl}/api/public-catalog`);
    assert.equal(catRes.status, 200);
    const catJson = (await catRes.json()) as any;
    assert.equal(catJson.courses.length, 0);
    assert.deepEqual(catJson.hiddenCourseIds.sort(), [
      'Ai master class course by Ai clipzone',
      'youtube-blueprint-course-by-al-clipzone',
    ].sort());

    // SSR bootstrap MUST also keep hiddenCourseIds and exclude hidden courses
    const html = '<!DOCTYPE html><html><head><title>App</title></head><body><div id="root"></div></body></html>';
    const ssrRes = await injectRouteSeoMeta(html, '/', 'https://hamrolms.vercel.app');
    assert.equal(ssrRes.statusCode, 200);
    assert.ok(ssrRes.html.includes('"hiddenCourseIds"'));
    assert.equal(ssrRes.html.includes('"courses":[{"id":"Ai master class'), false);

    // 2. Unhide one course while keeping the other hidden
    const unhideOneRes = await fetch(`${srv.baseUrl}/api/local-catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-session-id': sessionId,
        'x-device-id': 'dev-hide-1',
      },
      body: JSON.stringify({
        courses: [
          {
            id: 'Ai master class course by Ai clipzone',
            title: 'AI Master Class',
            price: 'Rs. 499',
            amount: 499,
            isHidden: false,
          },
          {
            id: 'youtube-blueprint-course-by-al-clipzone',
            title: 'YouTube Blueprint Course',
            price: 'Rs. 449',
            amount: 449,
            isHidden: true,
          },
        ],
      }),
    });
    assert.equal(unhideOneRes.status, 200);

    const catRes2 = await fetch(`${srv.baseUrl}/api/public-catalog`);
    assert.equal(catRes2.status, 200);
    const catJson2 = (await catRes2.json()) as any;
    assert.equal(catJson2.courses.length, 1);
    assert.equal(catJson2.courses[0].id, 'Ai master class course by Ai clipzone');
    assert.deepEqual(catJson2.hiddenCourseIds, ['youtube-blueprint-course-by-al-clipzone']);
  } finally {
    if (prevSecret === undefined) delete process.env.ADMIN_SECRET_CODE;
    else process.env.ADMIN_SECRET_CODE = prevSecret;
    delete (globalThis as any).__HAMROLMS_LOCAL_SNAPSHOT__;
    invalidateCatalogCache();
    if (prevPub !== null) fs.writeFileSync(pubFile, prevPub, 'utf8');
    else if (fs.existsSync(pubFile)) fs.unlinkSync(pubFile);
    if (!hadDataDir && fs.existsSync(dataDir) && fs.readdirSync(dataDir).length === 0) {
      fs.rmdirSync(dataDir);
    }
    await srv.close();
  }
});

test('Homepage SSR: renders Header -> Logo -> Hero -> Courses in order without unstyled SEO walls', async () => {
  const html = '<!DOCTYPE html><html><head><title>App</title></head><body><div id="root"></div></body></html>';
  const result = await injectRouteSeoMeta(html, '/', 'https://hamrolms.vercel.app');
  assert.equal(result.statusCode, 200);
  const out = result.html;

  // 1. Clean dark shell present inside #root
  assert.ok(out.includes('<div id="root"><div id="hamrolms-ssr-shell"'));

  // 2. Correct DOM order: Header -> Logo -> Hero (h1) -> Main content
  const headerIdx = out.indexOf('<header');
  const headerEndIdx = out.indexOf('</header>', headerIdx);
  const logoIdx = out.indexOf('<img', headerIdx);
  const h1Idx = out.indexOf('<h1');
  const hamrolmsHeroIdx = out.indexOf('HamroLms', h1Idx);
  assert.ok(headerIdx > 0 && headerEndIdx > headerIdx, 'Header missing from homepage SSR shell');
  assert.ok(logoIdx > headerIdx && logoIdx < headerEndIdx, 'Logo <img> must appear inside Header');
  assert.ok(h1Idx > headerEndIdx, 'Hero h1 must appear after Header/Logo');
  assert.ok(hamrolmsHeroIdx > h1Idx, 'Hero heading text missing');

  // 3. Unstyled SEO link walls & Key Facts dump must never appear in visible #root HTML
  assert.equal(out.includes('Key Facts About HamroLms'), false);
  assert.equal(out.includes('Verified Instructors &amp; Mentors'), false);
});

test('Instructors: explicit course.instructorName resolves without falling back to Founder and Sub-Admin never leaks code in public catalog', async () => {
  const courseWithExplicitInstructor = {
    id: 'neb-class-12-nepali',
    title: 'NEB Class 12 Nepali full course',
    price: 'Rs. 499',
    amount: 499,
    instructorName: 'Upahar Rijal sir',
  } as any;

  const built = buildPublicInstructors([courseWithExplicitInstructor], []);
  const resolved = resolveCourseInstructor(courseWithExplicitInstructor, built);
  assert.equal(resolved.name, 'Upahar Rijal sir');
  assert.equal(resolved.isFounder, false);

  const prevSecret = process.env.ADMIN_SECRET_CODE;
  process.env.ADMIN_SECRET_CODE = 'TEST-ADMIN-SECRET-999';
  const srv = await startCoreServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/public-catalog`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as any;
    const raw = JSON.stringify(json.subAdmins || []);
    assert.equal(/\bSUB-[A-Z0-9]+\b/i.test(raw), false, 'Public catalog must never expose secret SUB-* IDs');
  } finally {
    if (prevSecret === undefined) delete process.env.ADMIN_SECRET_CODE;
    else process.env.ADMIN_SECRET_CODE = prevSecret;
    await srv.close();
  }
});




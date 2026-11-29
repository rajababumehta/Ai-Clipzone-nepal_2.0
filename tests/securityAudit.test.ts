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

test('Performance & UX: injectRouteSeoMeta embeds __HAMROLMS_BOOTSTRAP__ with subAdminsResolved', async () => {
  const html = '<!DOCTYPE html><html><head><title>App</title></head><body><div id="root"></div></body></html>';
  const result = await injectRouteSeoMeta(html, '/', 'https://hamrolms.vercel.app');
  assert.equal(result.statusCode, 200);
  assert.ok(result.html.includes('window.__HAMROLMS_BOOTSTRAP__'));
  assert.ok(result.html.includes('"subAdminsResolved"'));
});

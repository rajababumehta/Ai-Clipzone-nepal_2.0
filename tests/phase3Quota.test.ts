import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import publicCatalogHandler from '../api/public-catalog.js';
import { invalidateCatalogCache } from '../server/seoCatalog.js';

function makeMockRes() {
  const headers: Record<string, string> = {};
  let body = '';
  const res: any = {
    statusCode: 200,
    setHeader(name: string, val: string) {
      headers[String(name).toLowerCase()] = String(val);
    },
    getHeader(name: string) {
      return headers[String(name).toLowerCase()];
    },
    end(chunk?: any) {
      if (chunk !== undefined && chunk !== null) {
        body += typeof chunk === 'string' ? chunk : String(chunk);
      }
    },
  };
  return {
    res,
    headers,
    getBody: () => body,
  };
}

test('Public catalog handler sets CDN caching headers on normal load and no-store on ?fresh=1', async () => {
  invalidateCatalogCache();

  const normalMock = makeMockRes();
  await publicCatalogHandler({ url: '/api/public-catalog' }, normalMock.res);
  assert.equal(normalMock.res.statusCode, 200);
  const normalCc = normalMock.headers['cache-control'] || '';
  assert.ok(normalCc.includes('public'), `Expected public Cache-Control, got: ${normalCc}`);
  assert.ok(
    normalCc.includes('s-maxage='),
    `Expected s-maxage CDN caching directive, got: ${normalCc}`
  );
  const normalJson = JSON.parse(normalMock.getBody());
  assert.ok(Array.isArray(normalJson.courses));
  assert.ok('faqs' in normalJson);
  assert.ok('liveSessions' in normalJson);

  const freshMock = makeMockRes();
  await publicCatalogHandler({ url: '/api/public-catalog?fresh=1' }, freshMock.res);
  assert.equal(freshMock.res.statusCode, 200);
  const freshCc = freshMock.headers['cache-control'] || '';
  assert.ok(freshCc.includes('no-store'), `Expected no-store on ?fresh=1, got: ${freshCc}`);
});

test('App.tsx removes idle public onSnapshot listeners and bounds/gates active listeners', () => {
  const appPath = path.join(process.cwd(), 'src', 'App.tsx');
  const appSource = fs.readFileSync(appPath, 'utf-8');

  assert.equal(
    appSource.includes("onSnapshot(doc(db, 'system', 'payment_qr')"),
    false,
    'payment_qr must hydrate via SSR/CDN rather than persistent onSnapshot'
  );
  assert.equal(
    appSource.includes("onSnapshot(doc(db, 'system', 'faqs')"),
    false,
    'faqs must hydrate via SSR/CDN rather than persistent onSnapshot'
  );
  assert.equal(
    appSource.includes("onSnapshot(doc(db, 'system', 'site_settings')"),
    false,
    'site_settings must hydrate via SSR/CDN rather than persistent onSnapshot'
  );
  assert.equal(
    appSource.includes('onSnapshot(activeSubsQuery'),
    false,
    'sub_admin_profiles must use one-time getPublicSubAdminsCached rather than onSnapshot'
  );
  assert.equal(
    appSource.includes('candidateConvIds.forEach'),
    false,
    'Student support unread listener must not fan out N document listeners'
  );
  assert.ok(
    appSource.includes('onSnapshot(query(collection(db, \'courses\'), limit(100))'),
    'Admin courses listener must be bounded with limit(100)'
  );
  assert.ok(
    appSource.includes("where('ownerUid', '==', fbUid)"),
    'Student unread listener must use bounded UID-scoped query'
  );
  assert.ok(
    appSource.includes('fetchActivationKeysPage') && appSource.includes('fetchActivationKeyStats'),
    'App must use paginated key loader and server count stats'
  );
  assert.ok(
    appSource.includes("window.addEventListener('hamrolms:quota-cooldown'"),
    'App must handle quota cooldown notifications gracefully'
  );
});

test('Client bootstrap checks CDN catalog before direct Firestore REST and skips redundant connection probe on live SSR boot', () => {
  const fbPath = path.join(process.cwd(), 'src', 'firebase.ts');
  const fbSource = fs.readFileSync(fbPath, 'utf-8');

  assert.ok(fbSource.includes('fetchServerPublicCatalog'));
  assert.ok(fbSource.includes("localStorage.getItem('clipzone_rest_bootstrap_cache_v1')") || fbSource.includes('readCachedRestBootstrap'));
  assert.ok(fbSource.includes('hamrolms:quota-cooldown'));
  assert.ok(fbSource.includes('clipzone_conn_tested'));

  const coreStart = fbSource.indexOf('export async function fetchCoreCatalogViaRest');
  const coreEnd = fbSource.indexOf('export async function fetchSecondarySettingsViaRest');
  const coreBody = fbSource.slice(coreStart, coreEnd);
  assert.ok(
    coreBody.indexOf('fetchServerPublicCatalog') < coreBody.indexOf('fetchRestCollectionSafe'),
    'fetchCoreCatalogViaRest must check CDN /api/public-catalog before direct Firestore REST collections'
  );
});

test('Server public-catalog API route and key listing endpoint support bounded pagination & CDN caching', () => {
  const coreRoutesPath = path.join(process.cwd(), 'server', 'coreApiRoutes.ts');
  const coreSource = fs.readFileSync(coreRoutesPath, 'utf-8');

  assert.ok(coreSource.includes('s-maxage=120'));
  assert.ok(coreSource.includes('cursorCreatedAt'));
  assert.ok(coreSource.includes('exactCode'));
  assert.ok(coreSource.includes('invalidateCatalogCache()'));

  const dataServicePath = path.join(process.cwd(), 'src', 'services', 'lmsDataService.ts');
  const dataServiceSource = fs.readFileSync(dataServicePath, 'utf-8');
  assert.ok(dataServiceSource.includes('getCountFromServer'));
  assert.ok(dataServiceSource.includes('fetchActivationKeysPage'));
  assert.ok(dataServiceSource.includes('findActivationKeyByCode'));
});

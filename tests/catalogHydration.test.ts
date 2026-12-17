import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COURSES, TESTIMONIALS, DEFAULT_SITE_SETTINGS } from '../src/data.ts';
import {
  resolveInitialCatalogHydration,
  resolveInitialSubAdminsHydration,
} from '../src/utils/catalogHydration.ts';
import type { Course } from '../src/types.ts';

test('Client defaults contain zero hardcoded demo courses, fake testimonials, or promo banner text', () => {
  assert.deepEqual(COURSES, []);
  assert.deepEqual(TESTIMONIALS, []);
  assert.equal(DEFAULT_SITE_SETTINGS.noticeBannerText, '');
  assert.equal(DEFAULT_SITE_SETTINGS.showNoticeBanner, false);
});

test('Initial catalog hydration never flashes cached or stale courses while online without live SSR bootstrap', () => {
  const staleCached: Course[] = [
    {
      id: 'stale-course-1',
      title: 'Stale Cached Course',
      price: 'Rs. 499',
      amount: 499,
      message: '',
      learn: [],
      image: '/institute-logo-512.webp',
      videos: [],
      pdfs: [],
    },
  ];

  const unverifiedOnline = resolveInitialCatalogHydration({
    boot: { courses: staleCached, liveFetched: false, coursesSeeded: true },
    deletedIds: [],
    cachedCourses: staleCached,
    hasCachedCatalog: true,
    isOnline: true,
    sanitizeCourse: (c, idx) => ({ ...(c as Course), order: idx }),
  });
  assert.deepEqual(unverifiedOnline, {
    courses: [],
    hasCatalog: false,
    fromLiveBootstrap: false,
  });

  const liveVerifiedOnline = resolveInitialCatalogHydration({
    boot: { courses: staleCached, liveFetched: true, coursesSeeded: true },
    deletedIds: [],
    cachedCourses: [],
    hasCachedCatalog: false,
    isOnline: true,
    sanitizeCourse: (c, idx) => ({ ...(c as Course), order: idx }),
  });
  assert.equal(liveVerifiedOnline.hasCatalog, true);
  assert.equal(liveVerifiedOnline.fromLiveBootstrap, true);
  assert.equal(liveVerifiedOnline.courses.length, 1);

  const offlineWithCache = resolveInitialCatalogHydration({
    boot: null,
    deletedIds: [],
    cachedCourses: staleCached,
    hasCachedCatalog: true,
    isOnline: false,
    sanitizeCourse: (c, idx) => ({ ...(c as Course), order: idx }),
  });
  assert.equal(offlineWithCache.hasCatalog, true);
  assert.equal(offlineWithCache.courses.length, 1);
});

test('Initial sub-admin hydration waits for live resolution when online', () => {
  const unresolvedOnline = resolveInitialSubAdminsHydration({
    boot: { subAdmins: [{ id: 's1', name: 'Cached Mentor', status: 'active' }], liveFetched: false, subAdminsResolved: false },
    cachedPublicSubAdmins: [{ id: 's1', name: 'Cached Mentor', courseId: 'c1', courseTitle: 'Course 1', code: '', status: 'active', createdAt: 0 }],
    cachedAdminSubAdmins: [],
    builtInSubAdmins: [],
    isOnline: true,
    toPublicSubAdmins: (list) => list,
  });
  assert.deepEqual(unresolvedOnline, {
    activeSubAdmins: [],
    isSubAdminsResolved: false,
  });
});

test('Service Worker never caches HTML navigations or non-static route payloads', () => {
  const swPath = path.join(process.cwd(), 'public', 'sw.js');
  const swSource = fs.readFileSync(swPath, 'utf-8');
  assert.ok(swSource.includes("fetch(event.request, { cache: 'no-store' })"));
  assert.ok(swSource.includes("url.pathname.startsWith('/api/') && !isPublicMediaApi"));
  assert.ok(swSource.includes('isStaticFileExt'));
  assert.ok(swSource.includes("!contentType.includes('text/html')"));
});

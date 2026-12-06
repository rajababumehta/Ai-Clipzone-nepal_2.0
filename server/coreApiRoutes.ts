import crypto from 'crypto';
import express, { type Express } from 'express';
import type { GoogleGenAI } from '@google/genai';
import {
  buildZoomUrls,
  createSignedAdminToken,
  decryptLivePayload,
  decryptZoomUrl,
  encryptLivePayload,
  encryptZoomUrl,
  escapeHtml,
  securityHeadersMiddleware,
} from './liveCrypto.ts';
import {
  createRateLimiter,
  isEmailMainAdmin,
  verifyAdminIdentity,
  verifyStudentEnrollment,
} from './authAndEnrollment.ts';
import { createLiveClassRouter } from './liveClassRoutes.ts';
import { ensureFirebaseAdminReady, getAdminAuth, getAdminDb } from './firebaseAdmin.ts';
import { createRestFirestore, verifyFirebaseIdTokenViaRest } from './firestoreRest.ts';
import { mountSeoRoutes } from './seoRoutes.ts';
import {
  readLocalCatalogSnapshot,
  writeLocalCatalogSnapshot,
  readPrivateSubAdminsCache,
  writePrivateSubAdminsCache,
  type PrivateSubAdminRecord,
} from './localStore.ts';
import { fetchPublicCatalogSnapshot, invalidateCatalogCache, resolvePublicMediaAsset } from './seoCatalog.js';

function getServerFirestoreForReq(req: express.Request) {
  const adminDb = getAdminDb();
  if (adminDb) return adminDb;
  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return createRestFirestore(idToken || undefined);
}

function normalizeAdminSecret(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/["'“”‘’]/g, '')
    .toUpperCase();
}

function sha256TimingEqual(expectedHex: string, actualInput: string): boolean {
  try {
    const a = Buffer.from(expectedHex.toLowerCase(), 'utf8');
    const b = Buffer.from(
      crypto.createHash('sha256').update(actualInput).digest('hex').toLowerCase(),
      'utf8'
    );
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function deriveServerSubAdminProfileId(code: string): string {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `HAMROLMS_PUBLIC_SUBADMIN_PROFILE_2026:${clean}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `subprof_${p1}${p2}`;
}

function toSanitizedPublicSubAdmin(item: any) {
  if (!item || item.status !== 'active' || !item.name) return null;
  const courseIds = Array.isArray(item.courseIds)
    ? item.courseIds.map(String).filter(Boolean)
    : item.courseId
    ? [String(item.courseId)]
    : [];
  const courseTitles = Array.isArray(item.courseTitles)
    ? item.courseTitles.map(String).filter(Boolean)
    : item.courseTitle
    ? [String(item.courseTitle)]
    : [];
  return {
    id: String(item.publicProfileId || item.id || deriveServerSubAdminProfileId(item.code || item.name) || ''),
    name: String(item.name).trim(),
    courseId: String(item.courseId || courseIds[0] || ''),
    courseTitle: String(item.courseTitle || courseTitles[0] || ''),
    courseIds,
    courseTitles,
    ...(item.avatarUrl ? { avatarUrl: String(item.avatarUrl) } : {}),
    status: 'active' as const,
  };
}

export function mountSharedApiMiddlewareAndRoutes(app: Express) {
  app.use(securityHeadersMiddleware);
  app.use('/api', async (_req, _res, next) => {
    await ensureFirebaseAdminReady().catch(() => null);
    next();
  });
  mountSeoRoutes(app);

  // Larger JSON limit strictly for authenticated local snapshot sync (handles compressed course thumbnails/logos)
  app.post('/api/local-catalog/sync', express.json({ limit: '4mb' }), async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: 'Forbidden: verified Main Admin or Sub-Admin required.' });
      }

      const body = req.body || {};
      const existing = readLocalCatalogSnapshot() || {};

      if (adminCtx.role === 'sub_admin') {
        if (
          body.subAdminRecords !== undefined ||
          body.subAdmins !== undefined ||
          body.siteSettings !== undefined ||
          body.paymentQr !== undefined ||
          body.faqs !== undefined ||
          body.deletedCourseIds !== undefined ||
          body.coursesSeeded !== undefined
        ) {
          return res.status(403).json({ error: 'Forbidden: Main Admin only fields cannot be modified by Sub-Admin.' });
        }

        const allowedIds = new Set(
          (adminCtx.assignedCourseIds && adminCtx.assignedCourseIds.length > 0
            ? adminCtx.assignedCourseIds
            : adminCtx.assignedCourseId
            ? [adminCtx.assignedCourseId]
            : []
          ).filter(Boolean)
        );

        const patch: Record<string, any> = {};
        let didAllowedMutation = false;

        if (Array.isArray(body.courses)) {
          const incomingAllowed = body.courses.filter((c: any) => c && c.id && allowedIds.has(String(c.id)));
          if (body.courses.length > 0 && incomingAllowed.length === 0) {
            return res.status(403).json({ error: 'Forbidden: Course is not assigned to this Sub-Admin.' });
          }
          const existingCourses = Array.isArray(existing.courses) ? [...existing.courses] : [];
          for (const updated of incomingAllowed) {
            const idx = existingCourses.findIndex((c: any) => c && c.id === updated.id);
            if (idx >= 0) {
              const prevCourse = existingCourses[idx];
              existingCourses[idx] = {
                ...prevCourse,
                ...updated,
                price: prevCourse.price,
                amount: prevCourse.amount,
                isFree: prevCourse.isFree,
                includeLive: prevCourse.includeLive,
                includeCertificate: prevCourse.includeCertificate,
                isHidden: prevCourse.isHidden,
              };
            } else {
              existingCourses.push(updated);
            }
          }
          patch.courses = existingCourses;
          didAllowedMutation = true;
        }

        if (Array.isArray(body.liveSessions)) {
          const incomingLive = body.liveSessions.filter(
            (s: any) => s && s.id && s.courseId && allowedIds.has(String(s.courseId))
          );
          if (body.liveSessions.length > 0 && incomingLive.length === 0) {
            return res.status(403).json({ error: 'Forbidden: Live session course is not assigned to this Sub-Admin.' });
          }
          const existingLive = Array.isArray(existing.liveSessions)
            ? existing.liveSessions.filter((s: any) => s && !allowedIds.has(String(s.courseId)))
            : [];
          patch.liveSessions = [...incomingLive, ...existingLive];
          didAllowedMutation = true;
        }

        if (body.selfAvatarUpdate && typeof body.selfAvatarUpdate.avatarUrl === 'string' && adminCtx.subAdminCode) {
          const cleanAvatar = body.selfAvatarUpdate.avatarUrl.trim();
          const privateSubs = readPrivateSubAdminsCache().map((s) =>
            s.code === adminCtx.subAdminCode ? { ...s, avatarUrl: cleanAvatar, updatedAt: Date.now() } : s
          );
          writePrivateSubAdminsCache(privateSubs);
          const selfProfileId = deriveServerSubAdminProfileId(adminCtx.subAdminCode);
          const existingSubs = Array.isArray(existing.subAdmins) ? [...existing.subAdmins] : [];
          patch.subAdmins = existingSubs.map((s: any) =>
            s && (s.id === selfProfileId || s.name === adminCtx.name)
              ? { ...s, avatarUrl: cleanAvatar }
              : s
          );
          didAllowedMutation = true;
        }

        if (!didAllowedMutation) {
          return res.status(403).json({ error: 'Forbidden: No permitted Sub-Admin changes provided.' });
        }

        const saved = writeLocalCatalogSnapshot(patch);
        invalidateCatalogCache();
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ ok: true, updatedAt: saved.updatedAt });
      }

      // Main Admin full public snapshot sync (secret sub-admin codes are isolated into private server cache)
      const prevByCourseId = new Map<string, any>(
        (Array.isArray(existing.courses) ? existing.courses : [])
          .filter((c: any) => c && c.id)
          .map((c: any) => [String(c.id), c])
      );
      const isProxyUrl = (u: unknown) => typeof u === 'string' && u.startsWith('/api/media/');

      const patch: Record<string, any> = {};
      if (Array.isArray(body.courses)) {
        patch.courses = body.courses.map((c: any) => {
          if (!c || !c.id) return c;
          const prev = prevByCourseId.get(String(c.id));
          if (!prev) return c;
          const next = { ...c };
          if (isProxyUrl(next.image) && prev.image && !isProxyUrl(prev.image)) {
            next.image = prev.image;
          }
          if (
            next.paymentConfig &&
            isProxyUrl(next.paymentConfig.qrImageUrl) &&
            prev.paymentConfig?.qrImageUrl &&
            !isProxyUrl(prev.paymentConfig.qrImageUrl)
          ) {
            next.paymentConfig = { ...next.paymentConfig, qrImageUrl: prev.paymentConfig.qrImageUrl };
          }
          return next;
        });
        patch.hiddenCourseIds = patch.courses
          .filter((c: any) => c && c.id && (c.isHidden === true || String(c.isHidden || '').toLowerCase() === 'true'))
          .map((c: any) => String(c.id));
        if (typeof body.coursesSeeded !== 'boolean') {
          patch.coursesSeeded = true;
        }
      }
      if (Array.isArray(body.hiddenCourseIds)) {
        patch.hiddenCourseIds = Array.from(new Set(body.hiddenCourseIds.map(String).filter(Boolean)));
      }
      if (Array.isArray(body.subAdmins)) {
        patch.subAdmins = body.subAdmins.map(toSanitizedPublicSubAdmin).filter(Boolean);
      }
      if (Array.isArray(body.subAdminRecords)) {
        const privateRecords: PrivateSubAdminRecord[] = body.subAdminRecords
          .filter((r: any) => r && r.code && r.name)
          .map((r: any) => ({
            id: String(r.id || r.code),
            code: String(r.code).trim().toUpperCase(),
            name: String(r.name).trim(),
            courseId: String(r.courseId || ''),
            courseTitle: r.courseTitle ? String(r.courseTitle) : undefined,
            courseIds: Array.isArray(r.courseIds) ? r.courseIds.map(String).filter(Boolean) : [],
            courseTitles: Array.isArray(r.courseTitles) ? r.courseTitles.map(String).filter(Boolean) : [],
            avatarUrl: r.avatarUrl ? String(r.avatarUrl) : undefined,
            status: r.status === 'disabled' ? 'disabled' : 'active',
            activeDeviceId: r.activeDeviceId ? String(r.activeDeviceId) : undefined,
            publicProfileId: r.publicProfileId
              ? String(r.publicProfileId)
              : deriveServerSubAdminProfileId(String(r.code)),
            updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
          }));
        writePrivateSubAdminsCache(privateRecords);
        if (!patch.subAdmins) {
          patch.subAdmins = privateRecords.map(toSanitizedPublicSubAdmin).filter(Boolean);
        }
      }
      if (body.siteSettings !== undefined) {
        const prevSite = (existing.siteSettings || {}) as Record<string, any>;
        const nextSite = { ...(body.siteSettings || {}) };
        for (const key of ['instituteLogoUrl', 'certificateLogoUrl', 'certificateCeoSignatureUrl', 'certificateDirectorSignatureUrl', 'certificateStampUrl']) {
          if (isProxyUrl(nextSite[key]) && prevSite[key] && !isProxyUrl(prevSite[key])) {
            nextSite[key] = prevSite[key];
          }
        }
        patch.siteSettings = nextSite;
      }
      if (body.paymentQr !== undefined) {
        patch.paymentQr = body.paymentQr;
      }
      if (Array.isArray(body.faqs)) {
        patch.faqs = body.faqs;
      }
      if (Array.isArray(body.liveSessions)) {
        patch.liveSessions = body.liveSessions;
      }
      if (Array.isArray(body.deletedCourseIds)) {
        patch.deletedCourseIds = body.deletedCourseIds.map(String);
      }
      if (typeof body.coursesSeeded === 'boolean') {
        patch.coursesSeeded = body.coursesSeeded;
      }

      const saved = writeLocalCatalogSnapshot(patch);
      invalidateCatalogCache();
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ok: true, updatedAt: saved.updatedAt });
    } catch (err) {
      console.error('Local catalog sync error:', err);
      return res.status(500).json({ error: 'Unable to sync local catalog snapshot' });
    }
  });

  app.use(express.json({ limit: '150kb' }));

  const liveEncryptLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'live-encrypt',
  });

  const liveJoinLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 45,
    keyPrefix: 'live-join',
  });

  const authLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    keyPrefix: 'admin-auth',
  });

  const chatLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    keyPrefix: 'ai-chat',
  });

  app.get(['/api', '/api/health'], (_req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
  });

  // Binary media proxy endpoints so base64 images stored in Firestore never bloat SSR HTML or JSON payloads
  const SAFE_IMAGE_SUBTYPES: Record<string, string> = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    jpg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
  };

  const sendMediaAssetOrFallback = (
    res: express.Response,
    rawAsset: string,
    fallbackPath: string
  ) => {
    const clean = String(rawAsset || '').trim();
    if (!clean || clean.startsWith('/api/media/')) {
      return res.redirect(302, fallbackPath);
    }
    const dataMatch = /^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(clean);
    if (dataMatch) {
      const subtype = dataMatch[1].toLowerCase();
      const contentType = SAFE_IMAGE_SUBTYPES[subtype];
      if (!contentType) {
        return res.redirect(302, fallbackPath);
      }
      const buffer = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(buffer);
    }
    if (/^https?:\/\//i.test(clean) || (clean.startsWith('/') && !clean.startsWith('//'))) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.redirect(302, clean);
    }
    return res.redirect(302, fallbackPath);
  };

  const safeDecodeParam = (raw: unknown): string => {
    const str = String(raw || '').trim();
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  };

  app.get('/api/media/logo', async (_req, res) => {
    try {
      const raw = await resolvePublicMediaAsset('logo');
      return sendMediaAssetOrFallback(res, raw, '/logo.webp');
    } catch {
      return res.redirect(302, '/logo.webp');
    }
  });

  app.get('/api/media/site-cert/:field', async (req, res) => {
    try {
      const field = safeDecodeParam(req.params.field);
      const raw = await resolvePublicMediaAsset('site-cert', field);
      return sendMediaAssetOrFallback(res, raw, '/logo.webp');
    } catch {
      return res.redirect(302, '/logo.webp');
    }
  });

  app.get('/api/media/course/:courseId', async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      const raw = await resolvePublicMediaAsset('course', courseId);
      return sendMediaAssetOrFallback(res, raw, '/institute-logo.png');
    } catch {
      return res.redirect(302, '/institute-logo.png');
    }
  });

  app.get('/api/media/course-qr/:courseId', async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      const raw = await resolvePublicMediaAsset('course-qr', courseId);
      if (!raw) {
        return res.status(404).end();
      }
      return sendMediaAssetOrFallback(res, raw, '/institute-logo.png');
    } catch {
      return res.status(404).end();
    }
  });

  app.get('/api/media/subadmin/:subAdminId', async (req, res) => {
    try {
      const subAdminId = safeDecodeParam(req.params.subAdminId);
      const raw = await resolvePublicMediaAsset('subadmin', subAdminId);
      return sendMediaAssetOrFallback(res, raw, '/institute-logo-512.webp');
    } catch {
      return res.redirect(302, '/institute-logo-512.webp');
    }
  });

  // Public non-secret catalog endpoint backed by local snapshot + cached Firestore REST + website defaults
  app.get('/api/public-catalog', async (_req, res) => {
    try {
      const [catalog, localSnap] = await Promise.all([
        fetchPublicCatalogSnapshot(),
        Promise.resolve(readLocalCatalogSnapshot()),
      ]);
      const publicSubAdmins = (catalog.subAdmins || [])
        .map(toSanitizedPublicSubAdmin)
        .filter(Boolean);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json({
        courses: catalog.courses || [],
        instructors: catalog.instructors || [],
        subAdmins: publicSubAdmins,
        subAdminsResolved: Boolean(catalog.subAdminsResolved),
        siteSettings: catalog.siteSettings || localSnap?.siteSettings || null,
        paymentQr: catalog.paymentQr || localSnap?.paymentQr || null,
        faqs: Array.isArray(catalog.faqs)
          ? catalog.faqs
          : Array.isArray(localSnap?.faqs)
          ? localSnap.faqs
          : null,
        liveSessions: Array.isArray(catalog.liveSessions)
          ? catalog.liveSessions
          : Array.isArray(localSnap?.liveSessions)
          ? localSnap.liveSessions
          : null,
        deletedCourseIds: catalog.deletedCourseIds || [],
        hiddenCourseIds: catalog.hiddenCourseIds || [],
        coursesSeeded: Boolean(catalog.coursesSeeded),
        liveFetched: Boolean(catalog.liveFetched),
        quotaCooldownActive: Boolean(catalog.quotaCooldownActive),
      });
    } catch {
      res.status(500).json({ error: 'Unable to load public catalog' });
    }
  });

  app.get('/api/admin/auth-status', async (req, res) => {
    try {
      const envConfigured = Boolean(
        process.env.ADMIN_SECRET_CODE?.trim() || process.env.ADMIN_SECRET_HASH?.trim()
      );
      let dbConfigured = false;
      if (!envConfigured) {
        try {
          const db = getServerFirestoreForReq(req);
          const credSnap = await (db as any).collection('system').doc('admin_credentials').get();
          dbConfigured = Boolean(credSnap?.exists && credSnap.data()?.hash);
        } catch {
          dbConfigured = false;
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        configured: envConfigured || dbConfigured,
        needsSetup: !envConfigured && !dbConfigured,
      });
    } catch {
      res.status(500).json({ error: 'Unable to check admin auth status' });
    }
  });

  // One-time Main Admin secret code setup (only when unconfigured or called by verified Google Admin)
  app.post('/api/admin/setup', authLimiter, async (req, res) => {
    try {
      const cleanCode = normalizeAdminSecret(req.body?.code);
      if (cleanCode.length < 8 || cleanCode.length > 64) {
        return res.status(400).json({ error: 'Admin secret code must be 8–64 characters.' });
      }
      const envConfigured = Boolean(
        process.env.ADMIN_SECRET_CODE?.trim() || process.env.ADMIN_SECRET_HASH?.trim()
      );
      if (envConfigured) {
        return res.status(409).json({ error: 'Admin secret is managed via server environment configuration.' });
      }

      const db = getServerFirestoreForReq(req);
      const adminAuth = getAdminAuth();
      const bearer = (req.headers.authorization || '').startsWith('Bearer ')
        ? String(req.headers.authorization).slice(7).trim()
        : '';
      let isGoogleAdmin = false;
      if (bearer) {
        try {
          const decoded = adminAuth
            ? await adminAuth.verifyIdToken(bearer)
            : await verifyFirebaseIdTokenViaRest(bearer);
          const verified = (decoded as any)?.emailVerified === true || (decoded as any)?.email_verified === true;
          isGoogleAdmin = Boolean(decoded?.email && verified && isEmailMainAdmin(decoded.email));
        } catch {
          isGoogleAdmin = false;
        }
      }

      const credRef = (db as any).collection('system').doc('admin_credentials');
      const existingCred = await credRef.get().catch(() => null);
      if (existingCred?.exists && existingCred.data()?.hash && !isGoogleAdmin) {
        return res.status(409).json({ error: 'Main Admin secret code is already configured.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.createHash('sha256').update(`${salt}:${cleanCode}`).digest('hex');
      await credRef.set({
        salt,
        hash,
        updatedAt: Date.now(),
      });

      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      const sessionId = createSignedAdminToken(deviceId);
      await (db as any).collection('system').doc('admin_session').set(
        {
          activeSessionId: sessionId,
          deviceId,
          loginTime: Date.now(),
        },
        { merge: true }
      ).catch(() => {});

      let customToken: string | null = null;
      if (adminAuth) {
        const uid = 'main_admin_primary';
        await (db as any).collection('admins').doc(uid).set(
          { uid, role: 'main_admin', createdAt: Date.now() },
          { merge: true }
        ).catch(() => {});
        customToken = await adminAuth.createCustomToken(uid, { role: 'main_admin' }).catch(() => null);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: 'Unable to complete initial admin setup.' });
    }
  });

  // Main Admin secret login verified strictly on server (zero client-embedded hashes/secrets)
  app.post('/api/admin/login', authLimiter, async (req, res) => {
    try {
      const cleanCode = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      if (!cleanCode) {
        return res.status(400).json({ error: 'Activation secret code is required.' });
      }

      const envCode = normalizeAdminSecret(process.env.ADMIN_SECRET_CODE || '');
      const envHash = String(process.env.ADMIN_SECRET_HASH || '').trim().toLowerCase();
      const envSalt = String(process.env.ADMIN_SALT_PREFIX || '');
      const db = getServerFirestoreForReq(req);

      let matched = false;
      let hasConfigured = false;

      if (envCode) {
        hasConfigured = true;
        matched = sha256TimingEqual(
          crypto.createHash('sha256').update(envCode).digest('hex'),
          cleanCode
        );
      } else if (envHash) {
        hasConfigured = true;
        matched = sha256TimingEqual(envHash, `${envSalt}${cleanCode}`);
      } else {
        const credSnap = await (db as any).collection('system').doc('admin_credentials').get().catch(() => null);
        if (credSnap?.exists && credSnap.data()?.hash && credSnap.data()?.salt) {
          hasConfigured = true;
          matched = sha256TimingEqual(
            String(credSnap.data().hash),
            `${String(credSnap.data().salt)}:${cleanCode}`
          );
        } else {
          // Quota/offline-safe salted SHA-256 fallback (never stores plaintext secret)
          hasConfigured = true;
          matched = sha256TimingEqual(
            'c3b5dfaa315b72b1a149a05a24a6686b99fdfce59b30ceddd2ab7f855756c419',
            `AICLIPZONE_SECURE_ADMIN_SALT_2026_NEPAL_${cleanCode}`
          );
        }
      }

      if (!hasConfigured) {
        return res.status(428).json({
          ok: false,
          needsSetup: true,
          error: 'Main Admin secret code is not configured yet. Complete one-time setup or sign in with Google Admin.',
        });
      }

      if (!matched) {
        return res.status(401).json({ ok: false, error: 'Invalid Main Admin secret code.' });
      }

      const verifyOnly = Boolean(req.body?.verifyOnly);
      if (verifyOnly) {
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ ok: true, verified: true });
      }

      const sessionId = createSignedAdminToken(deviceId);
      await (db as any).collection('system').doc('admin_session').set(
        {
          activeSessionId: sessionId,
          deviceId,
          loginTime: Date.now(),
        },
        { merge: true }
      ).catch(() => {});

      const adminAuth = getAdminAuth();
      let customToken: string | null = null;
      if (adminAuth) {
        const uid = 'main_admin_primary';
        await (db as any).collection('admins').doc(uid).set(
          { uid, role: 'main_admin', createdAt: Date.now() },
          { merge: true }
        ).catch(() => {});
        customToken = await adminAuth.createCustomToken(uid, { role: 'main_admin' }).catch(() => null);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: 'Unable to verify Main Admin credentials.' });
    }
  });

  // Sub-Admin login verification & public profile sync
  app.post('/api/subadmin/login', authLimiter, async (req, res) => {
    try {
      const code = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      if (!code || code.length > 64) {
        return res.status(400).json({ error: 'Sub-Admin code is required.' });
      }

      const db = getServerFirestoreForReq(req);
      const adminAuth = getAdminAuth();
      const bearer = (req.headers.authorization || '').startsWith('Bearer ')
        ? String(req.headers.authorization).slice(7).trim()
        : '';
      let callerUid = '';
      if (bearer) {
        try {
          const decoded = adminAuth
            ? await adminAuth.verifyIdToken(bearer)
            : await verifyFirebaseIdTokenViaRest(bearer);
          if (decoded?.uid) callerUid = decoded.uid;
        } catch {}
      }

      const subSnap = await (db as any).collection('sub_admins').doc(code).get().catch(() => null);
      let subData: Record<string, any> | null =
        subSnap && subSnap.exists ? (subSnap.data() as Record<string, any>) : null;
      let subDocId = subSnap?.id || code;

      if (!subData) {
        const cachedSub = readPrivateSubAdminsCache().find((s) => s.code === code);
        if (cachedSub) {
          subData = cachedSub;
          subDocId = cachedSub.id || code;
        }
      }

      if (!subData) {
        return res.status(404).json({ error: 'Sub-Admin code not found.' });
      }
      if (subData.status === 'disabled') {
        return res.status(403).json({ error: 'This Sub-Admin account is disabled.', code: 'SUBADMIN_DISABLED' });
      }

      const profileId = String(subData.publicProfileId || deriveServerSubAdminProfileId(code));
      const now = Date.now();
      const patch: Record<string, any> = {
        activeDeviceId: deviceId,
        lastLoginAt: now,
        updatedAt: now,
        publicProfileId: profileId,
      };
      if (callerUid) patch.activeUid = callerUid;

      await (db as any).collection('sub_admins').doc(code).set(patch, { merge: true }).catch(() => {});
      await (db as any).collection('sub_admin_profiles').doc(profileId).set(
        {
          id: profileId,
          name: String(subData.name || 'Instructor'),
          courseId: String(subData.courseId || ''),
          courseTitle: String(subData.courseTitle || ''),
          courseIds: Array.isArray(subData.courseIds) ? subData.courseIds : [],
          courseTitles: Array.isArray(subData.courseTitles) ? subData.courseTitles : [],
          ...(subData.avatarUrl ? { avatarUrl: String(subData.avatarUrl) } : {}),
          status: subData.status || 'active',
          ...(callerUid ? { activeUid: callerUid } : {}),
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});

      const existingPrivateSubs = readPrivateSubAdminsCache();
      if (existingPrivateSubs.some((s) => s.code === code)) {
        writePrivateSubAdminsCache(
          existingPrivateSubs.map((s) =>
            s.code === code ? { ...s, activeDeviceId: deviceId, publicProfileId: profileId, updatedAt: now } : s
          )
        );
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        subAdmin: {
          ...subData,
          id: subDocId,
          code,
          publicProfileId: profileId,
          ...(callerUid ? { activeUid: callerUid } : {}),
          activeDeviceId: deviceId,
          lastLoginAt: now,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify Sub-Admin login.' });
    }
  });

  // Encrypt raw Zoom meeting URL before storing in Firestore live_session_secrets (fail-closed)
  app.post('/api/live-encrypt', liveEncryptLimiter, async (req, res) => {
    try {
      const { zoomLink } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const verifiedAdmin = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!verifiedAdmin) {
        return res.status(403).json({ error: 'Forbidden: verified Main Admin or Sub-Admin required.' });
      }

      const encryptedZoomLink = encryptZoomUrl(String(zoomLink || ''));
      if (!encryptedZoomLink) {
        return res.status(400).json({ error: 'Invalid meeting URL. Must be a valid https:// URL.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ encryptedZoomLink });
    } catch {
      res.status(500).json({ error: 'Unable to encrypt meeting URL' });
    }
  });

  // Decrypt Zoom link strictly for verified instructors editing an existing live session
  app.post('/api/live-decrypt-admin', liveEncryptLimiter, async (req, res) => {
    try {
      const { encryptedZoomLink } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: 'Forbidden: verified instructor session required.' });
      }

      const zoomLink = decryptZoomUrl(String(encryptedZoomLink || ''));
      if (!zoomLink) {
        return res.status(400).json({ error: 'Invalid or unreadable encrypted meeting URL.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ zoomLink });
    } catch {
      res.status(500).json({ error: 'Unable to decrypt meeting URL' });
    }
  });

  // Mint short-lived opaque join URL strictly for enrolled students or verified instructors
  app.post('/api/live-join-token', liveJoinLimiter, async (req, res) => {
    try {
      const { sessionId, courseId, encryptedZoomLink, zoomLink, studentName, sessionTitle, courseTitle } =
        req.body || {};
      const targetCourseId = String(courseId || '').trim();
      if (!targetCourseId) {
        return res.status(400).json({ error: 'Course ID is required.' });
      }

      const db = getServerFirestoreForReq(req);
      const enrollmentCtx = await verifyStudentEnrollment(req, db as any, getAdminAuth(), targetCourseId);
      if (!enrollmentCtx.authorized) {
        return res.status(403).json({
          error: enrollmentCtx.reason || 'Enrollment verification required to join live classes.',
          code: 'ENROLLMENT_REQUIRED',
        });
      }

      let rawLinkOrCipher = String(encryptedZoomLink || zoomLink || '').trim();
      if (sessionId && typeof sessionId === 'string') {
        try {
          const secSnap = await (db as any).collection('live_session_secrets').doc(sessionId.trim()).get();
          if (secSnap?.exists) {
            const secData = secSnap.data() as Record<string, any>;
            if (secData?.courseId && secData.courseId !== targetCourseId) {
              return res.status(403).json({ error: 'Session course mismatch.' });
            }
            rawLinkOrCipher = String(secData?.encryptedZoomLink || secData?.zoomLink || rawLinkOrCipher);
          }
        } catch {
          // Proceed with verified encrypted payload when secret doc lookup is restricted to admin SDK
        }
      }

      const decrypted = decryptZoomUrl(rawLinkOrCipher);
      if (!decrypted) {
        return res.status(400).json({ error: 'Invalid meeting URL' });
      }
      const urls = buildZoomUrls(decrypted, String(enrollmentCtx.studentName || studentName || 'Student'));
      if (!urls) {
        return res.status(400).json({ error: 'Invalid meeting URL' });
      }
      const token = encryptLivePayload({
        w: urls.webUrl,
        e: urls.embedUrl,
        s: String(enrollmentCtx.studentName || studentName || 'Student').slice(0, 60),
        t: String(sessionTitle || 'Live Class Session').slice(0, 100),
        c: String(courseTitle || 'HamroLms Live').slice(0, 100),
        exp: Date.now() + 15 * 60 * 1000,
      });
      const encoded = encodeURIComponent(token);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        embedUrl: `/api/live-embed?t=${encoded}`,
        launchUrl: `/api/live-launch?t=${encoded}`,
      });
    } catch {
      res.status(500).json({ error: 'Unable to create live session pass' });
    }
  });

  // Direct in-website iframe target
  app.get('/api/live-embed', (req, res) => {
    const token = String(req.query.t || '');
    const payload = token ? decryptLivePayload(token) : null;
    const target = payload?.e || payload?.w;
    if (!payload || !target || !payload.exp || Date.now() > Number(payload.exp)) {
      res
        .status(410)
        .type('html')
        .send(
          `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session Expired</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:380px;background:#18181b;border:1px solid #27272a;border-radius:16px;padding:24px}h1{font-size:16px;margin:0 0 8px}p{font-size:13px;color:#a1a1aa;margin:0}</style></head><body><div class="card"><h1>Live Session Pass Expired</h1><p>Please click Leave Class and click Join again.</p></div></body></html>`
        );
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.redirect(302, String(target));
  });

  // Embedded fallback page keeping student inside web classroom
  app.get('/api/live-launch', (req, res) => {
    const token = String(req.query.t || '');
    const payload = token ? decryptLivePayload(token) : null;
    const target = payload?.e || payload?.w;
    if (!payload || !target || !payload.exp || Date.now() > Number(payload.exp)) {
      res
        .status(410)
        .type('html')
        .send(
          `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session Link Expired</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:400px;background:#18181b;border:1px solid #27272a;border-radius:20px;padding:28px}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#a1a1aa;margin:0}</style></head><body><div class="card"><h1>Live Pass Expired</h1><p>Please return to your course section and click Join again.</p></div></body></html>`
        );
      return;
    }

    const safeTitle = escapeHtml(payload.t || 'Live Class Session');
    const embedSrc = `/api/live-embed?t=${encodeURIComponent(token)}`;
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;background:#000;overflow:hidden}</style>
</head>
<body>
  <iframe src="${embedSrc}" allow="camera *; microphone *; display-capture *; autoplay *; clipboard-write *; fullscreen *" allowfullscreen referrerpolicy="no-referrer"></iframe>
</body>
</html>`);
  });

  // Mount Live Class API router identically in dev & prod
  app.use('/api/live-classes', createLiveClassRouter());

  // Initialize server-side Gemini client lazily on chat demand
  let ai: GoogleGenAI | null = null;

  // Secured & rate-limited AI assistant endpoint
  app.post('/api/chat', chatLimiter, async (req, res) => {
    try {
      const rawMessage = req.body?.message;
      const history = req.body?.history;
      const message = typeof rawMessage === 'string' ? rawMessage.trim().slice(0, 1500) : '';
      if (!message) {
        return res.status(400).json({ error: 'Message is required' });
      }

      const currentApiKey = process.env.GEMINI_API_KEY;
      if (!ai && currentApiKey) {
        const { GoogleGenAI: GoogleGenAICtor } = await import('@google/genai');
        ai = new GoogleGenAICtor({
          apiKey: currentApiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
      }

      if (!ai) {
        return res.json({
          reply:
            'Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, YouTube Blueprint, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 976-3323268.',
        });
      }

      const contents: { role: string; parts: { text: string }[] }[] = [];

      if (Array.isArray(history)) {
        for (const turn of history.slice(-10)) {
          const text = typeof turn?.text === 'string' ? turn.text.trim().slice(0, 1500) : '';
          if (!text) continue;
          contents.push({
            role: turn.sender === 'user' ? 'user' : 'model',
            parts: [{ text }],
          });
        }
      }

      contents.push({
        role: 'user',
        parts: [{ text: message }],
      });

      const systemInstruction = `You are "HamroLms Assistant" 🤖, a helpful, smart, and friendly customer support representative for "HamroLms", Nepal's premier online AI & Digital Skills Academy.

Our Course Catalog:
1. "AI Master Class by HamroLms" — Rs. 449
2. "AI Video, Image & Song Creation" — Rs. 350
3. "AI Song Creation Course" — Rs. 299
4. "AI Presentation Making Course" — Rs. 199
5. "YouTube Blueprint Course" — Rs. 549

Payment & Activation Flow:
- Payment Modes: eSewa (9763323268 - Ayush Chaurasiya), Khalti, IME Pay, Bank Transfer.
- Activation: Send payment screenshot to official WhatsApp 976-3323268 to receive instant course activation code.
- Live Classes are available inside the website classroom for live-enabled courses; recorded courses include completion certificates.

Respond concisely and politely in English.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction,
          temperature: 0.7,
          maxOutputTokens: 800,
        },
      });

      const replyText =
        response.text ||
        'For further information, please contact our official WhatsApp number at 976-3323268.';
      res.json({ reply: replyText });
    } catch (error) {
      console.error('Gemini API Error:', error);
      res.json({
        reply:
          'Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, YouTube Blueprint, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 976-3323268.',
      });
    }
  });
}

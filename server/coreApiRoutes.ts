import crypto from 'crypto';
import express, { type Express } from 'express';
import type { GoogleGenAI } from '@google/genai';
import {
  buildZoomUrls,
  createSignedAdminToken,
  createSignedSubAdminToken,
  decryptLivePayload,
  decryptZoomUrl,
  encryptLivePayload,
  encryptZoomUrl,
  escapeHtml,
  securityHeadersMiddleware,
} from './liveCrypto.ts';
import {
  createRateLimiter,
  isActivationKeyExpiredServer,
  isEmailMainAdmin,
  isSubAdminAllowedForCourse,
  verifyAdminIdentity,
  verifyCallerFirebaseUser,
  verifyStudentEnrollment,
} from './authAndEnrollment.ts';
import { createLiveClassRouter } from './liveClassRoutes.ts';
import { mintRoomToken } from './liveRoomHub.ts';
import {
  isGoogleMeetUrl,
  extractGoogleMeetCode,
} from './googleMeetService.ts';
import { ensureFirebaseAdminReady, getAdminAuth, getAdminDb } from './firebaseAdmin.ts';
import { createRestFirestore, verifyFirebaseIdTokenViaRest } from './firestoreRest.ts';
import { mountSeoRoutes } from './seoRoutes.ts';
import {
  readLocalCatalogSnapshot,
  writeLocalCatalogSnapshot,
  readPrivateSubAdminsCache,
  writePrivateSubAdminsCache,
  readPrivateAdminCreds,
  writePrivateAdminCreds,
  getPrivateCourseContent,
  writePrivateCourseContent,
  deletePrivateCourseContent,
  getPrivateLiveSecret,
  writePrivateLiveSecret,
  deletePrivateLiveSecret,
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
  const rawId = String(item.id || '').trim();
  const safeId = String(
    item.publicProfileId ||
      (rawId.startsWith('subprof_')
        ? rawId
        : deriveServerSubAdminProfileId(item.code || rawId || item.name)) ||
      rawId
  );
  let cleanPaymentConfig: Record<string, any> | undefined;
  if (item.paymentConfig && typeof item.paymentConfig === 'object') {
    const pc = item.paymentConfig as Record<string, any>;
    const out: Record<string, any> = {};
    for (const k of ['esewaId', 'accountName', 'whatsappNumber', 'bankName', 'bankAccountNo', 'bankBranch', 'paymentInstruction']) {
      if (typeof pc[k] === 'string' && pc[k].trim()) out[k] = pc[k].trim();
    }
    if (typeof pc.qrImageUrl === 'string' && pc.qrImageUrl.trim() && !/^\s*data:image\//i.test(pc.qrImageUrl)) {
      out.qrImageUrl = pc.qrImageUrl.trim();
    }
    if (typeof pc.updatedAt === 'number' && Number.isFinite(pc.updatedAt)) {
      out.updatedAt = pc.updatedAt;
    }
    if (Object.keys(out).some((k) => k !== 'updatedAt')) {
      cleanPaymentConfig = out;
    }
  }
  return {
    id: safeId,
    publicProfileId: safeId,
    name: String(item.name).trim(),
    courseId: String(item.courseId || courseIds[0] || ''),
    courseTitle: String(item.courseTitle || courseTitles[0] || ''),
    courseIds,
    courseTitles,
    ...(item.avatarUrl ? { avatarUrl: String(item.avatarUrl) } : {}),
    ...(cleanPaymentConfig ? { paymentConfig: cleanPaymentConfig } : {}),
    ...(typeof item.updatedAt === 'number' ? { updatedAt: item.updatedAt } : {}),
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

        if (body.courseContents && typeof body.courseContents === 'object') {
          const entries = Object.entries(body.courseContents as Record<string, any>);
          const adminDb = getAdminDb();
          for (const [cid, contentVal] of entries) {
            if (!allowedIds.has(String(cid))) {
              return res.status(403).json({ error: 'Forbidden: Course content outside Sub-Admin scope.' });
            }
            const savedContent = writePrivateCourseContent(String(cid), contentVal || {});
            if (adminDb) {
              await adminDb
                .collection('course_contents')
                .doc(String(cid))
                .set(savedContent, { merge: true })
                .catch(() => {});
            }
          }
          didAllowedMutation = true;
        }

        if (body.liveSessionSecrets && typeof body.liveSessionSecrets === 'object') {
          for (const [sid, secVal] of Object.entries(body.liveSessionSecrets as Record<string, any>)) {
            const cId = String(secVal?.courseId || '').trim();
            if (!cId || !allowedIds.has(cId)) {
              return res.status(403).json({ error: 'Forbidden: Live session secret outside Sub-Admin scope.' });
            }
            if (secVal?.encryptedZoomLink) {
              writePrivateLiveSecret({
                sessionId: String(sid),
                courseId: cId,
                encryptedZoomLink: String(secVal.encryptedZoomLink),
              });
            }
          }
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

      if (body.courseContents && typeof body.courseContents === 'object') {
        const adminDb = getAdminDb();
        for (const [cid, contentVal] of Object.entries(body.courseContents as Record<string, any>)) {
          if (!cid) continue;
          const savedContent = writePrivateCourseContent(String(cid), contentVal || {});
          if (adminDb) {
            await adminDb
              .collection('course_contents')
              .doc(String(cid))
              .set(savedContent, { merge: true })
              .catch(() => {});
          }
        }
      }

      if (body.liveSessionSecrets && typeof body.liveSessionSecrets === 'object') {
        for (const [sid, secVal] of Object.entries(body.liveSessionSecrets as Record<string, any>)) {
          if (sid && secVal?.encryptedZoomLink) {
            writePrivateLiveSecret({
              sessionId: String(sid),
              courseId: String(secVal.courseId || ''),
              encryptedZoomLink: String(secVal.encryptedZoomLink),
            });
          }
        }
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
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(buffer);
    }
    if (/^https?:\/\//i.test(clean) || (clean.startsWith('/') && !clean.startsWith('//'))) {
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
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
      return sendMediaAssetOrFallback(res, raw, '/institute-logo-512.webp');
    } catch {
      return res.redirect(302, '/institute-logo-512.webp');
    }
  });

  app.get('/api/media/course-qr/:courseId', async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      const raw = await resolvePublicMediaAsset('course-qr', courseId);
      if (!raw) {
        return res.status(404).end();
      }
      return sendMediaAssetOrFallback(res, raw, '/institute-logo-512.webp');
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
  app.get('/api/public-catalog', async (req, res) => {
    try {
      const forceFresh = String(req.query?.fresh || '') === '1';
      const [catalog, localSnap] = await Promise.all([
        fetchPublicCatalogSnapshot({ forceFresh }),
        Promise.resolve(readLocalCatalogSnapshot()),
      ]);
      const publicSubAdmins = (catalog.subAdmins || [])
        .map(toSanitizedPublicSubAdmin)
        .filter(Boolean);
      if (forceFresh) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      } else if (catalog.liveFetched && !catalog.quotaCooldownActive) {
        res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=21600, stale-while-revalidate=86400');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
        res.setHeader('CDN-Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      }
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
      const localCredsConfigured = Boolean(readPrivateAdminCreds()?.hash);
      let dbConfigured = false;
      if (!envConfigured && !localCredsConfigured) {
        try {
          const db = getServerFirestoreForReq(req);
          const credSnap = await (db as any).collection('system').doc('admin_credentials').get();
          dbConfigured = Boolean(credSnap?.exists && credSnap.data()?.hash);
        } catch {
          dbConfigured = false;
        }
      }
      const configured = envConfigured || localCredsConfigured || dbConfigured;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        configured,
        needsSetup: !configured,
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
      const caller = await verifyCallerFirebaseUser(req, adminAuth);
      const isGoogleAdmin = Boolean(
        caller?.email && caller.emailVerified && isEmailMainAdmin(caller.email)
      );

      const localCreds = readPrivateAdminCreds();
      if (localCreds?.hash && !isGoogleAdmin) {
        return res.status(409).json({ error: 'Main Admin secret code is already configured.' });
      }

      const credRef = (db as any).collection('system').doc('admin_credentials');
      const existingCred = await credRef.get().catch(() => null);
      if (existingCred?.exists && existingCred.data()?.hash && !isGoogleAdmin) {
        return res.status(409).json({ error: 'Main Admin secret code is already configured.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.createHash('sha256').update(`${salt}:${cleanCode}`).digest('hex');
      const now = Date.now();
      writePrivateAdminCreds({ salt, hash, updatedAt: now });
      await credRef
        .set({
          salt,
          hash,
          updatedAt: now,
        })
        .catch(() => {});

      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      const sessionId = createSignedAdminToken(deviceId);
      await (db as any)
        .collection('system')
        .doc('admin_session')
        .set(
          {
            activeSessionId: sessionId,
            deviceId,
            loginTime: now,
          },
          { merge: true }
        )
        .catch(() => {});

      let customToken: string | null = null;
      if (adminAuth) {
        const uid = 'main_admin_primary';
        await (db as any)
          .collection('admins')
          .doc(uid)
          .set({ uid, role: 'main_admin', createdAt: now }, { merge: true })
          .catch(() => {});
        customToken = await adminAuth.createCustomToken(uid, { role: 'main_admin' }).catch(() => null);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: 'Unable to complete initial admin setup.' });
    }
  });

  // Main Admin secret login verified strictly on server (zero hardcoded client/server secrets)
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
          const localCreds = readPrivateAdminCreds();
          if (localCreds?.hash && localCreds?.salt) {
            hasConfigured = true;
            matched = sha256TimingEqual(localCreds.hash, `${localCreds.salt}:${cleanCode}`);
          }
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
      const adminDb = getAdminDb();
      if (adminDb) {
        await adminDb
          .collection('system')
          .doc('admin_session')
          .set(
            {
              activeSessionId: sessionId,
              deviceId,
              loginTime: Date.now(),
            },
            { merge: true }
          )
          .catch(() => {});
      }

      const adminAuth = getAdminAuth();
      let customToken: string | null = null;
      if (adminAuth) {
        const uid = 'main_admin_primary';
        await (db as any)
          .collection('admins')
          .doc(uid)
          .set({ uid, role: 'main_admin', createdAt: Date.now() }, { merge: true })
          .catch(() => {});
        customToken = await adminAuth.createCustomToken(uid, { role: 'main_admin' }).catch(() => null);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: 'Unable to verify Main Admin credentials.' });
    }
  });

  // Optional guest Firebase custom token endpoint when Anonymous Sign-In is disabled in Firebase Console (requires Admin SDK)
  app.post('/api/auth/guest-token', authLimiter, async (req, res) => {
    try {
      const adminAuth = getAdminAuth();
      if (!adminAuth) {
        return res.status(503).json({
          ok: false,
          code: 'SERVER_CONFIG_REQUIRED',
          error: 'Firebase Anonymous Sign-In is disabled and server Admin SDK credentials are not configured.',
        });
      }
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      if (!deviceId) {
        return res.status(400).json({ ok: false, error: 'Device identifier is required.' });
      }
      const guestUid = `stu_${crypto.randomBytes(12).toString('hex')}`;
      const customToken = await adminAuth.createCustomToken(guestUid, { role: 'student_guest' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, customToken, uid: guestUid });
    } catch {
      res.status(500).json({ ok: false, error: 'Unable to initialize guest authentication session.' });
    }
  });

  // Sub-Admin login verification, signed token issuance & public profile sync
  app.post('/api/subadmin/login', authLimiter, async (req, res) => {
    try {
      const code = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      if (!code || code.length > 64) {
        return res.status(400).json({ error: 'Sub-Admin code is required.' });
      }

      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminAuth = getAdminAuth();
      const hasBearer = Boolean((req.headers.authorization || '').startsWith('Bearer '));
      const caller = await verifyCallerFirebaseUser(req, adminAuth);
      if (hasBearer && !caller) {
        return res.status(401).json({ error: 'Invalid or expired authentication token.' });
      }
      const callerUid = caller?.uid || '';

      let subSnap: any = null;
      let dbReadError: unknown = null;
      try {
        subSnap = await (db as any).collection('sub_admins').doc(code).get();
      } catch (err) {
        dbReadError = err;
      }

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
        if (dbReadError && !adminDb) {
          return res.status(503).json({
            error: 'Sub-Admin verification requires Firebase Admin SDK credentials (FIREBASE_SERVICE_ACCOUNT_JSON) on the server, or Anonymous Sign-In enabled in Firebase Console.',
            code: 'SERVER_CONFIG_REQUIRED',
          });
        }
        return res.status(404).json({ error: 'Sub-Admin code not found.' });
      }
      if (subData.status === 'disabled') {
        return res.status(403).json({ error: 'This Sub-Admin account is disabled.', code: 'SUBADMIN_DISABLED' });
      }

      const courseIds: string[] = Array.isArray(subData.courseIds)
        ? subData.courseIds.map(String).filter(Boolean)
        : [];
      if (subData.courseId && !courseIds.includes(String(subData.courseId))) {
        courseIds.unshift(String(subData.courseId));
      }

      let customToken: string | null = null;
      let effectiveUid = callerUid;
      if (!effectiveUid && adminAuth) {
        const safeSubUid = `subadmin_${code.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64)}`;
        customToken = await adminAuth
          .createCustomToken(safeSubUid, { role: 'sub_admin', subAdminCode: code })
          .catch(() => null);
        if (customToken) {
          effectiveUid = safeSubUid;
        }
      }

      const profileId = String(subData.publicProfileId || deriveServerSubAdminProfileId(code));
      const now = Date.now();
      const patch: Record<string, any> = {
        activeDeviceId: deviceId,
        lastLoginAt: now,
        updatedAt: now,
        publicProfileId: profileId,
      };
      if (effectiveUid) patch.activeUid = effectiveUid;

      const writeDb = (adminDb || db) as any;
      await writeDb.collection('sub_admins').doc(code).set(patch, { merge: true }).catch(() => {});
      await writeDb
        .collection('sub_admin_profiles')
        .doc(profileId)
        .set(
          {
            id: profileId,
            name: String(subData.name || 'Instructor'),
            courseId: String(subData.courseId || courseIds[0] || ''),
            courseTitle: String(subData.courseTitle || ''),
            courseIds,
            courseTitles: Array.isArray(subData.courseTitles) ? subData.courseTitles : [],
            ...(subData.avatarUrl ? { avatarUrl: String(subData.avatarUrl) } : {}),
            status: subData.status || 'active',
            ...(effectiveUid ? { activeUid: effectiveUid } : {}),
            updatedAt: now,
          },
          { merge: true }
        )
        .catch(() => {});

      if (effectiveUid && adminDb) {
        await adminDb
          .collection('sub_admin_uid_links')
          .doc(effectiveUid)
          .set(
            {
              uid: effectiveUid,
              subAdminCode: code,
              courseId: String(subData.courseId || courseIds[0] || ''),
              courseIds,
              status: subData.status || 'active',
              updatedAt: now,
            },
            { merge: true }
          )
          .catch(() => {});
      }

      const existingPrivateSubs = readPrivateSubAdminsCache();
      if (existingPrivateSubs.some((s) => s.code === code)) {
        writePrivateSubAdminsCache(
          existingPrivateSubs.map((s) =>
            s.code === code ? { ...s, activeDeviceId: deviceId, publicProfileId: profileId, updatedAt: now } : s
          )
        );
      }

      const subToken = createSignedSubAdminToken(
        code,
        deviceId,
        courseIds,
        String(subData.name || 'Instructor')
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        subToken,
        customToken,
        subAdmin: {
          ...subData,
          id: subDocId,
          code,
          courseIds,
          publicProfileId: profileId,
          ...(effectiveUid ? { activeUid: effectiveUid } : {}),
          activeDeviceId: deviceId,
          lastLoginAt: now,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify Sub-Admin login.' });
    }
  });

  app.post('/api/subadmin/logout', authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (adminCtx?.role === 'sub_admin' && adminCtx.subAdminCode) {
        const writeDb = (adminDb || db) as any;
        await writeDb
          .collection('sub_admins')
          .doc(adminCtx.subAdminCode)
          .set({ activeDeviceId: '', activeUid: '', updatedAt: Date.now() }, { merge: true })
          .catch(() => {});
        const existingPrivateSubs = readPrivateSubAdminsCache();
        if (existingPrivateSubs.some((s) => s.code === adminCtx.subAdminCode)) {
          writePrivateSubAdminsCache(
            existingPrivateSubs.map((s) =>
              s.code === adminCtx.subAdminCode ? { ...s, activeDeviceId: '', updatedAt: Date.now() } : s
            )
          );
        }
      }
      if (caller?.uid && adminDb) {
        await adminDb.collection('sub_admin_uid_links').doc(caller.uid).delete().catch(() => {});
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to log out Sub-Admin session.' });
    }
  });

  // Protected course media content endpoint (never returned in public catalog or SSR HTML)
  app.get('/api/courses/:courseId/content', liveJoinLimiter, async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      if (!courseId || courseId.length > 200) {
        return res.status(400).json({ error: 'Invalid course ID.' });
      }

      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const readDb = (adminDb || db) as any;

      const courseSnap = await readDb.collection('courses').doc(courseId).get().catch(() => null);
      const localSnap = readLocalCatalogSnapshot();
      const localCourse = Array.isArray(localSnap?.courses)
        ? localSnap.courses.find((c: any) => c && String(c.id) === courseId)
        : null;
      const courseData = courseSnap?.exists ? (courseSnap.data() as Record<string, any>) : localCourse;

      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      const isAuthorizedManager = Boolean(
        adminCtx && (adminCtx.role === 'main_admin' || isSubAdminAllowedForCourse(adminCtx, courseId))
      );

      if (!isAuthorizedManager) {
        if (courseData && (courseData.isHidden === true || String(courseData.isHidden || '').toLowerCase() === 'true')) {
          return res.status(404).json({ error: 'Course not found.' });
        }
        const isFreeCourse = Boolean(courseData?.isFree === true);
        if (!isFreeCourse) {
          const enrollmentCtx = await verifyStudentEnrollment(req, db as any, getAdminAuth(), courseId);
          if (!enrollmentCtx.authorized) {
            return res.status(403).json({
              error: enrollmentCtx.reason || 'Enrollment verification required to access course videos and PDFs.',
              code: 'ENROLLMENT_REQUIRED',
            });
          }
        }
      }

      const contentSnap = await readDb.collection('course_contents').doc(courseId).get().catch(() => null);
      const contentDoc = contentSnap?.exists ? (contentSnap.data() as Record<string, any>) : null;
      const privateLocal = getPrivateCourseContent(courseId);

      const rawVideos = Array.isArray(contentDoc?.videos) && contentDoc.videos.length > 0
        ? contentDoc.videos
        : Array.isArray(privateLocal?.videos) && privateLocal.videos.length > 0
        ? privateLocal.videos
        : Array.isArray(courseData?.videos)
        ? courseData.videos
        : [];
      const rawPdfs = Array.isArray(contentDoc?.pdfs) && contentDoc.pdfs.length > 0
        ? contentDoc.pdfs
        : Array.isArray(privateLocal?.pdfs) && privateLocal.pdfs.length > 0
        ? privateLocal.pdfs
        : Array.isArray(courseData?.pdfs)
        ? courseData.pdfs
        : [];

      const videos = rawVideos
        .filter((v: any) => v && v.title && v.videoUrl)
        .map((v: any) => ({
          title: String(v.title),
          duration: v.duration ? String(v.duration) : '',
          videoUrl: String(v.videoUrl),
          ...(v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}),
        }));
      const pdfs = rawPdfs
        .filter((p: any) => p && p.title && (p.url || p.pdfUrl))
        .map((p: any) => ({
          title: String(p.title),
          url: String(p.url || p.pdfUrl),
          ...(p.fileSize ? { fileSize: String(p.fileSize) } : {}),
          ...(p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}),
        }));

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.json({ ok: true, courseId, videos, pdfs });
    } catch {
      res.status(500).json({ error: 'Unable to load course content.' });
    }
  });

  // Server-verified student activation key claim (replaces client unauthenticated writes)
  app.post('/api/activation-keys/claim', authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: 'Authentication required to activate a course key.' });
      }
      const adminDb = getAdminDb();
      if (!adminDb && caller.isAnonymous) {
        return res.status(403).json({
          error: 'Please sign in with Google to activate and link your course code.',
          code: 'GOOGLE_SIGNIN_REQUIRED',
        });
      }

      const cleanCode = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      const cleanStudentName = String(req.body?.studentName || caller.name || '').trim().slice(0, 80);
      if (!cleanCode || cleanCode.length < 4 || cleanCode.length > 64) {
        return res.status(400).json({ error: 'Valid activation key is required.' });
      }
      if (!deviceId) {
        return res.status(400).json({ error: 'Device identifier is required.' });
      }

      const db = (adminDb || getServerFirestoreForReq(req)) as any;
      const keyRef = db.collection('activation_keys').doc(cleanCode);
      let keySnap;
      try {
        keySnap = await keyRef.get();
      } catch (readErr: any) {
        const msg = String(readErr?.message || '');
        console.warn('[activation-keys/claim] get failed:', msg);
        if (/PERMISSION_DENIED|insufficient permissions/i.test(msg)) {
          return res.status(409).json({
            error: 'This activation code is already linked to another Gmail account or device.',
            code: 'KEY_OWNED_BY_OTHER',
          });
        }
        return res.status(503).json({
          error: 'Activation server cannot access database right now. Please try again.',
          code: 'SERVER_CONFIG_REQUIRED',
        });
      }

      if (!keySnap?.exists) {
        return res.status(404).json({ error: 'Invalid activation key. Please check the code and try again.' });
      }

      const keyData = keySnap.data() as Record<string, any>;
      if (keyData.status === 'deleted') {
        return res.status(404).json({ error: 'This activation key has been revoked.' });
      }

      const now = Date.now();
      const durationMs =
        keyData.duration === '1day'
          ? 24 * 60 * 60 * 1000
          : keyData.duration === '1month'
          ? 30 * 24 * 60 * 60 * 1000
          : 365 * 24 * 60 * 60 * 1000;
      const computedExpiresAt = Number(keyData.expiresAt || (keyData.claimedAt ? Number(keyData.claimedAt) + durationMs : now + durationMs));
      if (keyData.status === 'expired' || isActivationKeyExpiredServer({ ...keyData, expiresAt: computedExpiresAt }, now)) {
        if (keyData.status !== 'expired') {
          await keyRef.set({ status: 'expired', expiresAt: computedExpiresAt }, { merge: true }).catch(() => {});
        }
        return res.status(400).json({ error: 'This activation key has expired.', code: 'KEY_EXPIRED' });
      }

      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : '';
      const keyClaimedEmailLower = keyData.claimedByEmail ? String(keyData.claimedByEmail).toLowerCase().trim() : '';

      if (keyData.status === 'used') {
        const sameDevice = !keyData.activeDeviceId || keyData.activeDeviceId === deviceId;
        const sameOwner =
          keyData.claimedByUid === caller.uid ||
          keyData.originalOwnerUid === caller.uid ||
          Boolean(caller.emailVerified && callerEmailLower && keyClaimedEmailLower && callerEmailLower === keyClaimedEmailLower);
        if (!sameDevice && !sameOwner) {
          return res.status(409).json({
            error: 'This activation code is currently active on another device. Log out on the old device first.',
            code: 'DEVICE_CONFLICT',
          });
        }
      }

      const resolvedName = String(
        keyData.studentName || cleanStudentName || caller.name || 'Enrolled Student'
      ).trim().slice(0, 120) || 'Enrolled Student';
      const resolvedClaimedName = String(
        keyData.claimedByName || cleanStudentName || caller.name || 'Enrolled Student'
      ).trim().slice(0, 120) || 'Enrolled Student';

      const updatePayload: Record<string, any> = {
        status: 'used',
        claimedByUid: caller.uid,
        originalOwnerUid: keyData.originalOwnerUid || caller.uid,
        claimedByEmail: callerEmailLower || keyClaimedEmailLower || null,
        studentName: resolvedName,
        claimedByName: resolvedClaimedName,
        claimedAt: keyData.claimedAt || now,
        activeDeviceId: deviceId,
        deviceClaimedAt: now,
        expiresAt: computedExpiresAt,
        forceLogoutAt: null,
      };

      try {
        await keyRef.set(updatePayload, { merge: true });
      } catch (writeErr: any) {
        const msg = String(writeErr?.message || '');
        console.warn('[activation-keys/claim] set failed:', msg);
        if (/PERMISSION_DENIED|insufficient permissions/i.test(msg)) {
          return res.status(409).json({
            error: 'This activation code is already linked to another Gmail account.',
            code: 'KEY_OWNED_BY_OTHER',
          });
        }
        return res.status(503).json({
          error: 'Unable to save activation key right now. Please try again.',
          code: 'SERVER_CONFIG_REQUIRED',
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        key: {
          id: cleanCode,
          code: cleanCode,
          ...keyData,
          ...updatePayload,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to activate key.' });
    }
  });

  app.post('/api/activation-keys/release', authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim();
      const logoutOnly = Boolean(req.body?.logoutOnly);
      const rawCodes = Array.isArray(req.body?.codes)
        ? req.body.codes
        : req.body?.code
        ? [req.body.code]
        : [];
      const codes: string[] = Array.from(
        new Set<string>(rawCodes.map((c: unknown) => normalizeAdminSecret(c)).filter(Boolean))
      ).slice(0, 30);

      if (codes.length === 0) {
        return res.status(400).json({ error: 'At least one activation code is required.' });
      }

      const db = (getAdminDb() || getServerFirestoreForReq(req)) as any;
      const released: string[] = [];

      for (const code of codes) {
        const keyRef = db.collection('activation_keys').doc(code);
        const snap = await keyRef.get().catch(() => null);
        if (!snap?.exists) continue;
        const data = snap.data() as Record<string, any>;
        const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : '';
        const keyEmailLower = data.claimedByEmail ? String(data.claimedByEmail).toLowerCase().trim() : '';
        const canRelease =
          data.claimedByUid === caller.uid ||
          data.originalOwnerUid === caller.uid ||
          Boolean(caller.emailVerified && callerEmailLower && keyEmailLower && callerEmailLower === keyEmailLower) ||
          (Boolean(deviceId) && data.activeDeviceId === deviceId);
        if (!canRelease) continue;

        const patch: Record<string, any> = { activeDeviceId: '' };
        if (!logoutOnly) {
          patch.claimedByUid = '';
        }
        await keyRef.set(patch, { merge: true }).catch(() => {});
        released.push(code);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, released });
    } catch {
      res.status(500).json({ error: 'Unable to release activation key.' });
    }
  });

  app.post('/api/activation-keys/sync-device', authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const code = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      if (!code) return res.status(400).json({ error: 'Activation code is required.' });

      const db = (getAdminDb() || getServerFirestoreForReq(req)) as any;
      const keyRef = db.collection('activation_keys').doc(code);
      const snap = await keyRef.get().catch(() => null);
      if (!snap?.exists) return res.status(404).json({ error: 'Key not found.' });

      const data = snap.data() as Record<string, any>;
      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : '';
      const keyEmailLower = data.claimedByEmail ? String(data.claimedByEmail).toLowerCase().trim() : '';
      const isOwner =
        data.claimedByUid === caller.uid ||
        data.originalOwnerUid === caller.uid ||
        Boolean(caller.emailVerified && callerEmailLower && keyEmailLower && callerEmailLower === keyEmailLower);
      if (!isOwner) return res.status(403).json({ error: 'Forbidden.' });

      const patch: Record<string, any> = {};
      if (deviceId) patch.activeDeviceId = deviceId;
      if (data.claimedByUid !== caller.uid && isOwner) {
        patch.claimedByUid = caller.uid;
      }
      if (callerEmailLower && !keyEmailLower) {
        patch.claimedByEmail = callerEmailLower;
      }
      if (typeof req.body?.studentAvatar === 'string' && req.body.studentAvatar.length <= 512000) {
        patch.studentAvatar = req.body.studentAvatar;
        patch.studentAvatarUpdatedAt = Date.now();
      }
      if (req.body?.markExpired === true && isActivationKeyExpiredServer(data, Date.now())) {
        patch.status = 'expired';
      }
      if (Object.keys(patch).length > 0) {
        await keyRef.set(patch, { merge: true });
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to sync key state.' });
    }
  });

  app.post('/api/activation-keys/my-keys', authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (caller.isAnonymous) {
        return res.json({ ok: true, keys: [] });
      }

      const adminDb = getAdminDb();
      const db = (adminDb || getServerFirestoreForReq(req)) as any;
      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : '';

      const snapshots = await Promise.all([
        db.collection('activation_keys').where('claimedByUid', '==', caller.uid).limit(50).get().catch(() => null),
        db.collection('activation_keys').where('originalOwnerUid', '==', caller.uid).limit(50).get().catch(() => null),
        ...(caller.emailVerified && callerEmailLower
          ? [db.collection('activation_keys').where('claimedByEmail', '==', callerEmailLower).limit(50).get().catch(() => null)]
          : []),
      ]);

      const now = Date.now();
      const keysById = new Map<string, Record<string, any>>();
      for (const snap of snapshots) {
        if (!snap?.forEach) continue;
        snap.forEach((docSnap: any) => {
          if (!docSnap?.id || keysById.has(docSnap.id)) return;
          const data = docSnap.data() as Record<string, any>;
          if (!data || data.status === 'deleted') return;
          if (data.status !== 'used' && data.status !== 'expired') return;
          const durationMs =
            data.duration === '1day'
              ? 24 * 60 * 60 * 1000
              : data.duration === '1month'
              ? 30 * 24 * 60 * 60 * 1000
              : 365 * 24 * 60 * 60 * 1000;
          const expiresAt = Number(data.expiresAt || (data.claimedAt ? Number(data.claimedAt) + durationMs : 0));
          const expired = data.status === 'expired' || isActivationKeyExpiredServer({ ...data, expiresAt }, now);
          keysById.set(docSnap.id, {
            id: docSnap.id,
            code: docSnap.id,
            courseId: data.courseId || '',
            courseTitle: data.courseTitle || '',
            studentName: data.studentName || data.claimedByName || '',
            studentAvatar: typeof data.studentAvatar === 'string' ? data.studentAvatar : '',
            claimedAt: data.claimedAt || 0,
            expiresAt,
            duration: data.duration || '1year',
            status: expired ? 'expired' : 'used',
            isExpired: expired,
            claimedByUid: data.claimedByUid || '',
            originalOwnerUid: data.originalOwnerUid || '',
            claimedByEmail: data.claimedByEmail || '',
            activeDeviceId: data.activeDeviceId || '',
            deviceClaimedAt: data.deviceClaimedAt || 0,
            forceLogoutAt: data.forceLogoutAt || null,
          });
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, keys: Array.from(keysById.values()) });
    } catch {
      res.status(500).json({ error: 'Unable to load account courses.' });
    }
  });

  // Server-verified FREE course enrollment (prevents client forging free activation keys for paid courses)
  app.post('/api/courses/free-enroll', authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const adminDb = getAdminDb();
      if (!adminDb && caller.isAnonymous) {
        return res.status(403).json({
          error: 'Please sign in with Google to enroll in this free course.',
          code: 'GOOGLE_SIGNIN_REQUIRED',
        });
      }
      const courseId = String(req.body?.courseId || '').trim();
      const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '').trim().slice(0, 128);
      const cleanStudentName = String(req.body?.studentName || caller.name || 'Student').trim().slice(0, 80) || 'Student';
      if (!courseId) return res.status(400).json({ error: 'Course ID is required.' });

      const db = (adminDb || getServerFirestoreForReq(req)) as any;
      const courseSnap = await db.collection('courses').doc(courseId).get().catch(() => null);
      const localSnap = readLocalCatalogSnapshot();
      const localCourse = Array.isArray(localSnap?.courses)
        ? localSnap.courses.find((c: any) => c && String(c.id) === courseId)
        : null;
      const courseData = courseSnap?.exists ? (courseSnap.data() as Record<string, any>) : localCourse;

      if (!courseData || courseData.isHidden === true || courseData.isFree !== true) {
        return res.status(403).json({ error: 'Forbidden: Only verified free courses support instant free enrollment.' });
      }

      const existingFree = await db
        .collection('activation_keys')
        .where('claimedByUid', '==', caller.uid)
        .limit(50)
        .get()
        .catch(() => null);

      const now = Date.now();
      let reusableKey: Record<string, any> | null = null;
      existingFree?.forEach?.((docSnap: any) => {
        if (reusableKey) return;
        const d = docSnap.data();
        if (d?.courseId === courseId && d?.status === 'used' && !isActivationKeyExpiredServer(d, now)) {
          reusableKey = { id: docSnap.id, code: docSnap.id, ...d };
        }
      });

      if (reusableKey) {
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ ok: true, code: (reusableKey as any).code, key: reusableKey });
      }

      const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
      const freeCode = `FREE-${suffix}`;
      const expiresAt = now + 365 * 24 * 60 * 60 * 1000;
      const freeKeyDoc = {
        code: freeCode,
        courseId,
        courseTitle: String(courseData.title || courseId).slice(0, 220),
        studentName: cleanStudentName,
        claimedByName: cleanStudentName,
        claimedByUid: caller.uid,
        originalOwnerUid: caller.uid,
        claimedByEmail: caller.email ? caller.email.toLowerCase().trim() : null,
        isFreeEnrollment: true,
        duration: '1year',
        status: 'used',
        claimedAt: now,
        deviceClaimedAt: now,
        activeDeviceId: deviceId,
        expiresAt,
        createdAt: now,
      };

      try {
        await db.collection('activation_keys').doc(freeCode).set(freeKeyDoc);
      } catch (writeErr: any) {
        console.warn('[courses/free-enroll] set failed:', writeErr?.message || writeErr);
        return res.status(503).json({
          error: 'Unable to complete free enrollment right now. Please try again.',
          code: 'SERVER_CONFIG_REQUIRED',
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ok: true, code: freeCode, key: { id: freeCode, ...freeKeyDoc } });
    } catch {
      return res.status(500).json({ error: 'Unable to complete free enrollment.' });
    }
  });

  // Server-backed admin list/mutation routes so code-authenticated Main Admin & Sub-Admin work under strict rules
  app.post('/api/admin/keys/list', authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: 'Forbidden.' });
      }
      const queryDb = (adminDb || db) as any;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const exactCode = typeof body.exactCode === 'string' ? normalizeAdminSecret(body.exactCode) : '';
      const statusFilter =
        body.statusFilter === 'unused' || body.statusFilter === 'used' || body.statusFilter === 'expired'
          ? (body.statusFilter as 'unused' | 'used' | 'expired')
          : 'all';
      const reqCourseId = typeof body.courseId === 'string' && body.courseId !== 'all' ? body.courseId.trim() : '';
      const includeAll = Boolean(body.includeAll);
      const pageLimit = includeAll
        ? 500
        : Math.max(1, Math.min(200, Number(body.limit) || 50));
      const cursorCreatedAt =
        typeof body.cursorCreatedAt === 'number' && Number.isFinite(body.cursorCreatedAt) && body.cursorCreatedAt > 0
          ? body.cursorCreatedAt
          : null;
      const includeStats = Boolean(body.includeStats);
      const allowedSubCourses = adminCtx.role === 'sub_admin' ? (adminCtx.assignedCourseIds || []).slice(0, 10) : [];

      if (adminCtx.role === 'sub_admin' && allowedSubCourses.length === 0) {
        return res.json({
          ok: true,
          keys: [],
          hasMore: false,
          nextCursorCreatedAt: null,
          ...(includeStats ? { stats: { total: 0, used: 0, unused: 0, expired: 0 } } : {}),
        });
      }

      if (exactCode) {
        const docSnap = await queryDb.collection('activation_keys').doc(exactCode).get().catch(() => null);
        if (!docSnap?.exists) {
          return res.json({ ok: true, keys: [], hasMore: false, nextCursorCreatedAt: null });
        }
        const d = docSnap.data() || {};
        if (adminCtx.role === 'sub_admin' && !allowedSubCourses.includes(String(d.courseId || ''))) {
          return res.json({ ok: true, keys: [], hasMore: false, nextCursorCreatedAt: null });
        }
        res.setHeader('Cache-Control', 'no-store');
        return res.json({
          ok: true,
          keys: [{ id: docSnap.id, code: docSnap.id, ...d }],
          hasMore: false,
          nextCursorCreatedAt: null,
        });
      }

      const buildBaseQuery = (withOrder: boolean, withCursor: boolean) => {
        let q: any = queryDb.collection('activation_keys');
        if (adminCtx.role === 'sub_admin') {
          const effectiveCourse =
            reqCourseId && allowedSubCourses.includes(reqCourseId) ? reqCourseId : '';
          if (effectiveCourse) {
            q = q.where('courseId', '==', effectiveCourse);
          } else if (allowedSubCourses.length === 1) {
            q = q.where('courseId', '==', allowedSubCourses[0]);
          } else {
            q = q.where('courseId', 'in', allowedSubCourses);
          }
        } else if (reqCourseId) {
          q = q.where('courseId', '==', reqCourseId);
        }
        if (statusFilter !== 'all') {
          q = q.where('status', '==', statusFilter);
        }
        if (withOrder) {
          if (withCursor && cursorCreatedAt !== null) {
            q = q.where('createdAt', '<', cursorCreatedAt);
          }
          q = q.orderBy('createdAt', 'desc');
        }
        return q.limit(withOrder ? pageLimit + 1 : Math.max(pageLimit * 3, 150));
      };

      let snap: any = null;
      let usedFallback = false;
      try {
        snap = await buildBaseQuery(true, true).get();
      } catch {
        usedFallback = true;
        snap = await buildBaseQuery(false, false).get();
      }

      let rawKeys: any[] = [];
      snap.forEach((d: any) => rawKeys.push({ id: d.id, code: d.id, ...d.data() }));
      rawKeys.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

      if (usedFallback && cursorCreatedAt !== null) {
        rawKeys = rawKeys.filter((k) => Number(k.createdAt || 0) < cursorCreatedAt);
      }

      const hasMore = !includeAll && rawKeys.length > pageLimit;
      const pagedKeys = !includeAll && rawKeys.length > pageLimit ? rawKeys.slice(0, pageLimit) : rawKeys;
      const lastItem = pagedKeys.length > 0 ? pagedKeys[pagedKeys.length - 1] : null;
      const nextCursorCreatedAt =
        hasMore && lastItem && typeof lastItem.createdAt === 'number' ? lastItem.createdAt : null;

      let stats: { total: number; used: number; unused: number; expired: number } | undefined;
      if (includeStats) {
        const col = queryDb.collection('activation_keys');
        const applyScope = (base: any) => {
          if (adminCtx.role === 'sub_admin') {
            return allowedSubCourses.length === 1
              ? base.where('courseId', '==', allowedSubCourses[0])
              : base.where('courseId', 'in', allowedSubCourses);
          }
          return reqCourseId ? base.where('courseId', '==', reqCourseId) : base;
        };
        if (typeof col.count === 'function') {
          try {
            const scoped = applyScope(col);
            const [totS, usedS, unusedS, expS] = await Promise.all([
              scoped.count().get(),
              scoped.where('status', '==', 'used').count().get(),
              scoped.where('status', '==', 'unused').count().get(),
              scoped.where('status', '==', 'expired').count().get(),
            ]);
            stats = {
              total: Number(totS.data()?.count || 0),
              used: Number(usedS.data()?.count || 0),
              unused: Number(unusedS.data()?.count || 0),
              expired: Number(expS.data()?.count || 0),
            };
          } catch {
            stats = undefined;
          }
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true,
        keys: pagedKeys,
        hasMore,
        nextCursorCreatedAt,
        ...(stats ? { stats } : {}),
      });
    } catch {
      return res.status(500).json({ error: 'Unable to list activation keys.' });
    }
  });

  // Main-Admin-only server endpoint to list sub_admins (supports secret-code admin login without Google)
  app.post('/api/admin/sub-admins/list', authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx || adminCtx.role !== 'main_admin') {
        return res.status(403).json({ error: 'Forbidden: Main Admin access required.' });
      }
      const queryDb = (adminDb || db) as any;
      const snap = await queryDb.collection('sub_admins').get().catch(() => null);
      let subAdmins: any[] = [];
      if (snap && Array.isArray(snap.docs)) {
        subAdmins = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      } else if (snap && typeof snap.forEach === 'function') {
        snap.forEach((d: any) => subAdmins.push({ id: d.id, ...d.data() }));
      }
      if (subAdmins.length === 0) {
        const cached = readPrivateSubAdminsCache();
        if (cached.length > 0) subAdmins = cached;
      }
      subAdmins.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ok: true, subAdmins });
    } catch {
      return res.status(500).json({ error: 'Unable to list Sub-Admins.' });
    }
  });

  app.post('/api/admin/mutate', authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: 'Forbidden: Admin or Sub-Admin authentication required.' });
      }

      const { op, collection: colName, docId, data, merge } = req.body || {};
      const allowedOps = new Set(['set', 'update', 'delete']);
      if (!allowedOps.has(op) || typeof colName !== 'string' || typeof docId !== 'string' || !docId.trim()) {
        return res.status(400).json({ error: 'Invalid mutation payload.' });
      }

      const writeDb = (adminDb || db) as any;
      const targetId = docId.trim();

      if (adminCtx.role === 'sub_admin') {
        if (colName === 'courses') {
          if (op === 'delete' || !isSubAdminAllowedForCourse(adminCtx, targetId)) {
            return res.status(403).json({ error: 'Forbidden: Course outside Sub-Admin scope.' });
          }
          const sanitizedData = { ...(data || {}) };
          for (const locked of ['isFree', 'amount', 'price', 'includeLive', 'includeCertificate', 'isHidden']) {
            delete sanitizedData[locked];
          }
          if (op === 'update') {
            await writeDb.collection('courses').doc(targetId).update(sanitizedData);
          } else {
            await writeDb.collection('courses').doc(targetId).set(sanitizedData, { merge: merge !== false });
          }
          invalidateCatalogCache();
          return res.json({ ok: true });
        }
        if (colName === 'course_contents') {
          if (op === 'delete' || !isSubAdminAllowedForCourse(adminCtx, targetId)) {
            return res.status(403).json({ error: 'Forbidden: Course content outside Sub-Admin scope.' });
          }
          const saved = writePrivateCourseContent(targetId, data || {});
          await writeDb.collection('course_contents').doc(targetId).set(saved, { merge: merge !== false });
          return res.json({ ok: true });
        }
        if (colName === 'activation_keys') {
          const existingSnap = await writeDb.collection('activation_keys').doc(targetId).get().catch(() => null);
          const existingCourseId = existingSnap?.exists ? String(existingSnap.data()?.courseId || '') : '';
          const incomingCourseId = data?.courseId !== undefined ? String(data.courseId || '') : '';
          const resolvedCourseId = incomingCourseId || existingCourseId;
          if (!resolvedCourseId || !isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
            return res.status(403).json({ error: 'Forbidden: Activation key outside Sub-Admin scope.' });
          }
          if (existingCourseId && incomingCourseId && incomingCourseId !== existingCourseId && !isSubAdminAllowedForCourse(adminCtx, existingCourseId)) {
            return res.status(403).json({ error: 'Forbidden: Cannot reassign key across courses.' });
          }
          if (op === 'delete') {
            await writeDb.collection('activation_keys').doc(targetId).delete();
          } else if (op === 'update') {
            await writeDb.collection('activation_keys').doc(targetId).update(data || {});
          } else {
            await writeDb.collection('activation_keys').doc(targetId).set(data || {}, { merge: merge !== false });
          }
          return res.json({ ok: true });
        }
        if (colName === 'sub_admins' || colName === 'sub_admin_profiles') {
          const expectedProfileId = deriveServerSubAdminProfileId(adminCtx.subAdminCode || '');
          const isOwnDoc =
            (colName === 'sub_admins' && targetId === adminCtx.subAdminCode) ||
            (colName === 'sub_admin_profiles' && Boolean(expectedProfileId) && targetId === expectedProfileId);
          if (!isOwnDoc || op === 'delete') {
            return res.status(403).json({ error: 'Forbidden: Sub-Admins can only update their own avatar.' });
          }
          const safeSelfPatch: Record<string, any> = {};
          if (data?.avatarUrl !== undefined) {
            const rawAvatar = String(data.avatarUrl || '').trim();
            if (rawAvatar && /^data:image\//i.test(rawAvatar)) {
              return res.status(400).json({ error: 'Only Blogger HTTPS image URLs are allowed (base64 images blocked).' });
            }
            if (rawAvatar) {
              try {
                const u = new URL(rawAvatar);
                const h = u.hostname.toLowerCase();
                const isBlogger =
                  u.protocol === 'https:' &&
                  (h === 'blogger.googleusercontent.com' ||
                    h.endsWith('.bp.blogspot.com') ||
                    h === 'bp.blogspot.com' ||
                    h.endsWith('.blogspot.com') ||
                    h === 'www.blogger.com' ||
                    h === 'blogger.com');
                if (!isBlogger) {
                  return res.status(400).json({ error: 'Only Blogger HTTPS image URLs are allowed.' });
                }
              } catch {
                return res.status(400).json({ error: 'Invalid Blogger image URL.' });
              }
            }
            safeSelfPatch.avatarUrl = rawAvatar;
          }
          if (data?.paymentConfig !== undefined && data.paymentConfig && typeof data.paymentConfig === 'object') {
            const pc = data.paymentConfig;
            const rawQr = String(pc.qrImageUrl || '').trim();
            if (rawQr && /^data:image\//i.test(rawQr)) {
              return res.status(400).json({ error: 'Only Blogger HTTPS image URLs are allowed for Payment QR.' });
            }
            if (rawQr) {
              try {
                const u = new URL(rawQr);
                const h = u.hostname.toLowerCase();
                const isBlogger =
                  u.protocol === 'https:' &&
                  (h === 'blogger.googleusercontent.com' ||
                    h.endsWith('.bp.blogspot.com') ||
                    h === 'bp.blogspot.com' ||
                    h.endsWith('.blogspot.com') ||
                    h === 'www.blogger.com' ||
                    h === 'blogger.com');
                if (!isBlogger) {
                  return res.status(400).json({ error: 'Only Blogger HTTPS image URLs are allowed for Payment QR.' });
                }
              } catch {
                return res.status(400).json({ error: 'Invalid Payment QR Blogger URL.' });
              }
            }
            safeSelfPatch.paymentConfig = {
              esewaId: String(pc.esewaId || '').trim(),
              accountName: String(pc.accountName || '').trim(),
              bankName: String(pc.bankName || '').trim(),
              bankAccountNo: String(pc.bankAccountNo || '').trim(),
              bankBranch: String(pc.bankBranch || '').trim(),
              whatsappNumber: String(pc.whatsappNumber || '').trim(),
              qrImageUrl: rawQr,
              paymentInstruction: String(pc.paymentInstruction || '').trim(),
              updatedAt: Number(pc.updatedAt) || Date.now(),
            };
          }
          if (data?.updatedAt !== undefined) safeSelfPatch.updatedAt = Number(data.updatedAt) || Date.now();
          if (Object.keys(safeSelfPatch).length === 0) {
            return res.status(400).json({ error: 'No permitted self-update fields supplied.' });
          }
          if (op === 'update') {
            await writeDb.collection(colName).doc(targetId).update(safeSelfPatch);
          } else {
            await writeDb.collection(colName).doc(targetId).set(safeSelfPatch, { merge: true });
          }
          invalidateCatalogCache();
          return res.json({ ok: true });
        }
        if (colName === 'live_sessions' || colName === 'live_session_secrets') {
          const existingSnap = await writeDb.collection(colName).doc(targetId).get().catch(() => null);
          const resolvedCourseId = String(data?.courseId || existingSnap?.data?.()?.courseId || '');
          if (!isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
            return res.status(403).json({ error: 'Forbidden: Live session outside Sub-Admin scope.' });
          }
          if (op === 'delete') {
            await writeDb.collection(colName).doc(targetId).delete();
            if (colName === 'live_session_secrets') deletePrivateLiveSecret(targetId);
          } else {
            await writeDb.collection(colName).doc(targetId).set(data || {}, { merge: merge !== false });
            if (colName === 'live_session_secrets' && data?.encryptedZoomLink) {
              writePrivateLiveSecret({
                sessionId: targetId,
                courseId: resolvedCourseId,
                encryptedZoomLink: String(data.encryptedZoomLink),
              });
            }
          }
          if (colName === 'live_sessions') {
            invalidateCatalogCache();
          }
          return res.json({ ok: true });
        }
        return res.status(403).json({ error: 'Forbidden collection for Sub-Admin.' });
      }

      // Main Admin mutations
      const mainAllowedCollections = new Set([
        'courses',
        'course_contents',
        'activation_keys',
        'sub_admins',
        'sub_admin_profiles',
        'sub_admin_uid_links',
        'system',
        'notifications',
        'live_sessions',
        'live_session_secrets',
        'course_requests',
        'support_conversations',
      ]);
      if (!mainAllowedCollections.has(colName) || (colName === 'system' && targetId === 'admin_credentials')) {
        return res.status(403).json({ error: 'Forbidden target collection or document.' });
      }

      if (op === 'delete') {
        if (colName === 'activation_keys' && targetId === '__ALL__') {
          const allSnap = await writeDb.collection('activation_keys').get();
          for (const d of allSnap.docs) {
            await d.ref.delete();
          }
          return res.json({ ok: true, deletedCount: allSnap.size });
        }
        await writeDb.collection(colName).doc(targetId).delete();
        if (colName === 'courses' || colName === 'course_contents') deletePrivateCourseContent(targetId);
        if (colName === 'live_session_secrets') deletePrivateLiveSecret(targetId);
        if (['courses', 'sub_admin_profiles', 'system', 'live_sessions', 'sub_admins'].includes(colName)) {
          invalidateCatalogCache();
        }
        return res.json({ ok: true });
      }

      const stripDataImagesDeep = (val: any): any => {
        if (typeof val === 'string') {
          return /^\s*data:image\//i.test(val) ? '' : val;
        }
        if (Array.isArray(val)) return val.map(stripDataImagesDeep);
        if (val && typeof val === 'object') {
          const out: Record<string, any> = {};
          for (const [k, v] of Object.entries(val)) {
            out[k] = stripDataImagesDeep(v);
          }
          return out;
        }
        return val;
      };
      const sanitizedData = stripDataImagesDeep(data || {});

      const ref = writeDb.collection(colName).doc(targetId);
      if (op === 'update') {
        await ref.update(sanitizedData);
      } else {
        await ref.set(sanitizedData, { merge: merge !== false });
      }

      if (colName === 'course_contents') {
        writePrivateCourseContent(targetId, sanitizedData);
      } else if (colName === 'live_session_secrets' && sanitizedData?.encryptedZoomLink) {
        writePrivateLiveSecret({
          sessionId: targetId,
          courseId: String(sanitizedData.courseId || ''),
          encryptedZoomLink: String(sanitizedData.encryptedZoomLink),
        });
      }
      if (['courses', 'sub_admin_profiles', 'system', 'live_sessions', 'sub_admins'].includes(colName)) {
        invalidateCatalogCache();
      }

      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Admin mutation failed.' });
    }
  });

  // Encrypt raw Zoom meeting URL before storing in Firestore live_session_secrets (fail-closed)
  app.post('/api/live-encrypt', liveEncryptLimiter, async (req, res) => {
    try {
      const { zoomLink, sessionId, courseId } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const verifiedAdmin = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!verifiedAdmin) {
        return res.status(403).json({ error: 'Forbidden: verified Main Admin or Sub-Admin required.' });
      }
      if (courseId && verifiedAdmin.role === 'sub_admin' && !isSubAdminAllowedForCourse(verifiedAdmin, String(courseId))) {
        return res.status(403).json({ error: 'Forbidden: course not assigned to this Sub-Admin.' });
      }

      const encryptedZoomLink = encryptZoomUrl(String(zoomLink || ''));
      if (!encryptedZoomLink) {
        return res.status(400).json({ error: 'Invalid meeting URL. Must be a valid https:// URL.' });
      }

      if (sessionId && courseId) {
        writePrivateLiveSecret({
          sessionId: String(sessionId).trim(),
          courseId: String(courseId).trim(),
          encryptedZoomLink,
        });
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
      const { encryptedZoomLink, sessionId, courseId } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db as any, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: 'Forbidden: verified instructor session required.' });
      }

      let rawCipher = String(encryptedZoomLink || '').trim();
      let resolvedCourseId = String(courseId || '').trim();
      if (sessionId && typeof sessionId === 'string') {
        const readDb = (adminDb || db) as any;
        const secSnap = await readDb.collection('live_session_secrets').doc(sessionId.trim()).get().catch(() => null);
        if (secSnap?.exists) {
          const secData = secSnap.data() as Record<string, any>;
          if (!resolvedCourseId && secData?.courseId) resolvedCourseId = String(secData.courseId);
          if (!rawCipher) rawCipher = String(secData?.encryptedZoomLink || secData?.zoomLink || '');
        }
        if (!rawCipher) {
          const privSec = getPrivateLiveSecret(sessionId.trim());
          if (privSec) {
            if (!resolvedCourseId && privSec.courseId) resolvedCourseId = privSec.courseId;
            rawCipher = privSec.encryptedZoomLink;
          }
        }
      }

      if (adminCtx.role === 'sub_admin' && resolvedCourseId && !isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
        return res.status(403).json({ error: 'Forbidden: course not assigned to this Sub-Admin.' });
      }

      const zoomLink = decryptZoomUrl(rawCipher);
      if (!zoomLink) {
        return res.status(400).json({ error: 'Invalid or unreadable encrypted meeting URL.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ zoomLink });
    } catch {
      res.status(500).json({ error: 'Unable to decrypt meeting URL' });
    }
  });

  // Mint short-lived in-app classroom token (and embedded pass if non-Meet Zoom URL) for enrolled students or verified instructors
  app.post('/api/live-join-token', liveJoinLimiter, async (req, res) => {
    try {
      const { sessionId, courseId, encryptedZoomLink, zoomLink, studentName, sessionTitle, courseTitle, provider } =
        req.body || {};
      const targetCourseId = String(courseId || '').trim();
      if (!targetCourseId) {
        return res.status(400).json({ error: 'Course ID is required.' });
      }

      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const enrollmentCtx = await verifyStudentEnrollment(req, db as any, getAdminAuth(), targetCourseId);
      if (!enrollmentCtx.authorized) {
        return res.status(403).json({
          error: enrollmentCtx.reason || 'Enrollment verification required to join live classes.',
          code: 'ENROLLMENT_REQUIRED',
        });
      }

      const cleanSid = typeof sessionId === 'string' ? sessionId.trim() : '';
      let rawLinkOrCipher = String(encryptedZoomLink || '').trim();
      if (!rawLinkOrCipher && enrollmentCtx.isAdminBypass && zoomLink) {
        rawLinkOrCipher = String(zoomLink).trim();
      }

      let metaTitle = String(sessionTitle || '').trim();
      let metaCourseTitle = String(courseTitle || '').trim();
      let metaHostName = '';
      let metaProvider = String(provider || '').trim().toLowerCase();
      let metaMeetCode = '';

      if (cleanSid) {
        const readDb = (adminDb || db) as any;
        try {
          const sessSnap = await readDb.collection('live_sessions').doc(cleanSid).get();
          if (sessSnap?.exists) {
            const sData = sessSnap.data() as Record<string, any>;
            if (sData?.courseId && sData.courseId !== targetCourseId) {
              return res.status(403).json({ error: 'Session course mismatch.' });
            }
            if (sData?.title) metaTitle = String(sData.title);
            if (sData?.courseTitle) metaCourseTitle = String(sData.courseTitle);
            if (sData?.hostName) metaHostName = String(sData.hostName);
            if (sData?.provider) metaProvider = String(sData.provider).toLowerCase();
            if (sData?.meetCode) metaMeetCode = String(sData.meetCode);
          }
        } catch {
          // Non-fatal metadata lookup fallback
        }

        try {
          const secSnap = await readDb.collection('live_session_secrets').doc(cleanSid).get();
          if (secSnap?.exists) {
            const secData = secSnap.data() as Record<string, any>;
            if (secData?.courseId && secData.courseId !== targetCourseId) {
              return res.status(403).json({ error: 'Session course mismatch.' });
            }
            rawLinkOrCipher = String(secData?.encryptedZoomLink || secData?.zoomLink || rawLinkOrCipher);
          }
        } catch {
          // Check server private live secret cache
        }
        if (!rawLinkOrCipher) {
          const privSec = getPrivateLiveSecret(cleanSid);
          if (privSec) {
            if (privSec.courseId && privSec.courseId !== targetCourseId) {
              return res.status(403).json({ error: 'Session course mismatch.' });
            }
            rawLinkOrCipher = privSec.encryptedZoomLink;
          }
        }
      }

      const isBuiltinSecret =
        metaProvider === 'builtin' ||
        rawLinkOrCipher.toLowerCase() === 'builtin://in-app-room';

      const decrypted = !isBuiltinSecret && rawLinkOrCipher ? decryptZoomUrl(rawLinkOrCipher) : null;
      const isMeet = Boolean(decrypted && isGoogleMeetUrl(decrypted)) || metaProvider === 'google_meet';

      // Require either a session ID, explicit builtin mode, or a valid meeting URL
      if (!cleanSid && !isBuiltinSecret && !decrypted) {
        return res.status(400).json({ error: 'Invalid meeting URL' });
      }

      const roomClassId = cleanSid || `course_${targetCourseId}`;
      const participantRole: 'mentor' | 'student' = enrollmentCtx.isAdminBypass ? 'mentor' : 'student';
      const participantName = String(
        participantRole === 'mentor'
          ? (metaHostName || enrollmentCtx.studentName || studentName || 'Instructor')
          : (enrollmentCtx.studentName || studentName || 'Student')
      ).slice(0, 60);

      const roomToken = mintRoomToken({
        classId: roomClassId,
        userId: enrollmentCtx.userId,
        displayName: participantName,
        role: participantRole,
        exp: Date.now() + 6 * 60 * 60_000,
      });

      const resolvedTitle = (metaTitle || 'Live Class Session').slice(0, 100);
      const resolvedCourseTitle = (metaCourseTitle || 'HamroLms Live').slice(0, 100);
      const resolvedInstructor = (metaHostName || 'HamroLms Mentor').slice(0, 80);
      const meetCode = metaMeetCode || (decrypted && isMeet ? extractGoogleMeetCode(decrypted) : '');

      // For Zoom/custom embed URLs (non-Google-Meet), still mint an embedded pass so it runs inside app iframe
      let embedPayload: Record<string, string> = {};
      if (decrypted && !isMeet) {
        const urls = buildZoomUrls(decrypted, participantName);
        if (urls) {
          const token = encryptLivePayload({
            w: urls.webUrl,
            e: urls.embedUrl,
            s: participantName,
            t: resolvedTitle,
            c: resolvedCourseTitle,
            exp: Date.now() + 15 * 60 * 1000,
          });
          const encoded = encodeURIComponent(token);
          embedPayload = {
            directUrl: `/api/live-embed?t=${encoded}`,
            embedUrl: `/api/live-embed?t=${encoded}`,
            launchUrl: `/api/live-launch?t=${encoded}`,
          };
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        liveClassId: roomClassId,
        // Never redirect out to external Google Meet app/site; run natively inside app
        provider: decrypted && !isMeet && !isBuiltinSecret ? 'zoom' : 'builtin',
        inAppRoom: true,
        title: resolvedTitle,
        courseTitle: resolvedCourseTitle,
        instructorName: resolvedInstructor,
        participantName,
        participantRole,
        roomToken,
        ...(meetCode ? { meetCode } : {}),
        ...embedPayload,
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
            'Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 981-6689232.',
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

Payment & Activation Flow:
- Payment Modes: eSewa (9816689232 - Rajababu Mehta), Khalti, IME Pay, Bank Transfer.
- Activation: Send payment screenshot to official WhatsApp 981-6689232 to receive instant course activation code.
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
        'For further information, please contact our official WhatsApp number at 981-6689232.';
      res.json({ reply: replyText });
    } catch (error) {
      console.error('Gemini API Error:', error);
      res.json({
        reply:
          'Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 981-6689232.',
      });
    }
  });
}

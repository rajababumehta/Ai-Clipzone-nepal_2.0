import type { Request, Response, NextFunction } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { verifyFirebaseIdTokenViaRest } from './firestoreRest.ts';
import { verifySignedAdminToken, verifySignedSubAdminToken } from './liveCrypto.ts';
import { readPrivateSubAdminsCache } from './localStore.ts';

const ADMIN_EMAILS = new Set([
  'ai.clipzone.edu@gmail.com',
  'rajababum426@gmail.com',
]);

export function isEmailMainAdmin(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.toLowerCase().trim();
  return ADMIN_EMAILS.has(lower);
}

export function isSubAdminAllowedForCourse(
  adminCtx: Pick<VerifiedAdminContext, 'role' | 'assignedCourseId' | 'assignedCourseIds'>,
  courseId?: string | null
): boolean {
  if (!adminCtx) return false;
  if (adminCtx.role === 'main_admin') return true;
  const target = String(courseId || '').trim();
  if (!target) return false;
  if (Array.isArray(adminCtx.assignedCourseIds) && adminCtx.assignedCourseIds.includes(target)) {
    return true;
  }
  return adminCtx.assignedCourseId === target;
}

export interface VerifiedAdminContext {
  isAdmin: true;
  role: 'main_admin' | 'sub_admin';
  uid: string;
  name: string;
  email?: string;
  subAdminCode?: string;
  assignedCourseId?: string;
  assignedCourseIds?: string[];
}

export interface VerifiedStudentContext {
  authorized: boolean;
  userId: string;
  studentName: string;
  studentEmail?: string;
  activationCode?: string;
  enrolledCourseIds: string[];
  isAdminBypass?: boolean;
  reason?: string;
}

// Simple sliding-window in-memory rate limiter for API protection
export function createRateLimiter(options: { windowMs: number; maxRequests: number; keyPrefix: string }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const userHint =
      (req.headers['x-student-uid'] as string) ||
      (req.headers['x-device-id'] as string) ||
      '';
    const key = `${options.keyPrefix}:${ip}:${userHint}`;

    const timestamps = (hits.get(key) || []).filter((ts) => now - ts < options.windowMs);
    if (timestamps.length >= options.maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
    }

    timestamps.push(now);
    hits.set(key, timestamps);

    // Periodic prune to avoid unbounded memory growth
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.length === 0 || now - list[list.length - 1] >= options.windowMs) {
          hits.delete(k);
        }
      }
    }

    next();
  };
}

export function getBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export async function verifyCallerFirebaseUser(
  req: Request,
  adminAuth: Auth | null
): Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean; isAnonymous?: boolean } | null> {
  const idToken = getBearerToken(req);
  if (!idToken) return null;
  try {
    const decoded = adminAuth
      ? await adminAuth.verifyIdToken(idToken)
      : await verifyFirebaseIdTokenViaRest(idToken);
    if (!decoded?.uid) return null;
    const signInProvider = String((decoded as any)?.firebase?.sign_in_provider || '').toLowerCase();
    const emailVerified = (decoded as any)?.emailVerified === true || (decoded as any)?.email_verified === true;
    const isAnon =
      typeof (decoded as any)?.isAnonymous === 'boolean'
        ? Boolean((decoded as any).isAnonymous)
        : signInProvider === 'anonymous';
    return {
      uid: decoded.uid,
      email: decoded.email || undefined,
      name: decoded.name || undefined,
      emailVerified,
      isAnonymous: isAnon,
    };
  } catch {
    return null;
  }
}

export function parseActivationCodesHeader(req: {
  headers?: Record<string, any>;
  body?: Record<string, any>;
}): string[] {
  const headerVal = req.headers?.['x-activation-codes'];
  const headerItems: string[] = [];

  const pushRaw = (val: unknown) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          parsed.forEach((item) => {
            if (typeof item === 'string') headerItems.push(item);
          });
          return;
        }
      } catch {
        // Fall through to comma split
      }
    }
    trimmed.split(',').forEach((part) => headerItems.push(part));
  };

  if (Array.isArray(headerVal)) {
    headerVal.forEach(pushRaw);
  } else {
    pushRaw(headerVal);
  }

  if (req.body && Array.isArray(req.body.activationCodes)) {
    req.body.activationCodes.forEach((item: unknown) => {
      if (typeof item === 'string') headerItems.push(item);
    });
  }
  if (req.body && typeof req.body.activationCode === 'string') {
    headerItems.push(req.body.activationCode);
  }

  return Array.from(
    new Set(
      headerItems
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length >= 4 && c.length <= 64)
    )
  );
}

export function isActivationKeyExpiredServer(keyData: Record<string, any>, now = Date.now()): boolean {
  if (!keyData) return true;
  if (keyData.status === 'expired' || keyData.status === 'deleted') return true;
  const durationMs =
    keyData.duration === '1day'
      ? 24 * 60 * 60 * 1000
      : keyData.duration === '1month'
      ? 30 * 24 * 60 * 60 * 1000
      : 365 * 24 * 60 * 60 * 1000;
  const expiresAt = Number(keyData.expiresAt || (keyData.claimedAt ? Number(keyData.claimedAt) + durationMs : 0));
  if (expiresAt > 0 && now > expiresAt) return true;
  return false;
}

export async function verifyAdminIdentity(
  req: Request,
  db: Firestore,
  adminAuth: Auth | null
): Promise<VerifiedAdminContext | null> {
  // 1. Check Firebase Auth ID token if supplied
  const callerUser = await verifyCallerFirebaseUser(req, adminAuth);
  if (callerUser) {
    if (callerUser.email && callerUser.emailVerified && isEmailMainAdmin(callerUser.email)) {
      return {
        isAdmin: true,
        role: 'main_admin',
        uid: callerUser.uid,
        name: callerUser.name || 'Main Admin',
        email: callerUser.email,
      };
    }
    if (callerUser.uid && !callerUser.isAnonymous) {
      // Check /admins/{uid} collection only for non-anonymous authenticated accounts
      const adminDoc = await db.collection('admins').doc(callerUser.uid).get().catch(() => null);
      if (adminDoc?.exists) {
        return {
          isAdmin: true,
          role: 'main_admin',
          uid: callerUser.uid,
          name: callerUser.name || 'Main Admin',
          email: callerUser.email,
        };
      }
    }
  }

  // 2. Check Main Admin active session ID (Firestore system/admin_session and/or signed token)
  const adminSessionId = String(req.headers['x-admin-session-id'] || '').trim();
  const deviceId = String(req.headers['x-device-id'] || '').trim();
  if (adminSessionId.length >= 8) {
    const signedTokenValid = verifySignedAdminToken(adminSessionId, deviceId);
    let sessSnapExists = false;
    let firestoreMatched = false;
    let firestoreConflict = false;
    try {
      const sessSnap = await db.collection('system').doc('admin_session').get();
      if (sessSnap.exists) {
        sessSnapExists = true;
        const sessData = sessSnap.data();
        if (sessData?.activeSessionId) {
          if (
            sessData.activeSessionId === adminSessionId &&
            (!sessData.deviceId || (deviceId && sessData.deviceId === deviceId))
          ) {
            firestoreMatched = true;
          } else {
            firestoreConflict = true;
          }
        }
      }
    } catch (err) {
      if (!signedTokenValid) {
        console.warn('[Auth] Admin session verification failed:', err);
      }
    }

    if (firestoreMatched || (!sessSnapExists && !firestoreConflict && signedTokenValid)) {
      return {
        isAdmin: true,
        role: 'main_admin',
        uid: `admin_${adminSessionId.slice(0, 16)}`,
        name: 'Main Admin',
      };
    }
  }

  // 3. Check signed Course-Scoped Sub-Admin token (x-subadmin-token)
  const subAdminToken = String(req.headers['x-subadmin-token'] || '').trim();
  if (subAdminToken) {
    const verifiedSub = verifySignedSubAdminToken(subAdminToken, deviceId);
    if (verifiedSub) {
      let subData: Record<string, any> | null = null;
      try {
        const subSnap = await db.collection('sub_admins').doc(verifiedSub.code).get();
        if (subSnap.exists) {
          subData = subSnap.data() as Record<string, any>;
        }
      } catch {
        // Fall through to private server cache
      }
      if (!subData) {
        const cached = readPrivateSubAdminsCache().find((s) => s.code === verifiedSub.code);
        if (cached) subData = cached;
      }

      if (subData && subData.status === 'disabled') {
        return null;
      }
      if (subData?.activeDeviceId && deviceId && subData.activeDeviceId !== deviceId) {
        return null;
      }

      const courseIds: string[] = [];
      const sourceCourseIds = Array.isArray(subData?.courseIds) ? subData.courseIds : verifiedSub.courseIds;
      sourceCourseIds.forEach((cid: unknown) => {
        const s = String(cid || '').trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      });
      if (subData?.courseId) {
        const s = String(subData.courseId).trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      }

      return {
        isAdmin: true,
        role: 'sub_admin',
        uid: verifiedSub.code,
        name: String(subData?.name || verifiedSub.name || 'Sub-Admin'),
        subAdminCode: verifiedSub.code,
        assignedCourseId: courseIds[0] || subData?.courseId,
        assignedCourseIds: courseIds,
      };
    }
  }

  // 4. Legacy/test fallback: x-subadmin-code verified against active Firestore/cache record with strict non-empty activeDeviceId match
  const subAdminCode = String(req.headers['x-subadmin-code'] || '').trim().toUpperCase();
  if (subAdminCode && deviceId) {
    let subData: Record<string, any> | null = null;
    try {
      const subSnap = await db.collection('sub_admins').doc(subAdminCode).get();
      if (subSnap.exists) {
        subData = subSnap.data() as Record<string, any>;
      }
    } catch (err) {
      console.warn('[Auth] Sub-admin Firestore lookup failed, checking local cache:', err);
    }

    if (!subData) {
      const cached = readPrivateSubAdminsCache().find((s) => s.code === subAdminCode);
      if (cached) {
        subData = cached;
      }
    }

    if (
      subData &&
      subData.status === 'active' &&
      Boolean(subData.activeDeviceId) &&
      subData.activeDeviceId === deviceId
    ) {
      const courseIds: string[] = [];
      if (Array.isArray(subData.courseIds)) {
        subData.courseIds.forEach((cid: unknown) => {
          const s = String(cid || '').trim();
          if (s && !courseIds.includes(s)) courseIds.push(s);
        });
      }
      if (subData.courseId) {
        const s = String(subData.courseId).trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      }
      return {
        isAdmin: true,
        role: 'sub_admin',
        uid: subAdminCode,
        name: String(subData.name || 'Sub-Admin'),
        subAdminCode,
        assignedCourseId: courseIds[0] || subData.courseId,
        assignedCourseIds: courseIds,
      };
    }
  }

  return null;
}

export async function verifyStudentEnrollment(
  req: Request,
  db: Firestore,
  adminAuth: Auth | null,
  requiredCourseId?: string
): Promise<VerifiedStudentContext> {
  // Check if requester is a verified Admin first (Admins may inspect or host)
  const adminCtx = await verifyAdminIdentity(req, db, adminAuth);
  if (adminCtx) {
    const subCourseIds =
      adminCtx.assignedCourseIds && adminCtx.assignedCourseIds.length > 0
        ? adminCtx.assignedCourseIds
        : adminCtx.assignedCourseId
        ? [adminCtx.assignedCourseId]
        : [];
    const adminAllowedCourseIds =
      adminCtx.role === 'main_admin' ? ['course-all'] : subCourseIds;
    const authorized =
      !requiredCourseId ||
      adminCtx.role === 'main_admin' ||
      subCourseIds.includes(requiredCourseId);
    return {
      authorized,
      userId: adminCtx.uid,
      studentName: adminCtx.name,
      studentEmail: adminCtx.email,
      enrolledCourseIds: adminAllowedCourseIds,
      isAdminBypass: true,
      reason: authorized ? undefined : 'Sub-Admin is only authorized for their assigned course.',
    };
  }

  let verifiedUid = '';
  let verifiedEmail = '';
  let verifiedName = '';
  let verifiedEmailOk = false;

  const idToken = getBearerToken(req);
  if (idToken) {
    try {
      const decoded = adminAuth
        ? await adminAuth.verifyIdToken(idToken)
        : await verifyFirebaseIdTokenViaRest(idToken);
      if (decoded) {
        verifiedUid = decoded.uid;
        verifiedEmail = decoded.email || '';
        verifiedName = decoded.name || '';
        verifiedEmailOk = Boolean((decoded as any)?.emailVerified === true || (decoded as any)?.email_verified === true);
      }
    } catch {
      // Token invalid/expired; fall back to verified activation key checks
    }
  }

  const headerStudentUid = String(req.headers['x-student-uid'] || '').trim();
  const deviceId = String(req.headers['x-device-id'] || '').trim();
  const candidateCodes = parseActivationCodesHeader(req);
  const now = Date.now();

  const enrolledCourseIds = new Set<string>();
  let matchedCode = '';
  let resolvedName = verifiedName;
  let resolvedEmail = verifiedEmail;
  let resolvedUid = verifiedUid;

  // 1. Verify activation keys directly from Firestore (Authoritative purchase/access ledger)
  for (const code of candidateCodes) {
    try {
      const keySnap = await db.collection('activation_keys').doc(code).get();
      if (!keySnap.exists) continue;
      const keyData = keySnap.data() as Record<string, any>;
      if (keyData.status !== 'used') continue;
      if (isActivationKeyExpiredServer(keyData, now)) continue;

      // Single-device / ownership check: either device matches or verified UID/email matches owner
      const deviceMatches = !keyData.activeDeviceId || (Boolean(deviceId) && keyData.activeDeviceId === deviceId);
      const emailMatches = Boolean(
        verifiedEmailOk &&
          verifiedEmail &&
          keyData.claimedByEmail &&
          String(keyData.claimedByEmail).toLowerCase().trim() === verifiedEmail.toLowerCase().trim()
      );
      const uidMatches = Boolean(
        verifiedUid && (keyData.claimedByUid === verifiedUid || keyData.originalOwnerUid === verifiedUid)
      );

      if (!deviceMatches && !uidMatches && !emailMatches) continue;

      if (keyData.courseId) {
        enrolledCourseIds.add(String(keyData.courseId));
      }
      if (!matchedCode || keyData.courseId === requiredCourseId || keyData.courseId === 'course-all') {
        matchedCode = code;
      }
      if (!resolvedName && (keyData.studentName || keyData.claimedByName)) {
        resolvedName = String(keyData.studentName || keyData.claimedByName);
      }
      if (!resolvedEmail && keyData.claimedByEmail) {
        resolvedEmail = String(keyData.claimedByEmail);
      }
      if (!resolvedUid && keyData.claimedByUid) {
        resolvedUid = String(keyData.claimedByUid);
      }
    } catch (err) {
      console.warn('[Enrollment] Key check error:', err);
    }
  }

  // 2. Check activation_keys claimed by verified Firebase UID (claimedByUid or originalOwnerUid)
  if (verifiedUid) {
    try {
      const [claimedSnap, originalSnap] = await Promise.all([
        db
          .collection('activation_keys')
          .where('claimedByUid', '==', verifiedUid)
          .get(),
        db
          .collection('activation_keys')
          .where('originalOwnerUid', '==', verifiedUid)
          .get()
          .catch(() => null),
      ]);
      const seenKeyIds = new Set<string>();
      const handleKeyDoc = (docSnap: any) => {
        if (!docSnap?.id || seenKeyIds.has(docSnap.id)) return;
        seenKeyIds.add(docSnap.id);
        const keyData = docSnap.data() as Record<string, any>;
        if (keyData.status === 'used' && !isActivationKeyExpiredServer(keyData, now)) {
          if (keyData.courseId) enrolledCourseIds.add(String(keyData.courseId));
          if (!matchedCode) matchedCode = docSnap.id;
          if (!resolvedName && (keyData.studentName || keyData.claimedByName)) {
            resolvedName = String(keyData.studentName || keyData.claimedByName);
          }
        }
      };
      claimedSnap.forEach(handleKeyDoc);
      originalSnap?.forEach(handleKeyDoc);
    } catch (err) {
      console.warn('[Enrollment] UID key lookup error:', err);
    }

    // 3. Check `enrollments` collection for verified UID
    try {
      const enrollSnap = await db
        .collection('enrollments')
        .where('userId', '==', verifiedUid)
        .where('status', '==', 'active')
        .get();
      enrollSnap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        if (!d.expiresAt || Number(d.expiresAt) > now) {
          if (d.courseId) enrolledCourseIds.add(String(d.courseId));
        }
      });
    } catch (err) {
      console.warn('[Enrollment] Enrollments lookup error:', err);
    }

    // 4. Check approved `course_requests` for verified UID
    try {
      const reqSnap = await db
        .collection('course_requests')
        .where('userId', '==', verifiedUid)
        .where('status', '==', 'accepted')
        .get();
      reqSnap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        if (!d.expiresAt || Number(d.expiresAt) > now) {
          if (d.courseId) enrolledCourseIds.add(String(d.courseId));
        }
      });
    } catch (err) {
      console.warn('[Enrollment] course_requests lookup error:', err);
    }
  }

  const courseList = Array.from(enrolledCourseIds);
  const effectiveUserId = resolvedUid || (matchedCode ? `key_${matchedCode}` : headerStudentUid || '');

  if (courseList.length === 0 || !effectiveUserId) {
    return {
      authorized: false,
      userId: effectiveUserId,
      studentName: resolvedName || 'Guest',
      studentEmail: resolvedEmail,
      enrolledCourseIds: [],
      reason: 'No active verified course enrollment found for this account.',
    };
  }

  const hasCourseAccess =
    !requiredCourseId ||
    courseList.includes('course-all') ||
    courseList.includes(requiredCourseId);

  return {
    authorized: hasCourseAccess,
    userId: effectiveUserId,
    studentName: resolvedName || 'Enrolled Student',
    studentEmail: resolvedEmail || undefined,
    activationCode: matchedCode || undefined,
    enrolledCourseIds: courseList,
    reason: hasCourseAccess
      ? undefined
      : 'You must purchase and activate this course before accessing its live class.',
  };
}

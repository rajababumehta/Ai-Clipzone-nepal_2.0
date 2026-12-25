import type { SubAdminAccount, SubAdminPublicProfile } from '../types';

export function normalizeCourseCode(rawInput?: string | null): string {
  if (!rawInput) return '';
  const text = rawInput.trim().toUpperCase();
  const keyMatch = text.match(/\b(CLIP-[A-Z0-9]+|SUB-[A-Z0-9]+|FREE-[A-Z0-9-]+)\b/);
  if (keyMatch) return keyMatch[1];
  return text.replace(/[^A-Z0-9_-]/g, '');
}

export function validateCourseCodeInput(rawInput?: string | null):
  | { ok: true; code: string }
  | { ok: false; message: string } {
  const code = normalizeCourseCode(rawInput);
  if (!code) {
    return {
      ok: false,
      message: 'Please enter your course code to continue',
    };
  }
  return { ok: true, code };
}

export function getOrCreateCourseStudentUid(
  fallbackCode?: string | null,
  existingClaimedUid?: string | null
): string {
  if (existingClaimedUid && existingClaimedUid.trim() && existingClaimedUid !== 'local_student') {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('clipzone_student_uid', existingClaimedUid.trim());
      } catch {
        // ignore storage errors
      }
    }
    return existingClaimedUid.trim();
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('clipzone_student_uid');
      if (stored && stored.trim() && stored !== 'local_student') {
        return stored.trim();
      }
    } catch {
      // ignore storage errors
    }
  }

  const normalized = normalizeCourseCode(fallbackCode);
  const generated = normalized
    ? `stu_${normalized.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`
    : `local_${Math.random().toString(36).substring(2, 11)}`;

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('clipzone_student_uid', generated);
    } catch {
      // ignore storage errors
    }
  }

  return generated;
}

export function getSubAdminPublicProfileId(
  accountOrCode:
    | Pick<SubAdminAccount, 'id' | 'code' | 'publicProfileId'>
    | Pick<SubAdminPublicProfile, 'id'>
    | string
): string {
  if (typeof accountOrCode === 'string') {
    const clean = accountOrCode.trim();
    if (!clean) return 'subprof_unknown';
    if (clean.startsWith('subprof_')) return clean;
    // Deterministic opaque non-secret hash from code (never exposes raw SUB-* login code)
    let hash1 = 0x811c9dc5;
    let hash2 = 0x9e3779b9;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean.charCodeAt(i);
      hash1 ^= ch;
      hash1 = Math.imul(hash1, 0x01000193);
      hash2 ^= ch + i;
      hash2 = Math.imul(hash2, 0x85ebca6b);
    }
    const part1 = (hash1 >>> 0).toString(36);
    const part2 = (hash2 >>> 0).toString(36);
    return `subprof_${part1}${part2}`;
  }

  if ('publicProfileId' in accountOrCode && accountOrCode.publicProfileId?.startsWith('subprof_')) {
    return accountOrCode.publicProfileId;
  }
  if (accountOrCode.id?.startsWith('subprof_')) {
    return accountOrCode.id;
  }
  const seed = ('code' in accountOrCode && accountOrCode.code) || accountOrCode.id || '';
  return getSubAdminPublicProfileId(seed);
}

export function getSubAdminCourseIds(
  sub?: Pick<SubAdminAccount, 'courseId' | 'courseIds'> | Pick<SubAdminPublicProfile, 'courseId' | 'courseIds'> | null
): string[] {
  if (!sub) return [];
  const raw: string[] = [];
  if (Array.isArray(sub.courseIds)) {
    for (const id of sub.courseIds) {
      if (typeof id === 'string' && id.trim()) raw.push(id.trim());
    }
  }
  if (typeof sub.courseId === 'string' && sub.courseId.trim()) {
    raw.push(sub.courseId.trim());
  }
  return Array.from(new Set(raw));
}

export function isCourseAssignedToSubAdmin(
  sub: Pick<SubAdminAccount, 'courseId' | 'courseIds'> | Pick<SubAdminPublicProfile, 'courseId' | 'courseIds'> | null | undefined,
  courseId?: string | null
): boolean {
  if (!sub || !courseId || !courseId.trim()) return false;
  return getSubAdminCourseIds(sub).includes(courseId.trim());
}

export function cleanSubAdminPaymentConfig(
  cfg?: SubAdminAccount['paymentConfig']
): SubAdminAccount['paymentConfig'] | undefined {
  if (!cfg || typeof cfg !== 'object') return undefined;
  const pick = (v?: unknown): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    return t ? t : undefined;
  };
  const qr = pick(cfg.qrImageUrl);
  const safeQr = qr && !/^\s*data:image\//i.test(qr) ? qr : undefined;
  const cleaned = {
    ...(pick(cfg.esewaId) ? { esewaId: pick(cfg.esewaId) } : {}),
    ...(pick(cfg.accountName) ? { accountName: pick(cfg.accountName) } : {}),
    ...(pick(cfg.bankName) ? { bankName: pick(cfg.bankName) } : {}),
    ...(pick(cfg.bankAccountNo) ? { bankAccountNo: pick(cfg.bankAccountNo) } : {}),
    ...(pick(cfg.bankBranch) ? { bankBranch: pick(cfg.bankBranch) } : {}),
    ...(pick(cfg.whatsappNumber) ? { whatsappNumber: pick(cfg.whatsappNumber) } : {}),
    ...(safeQr ? { qrImageUrl: safeQr } : {}),
    ...(pick(cfg.paymentInstruction) ? { paymentInstruction: pick(cfg.paymentInstruction) } : {}),
    ...(typeof cfg.updatedAt === 'number' ? { updatedAt: cfg.updatedAt } : {}),
  };
  return Object.keys(cleaned).filter((k) => k !== 'updatedAt').length > 0 ? cleaned : undefined;
}

export function toSubAdminPublicProfile(account: SubAdminAccount): SubAdminPublicProfile {
  const id = getSubAdminPublicProfileId(account);
  const courseIds = getSubAdminCourseIds(account);
  const courseTitles = Array.isArray(account.courseTitles)
    ? account.courseTitles.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;
  const paymentConfig = cleanSubAdminPaymentConfig(account.paymentConfig);
  return {
    id,
    courseId: account.courseId,
    courseTitle: account.courseTitle,
    ...(courseIds.length > 0 ? { courseIds } : {}),
    ...(courseTitles && courseTitles.length > 0 ? { courseTitles } : {}),
    name: account.name,
    ...(account.avatarUrl ? { avatarUrl: account.avatarUrl } : {}),
    ...(paymentConfig ? { paymentConfig } : {}),
    status: account.status || 'active',
    ...(account.activeUid ? { activeUid: account.activeUid } : {}),
    updatedAt: account.updatedAt || Date.now(),
  };
}

export function formatFirebaseAuthError(error: unknown, fallbackMessage?: string): string {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';

  if (
    rawCode === 'auth/unauthorized-domain' ||
    rawMessage.includes('auth/unauthorized-domain')
  ) {
    return `This domain (${hostname}) is not authorized for OAuth popup. Add "${hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`;
  }

  if (rawCode === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before finishing. Please try again.';
  }

  if (rawCode === 'auth/popup-blocked') {
    return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }

  if (rawCode === 'auth/cancelled-popup-request') {
    return 'A sign-in request was already in progress. Please try again.';
  }

  if (rawCode === 'auth/network-request-failed') {
    return 'Network error while connecting. Please check your internet connection.';
  }

  return fallbackMessage || rawMessage || 'Operation failed. Please try again.';
}

export const formatGoogleSignInErrorMessage = formatFirebaseAuthError;

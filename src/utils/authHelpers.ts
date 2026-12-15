import type { SubAdminAccount, SubAdminPublicProfile } from '../types';

export const MAIN_ADMIN_EMAILS = new Set<string>([
  'ai.clipzone.edu@gmail.com',
  'rajababum426@gmail.com',
]);

export interface MinimalAuthUser {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
  isAnonymous?: boolean | null;
  displayName?: string | null;
}

/**
 * Strictly checks if a Firebase Auth user is an authorized verified Main Admin.
 * Never accepts anonymous users, unverified emails, or pattern matches like `admin*`.
 */
export function isFirebaseUserAdmin(user: MinimalAuthUser | null | undefined): boolean {
  if (!user || typeof user !== 'object') return false;
  if (user.isAnonymous) return false;
  if (user.emailVerified !== true) return false;
  const email = typeof user.email === 'string' ? user.email.toLowerCase().trim() : '';
  if (!email) return false;
  return MAIN_ADMIN_EMAILS.has(email);
}

/**
 * Checks if a Firebase Auth user is a non-anonymous verified signed-in user.
 */
export function isVerifiedGoogleUser(user: MinimalAuthUser | null | undefined): boolean {
  if (!user || typeof user !== 'object') return false;
  if (user.isAnonymous) return false;
  if (user.emailVerified !== true) return false;
  if (!user.uid || String(user.uid).startsWith('local_')) return false;
  return true;
}

/**
 * Deterministic opaque public profile ID for a Sub-Admin so the secret SUB-* code
 * is never exposed to students or stored in /sub_admin_profiles.
 */
export function getSubAdminPublicProfileId(
  sub: Pick<SubAdminAccount, 'id' | 'code' | 'publicProfileId'> | Pick<SubAdminPublicProfile, 'id'> | string
): string {
  if (typeof sub === 'object') {
    const obj = sub as { id?: string; code?: string; publicProfileId?: string };
    if (obj.publicProfileId && /^subprof_[a-zA-Z0-9]+$/.test(obj.publicProfileId)) {
      return obj.publicProfileId;
    }
    if (obj.id && /^subprof_[a-zA-Z0-9]+$/.test(obj.id)) {
      return obj.id;
    }
  }
  const rawCode = typeof sub === 'string' ? sub : ((sub as { id?: string; code?: string }).code || sub.id || '');
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return 'subprof_default';

  // FNV-1a 64-bit style dual-hash to 16 base36 chars (non-reversible, deterministic)
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i * 31;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const token = `${h1.toString(36).padStart(7, '0')}${h2.toString(36).padStart(7, '0')}`.replace(/[^a-z0-9]/gi, '').slice(0, 14);
  return `subprof_${token}`;
}

/**
 * Projects a private SubAdminAccount into a student-safe SubAdminPublicProfile (never contains `code`).
 */
export function toSubAdminPublicProfile(sub: SubAdminAccount): SubAdminPublicProfile {
  const profileId = getSubAdminPublicProfileId(sub);
  return {
    id: profileId,
    courseId: sub.courseId,
    courseTitle: sub.courseTitle,
    name: sub.name,
    ...(sub.avatarUrl ? { avatarUrl: sub.avatarUrl } : {}),
    status: sub.status === 'disabled' ? 'disabled' : 'active',
    ...(sub.activeUid ? { activeUid: sub.activeUid } : {}),
    updatedAt: sub.updatedAt || Date.now(),
  };
}

/**
 * Formats Firebase Auth errors cleanly, including auth/unauthorized-domain with exact hostname guidance.
 */
export function formatFirebaseAuthError(error: any, currentHostname?: string): {
  code: string;
  message: string;
  isUnauthorizedDomain: boolean;
  isCancelled: boolean;
} {
  const code = String(error?.code || '');
  const rawMsg = String(error?.message || '');
  const host =
    currentHostname ||
    (typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '');

  if (code === 'auth/unauthorized-domain' || rawMsg.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: host
        ? `Firebase: Error (auth/unauthorized-domain). Please add "${host}" to Firebase Console -> Authentication -> Settings -> Authorized domains.`
        : 'Firebase: Error (auth/unauthorized-domain). Please add this website domain to Firebase Console -> Authentication -> Settings -> Authorized domains.',
      isUnauthorizedDomain: true,
      isCancelled: false,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message: 'Google Sign-In popup was blocked by your browser. Please allow popups and try again.',
      isUnauthorizedDomain: false,
      isCancelled: false,
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      message: 'Google Sign-In was cancelled. Please try again.',
      isUnauthorizedDomain: false,
      isCancelled: true,
    };
  }

  if (code === 'auth/admin-restricted-operation' || rawMsg.includes('ADMIN_ONLY_OPERATION')) {
    return {
      code,
      message: 'Google Sign-In is required to continue.',
      isUnauthorizedDomain: false,
      isCancelled: false,
    };
  }

  return {
    code,
    message: rawMsg || 'Google authentication failed. Please try again.',
    isUnauthorizedDomain: false,
    isCancelled: false,
  };
}

export type GoogleCourseSignInDecision =
  | { action: 'main_admin_login' }
  | { action: 'claim_and_merge_code'; code: string }
  | { action: 'login_existing_gmail_courses'; activeCount: number }
  | { action: 'reject_new_user_no_code'; message: string };

/**
 * Pure decision helper for unified Google Sign-In + Course Code Merge flow:
 * - If course code entered -> claim & merge with Gmail account
 * - If no code entered & user has >= 1 active linked course on Gmail -> auto login (handles forgotten code)
 * - If no code entered & user is Main Admin -> activate admin login
 * - If no code entered & new user has 0 active courses on Gmail -> reject with "Please enter your course code to continue"
 */
export function resolveGoogleCourseLoginDecision(params: {
  enteredCode?: string;
  isMainAdminUser: boolean;
  existingLinkedActiveCourseCount: number;
}): GoogleCourseSignInDecision {
  const clean = (params.enteredCode || '').trim().toUpperCase();
  if (clean.length > 0) {
    return { action: 'claim_and_merge_code', code: clean };
  }
  if (params.isMainAdminUser) {
    return { action: 'main_admin_login' };
  }
  if (params.existingLinkedActiveCourseCount > 0) {
    return {
      action: 'login_existing_gmail_courses',
      activeCount: params.existingLinkedActiveCourseCount,
    };
  }
  return {
    action: 'reject_new_user_no_code',
    message: 'Please enter your course code to continue',
  };
}

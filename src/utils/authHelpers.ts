import { User } from 'firebase/auth';
import type { SubAdminAccount, SubAdminPublicProfile } from '../types';

export const MAIN_ADMIN_EMAILS = [
  'ai.clipzone.edu@gmail.com',
  'rajababum426@gmail.com',
] as const;

export function isMainAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return MAIN_ADMIN_EMAILS.includes(normalized as (typeof MAIN_ADMIN_EMAILS)[number]);
}

export function isVerifiedGoogleUser(user: User | null | undefined): boolean {
  if (!user || user.isAnonymous) return false;
  return Boolean(user.uid && user.email && user.emailVerified);
}

export function isFirebaseUserAdmin(user: User | null | undefined): boolean {
  if (!isVerifiedGoogleUser(user)) return false;
  return isMainAdminEmail(user?.email);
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

export function toSubAdminPublicProfile(account: SubAdminAccount): SubAdminPublicProfile {
  const id = getSubAdminPublicProfileId(account);
  return {
    id,
    courseId: account.courseId,
    courseTitle: account.courseTitle,
    name: account.name,
    ...(account.avatarUrl ? { avatarUrl: account.avatarUrl } : {}),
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
    return `This domain (${hostname}) is not authorized for Google Sign-In. Add "${hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`;
  }

  if (
    rawCode === 'auth/operation-not-allowed' ||
    rawCode === 'auth/admin-restricted-operation' ||
    rawMessage.includes('ADMIN_ONLY_OPERATION')
  ) {
    return 'Google Sign-In is required. Please click "Continue with Google" to sign in safely.';
  }

  if (rawCode === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before finishing. Please try again.';
  }

  if (rawCode === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }

  if (rawCode === 'auth/cancelled-popup-request') {
    return 'A Google sign-in request was already in progress. Please try again.';
  }

  if (rawCode === 'auth/network-request-failed') {
    return 'Network error while signing in with Google. Please check your internet connection.';
  }

  return fallbackMessage || rawMessage || 'Google Sign-In failed. Please try again.';
}

export type GoogleCourseLoginDecision =
  | { action: 'claim_code'; code: string }
  | { action: 'restore_linked_courses' }
  | { action: 'admin_bypass' }
  | { action: 'require_course_code'; message: string };

export function resolveGoogleCourseLoginDecision(params: {
  rawCourseCode?: string | null;
  linkedActiveKeyCount: number;
  isMainAdmin: boolean;
}): GoogleCourseLoginDecision {
  const cleaned = (params.rawCourseCode || '').trim().toUpperCase();
  if (cleaned) {
    return { action: 'claim_code', code: cleaned };
  }
  if (params.linkedActiveKeyCount > 0) {
    return { action: 'restore_linked_courses' };
  }
  if (params.isMainAdmin) {
    return { action: 'admin_bypass' };
  }
  return {
    action: 'require_course_code',
    message: 'Please enter your course code to continue',
  };
}

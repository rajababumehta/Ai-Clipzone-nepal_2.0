import type { Auth, User as FirebaseUser, UserCredential } from 'firebase/auth';

export function normalizeAdminSecretInput(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/["'“”‘’]/g, '')
    .toUpperCase();
}

export function extractAndCleanCode(text: string): string {
  if (!text) return '';
  const trimmed = String(text).trim();

  // Check for Sub-Admin code pattern (e.g. "SUB-123456", "SUB 123456", "SUB123456", "SUB-MYCOURSE")
  // Requires separator (-, _, whitespace) or digit immediately after SUB so words like "SUBJECT" are unaffected
  const subMatch = trimmed.match(/(?:^|[^A-Za-z0-9])SUB(?:\s*[-_]\s*|\s+|(?=\d))([A-Za-z0-9-]+)(?=$|[^A-Za-z0-9-])/i);
  if (subMatch && subMatch[1]) {
    return `SUB-${subMatch[1].replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}`;
  }

  // Check for standalone student CLIP pattern (e.g. "CLIP-123456", "CLIP 123456", "CLIP123456")
  // Requires separator (-, _, whitespace) or digit immediately after CLIP AND a single alphanumeric code suffix
  // so multi-segment or brand-prefixed admin secrets like "CLIPZONE-ADMIN-2026" or "CLIP-ADMIN-2026" are never truncated
  const clipMatch = trimmed.match(/(?:^|[^A-Za-z0-9])CLIP(?:\s*[-_]\s*|\s+|(?=\d))([A-Za-z0-9]+)(?=$|[^A-Za-z0-9-])/i);
  if (clipMatch && clipMatch[1]) {
    const afterMatchIdx = (clipMatch.index ?? 0) + clipMatch[0].length;
    const nextChar = trimmed.charAt(afterMatchIdx);
    if (nextChar !== '-') {
      return `CLIP-${clipMatch[1].toUpperCase()}`;
    }
  }

  return normalizeAdminSecretInput(trimmed);
}

export function isAnonymousAuthRestrictedError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  const message = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    code === 'auth/admin-restricted-operation' ||
    code === 'auth/operation-not-allowed' ||
    message.includes('ADMIN_ONLY_OPERATION') ||
    message.includes('OPERATION_NOT_ALLOWED')
  );
}

export function formatAuthInitFailureMessage(
  err: unknown,
  options?: { needsAdminSetup?: boolean; context?: 'student' | 'admin' }
): string {
  if (isAnonymousAuthRestrictedError(err)) {
    if (options?.context === 'admin' || options?.needsAdminSetup) {
      return 'Admin secret is not set on this server and Firebase Anonymous Sign-In is disabled. Use Admin Login → Sign in with Google Admin, or enable Anonymous Sign-In in Firebase Console.';
    }
    return 'Google Sign-In is required to unlock your course (Anonymous Sign-In is disabled). Click "Continue with Google" below to sign in and activate your code.';
  }
  return 'Authentication initialization failed. Please check your internet connection or refresh and try again.';
}

export function isUnauthorizedDomainError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain');
}

export function formatGoogleSignInErrorMessage(
  err: unknown,
  hostname?: string
): { message: string; type: 'info' | 'error'; isUnauthorizedDomain: boolean } {
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: 'Google sign-in was cancelled.',
      type: 'info',
      isUnauthorizedDomain: false,
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      message: 'Popup was blocked by your browser. Please allow popups and try again.',
      type: 'error',
      isUnauthorizedDomain: false,
    };
  }
  if (isUnauthorizedDomainError(err)) {
    const resolvedHost =
      hostname ||
      (typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '') ||
      'this domain';
    return {
      message: `Domain "${resolvedHost}" is not authorized for Google Sign-In. Add "${resolvedHost}" in Firebase Console → Authentication → Settings → Authorized domains.`,
      type: 'error',
      isUnauthorizedDomain: true,
    };
  }
  const rawMsg =
    err instanceof Error
      ? err.message
      : String((err as { message?: unknown })?.message || '');
  return {
    message: rawMsg || 'Google sign-in failed. Please try again.',
    type: 'error',
    isUnauthorizedDomain: false,
  };
}

export interface EnsureStudentAuthResult {
  ok: boolean;
  user: FirebaseUser | null;
  error?: unknown;
  anonymousRestricted?: boolean;
}

export async function ensureStudentAuthSession(params: {
  auth: Auth;
  signInAnonymouslyFn: (a: Auth) => Promise<UserCredential>;
  signInWithCustomTokenFn: (a: Auth, token: string) => Promise<UserCredential>;
  deviceId: string;
  fetchFn?: typeof fetch;
}): Promise<EnsureStudentAuthResult> {
  const { auth, signInAnonymouslyFn, signInWithCustomTokenFn, deviceId, fetchFn = fetch } = params;

  if (auth.currentUser) {
    return { ok: true, user: auth.currentUser };
  }

  let anonErr: unknown = null;
  try {
    const cred = await signInAnonymouslyFn(auth);
    if (cred?.user) {
      return { ok: true, user: cred.user };
    }
  } catch (err) {
    anonErr = err;
  }

  // If Anonymous Auth is disabled in Firebase Console, try server-minted custom guest token (when Admin SDK is configured)
  try {
    const res = await fetchFn('/api/auth/guest-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.ok && typeof json?.customToken === 'string' && json.customToken) {
        const cred = await signInWithCustomTokenFn(auth, json.customToken);
        if (cred?.user) {
          return { ok: true, user: cred.user };
        }
      }
    }
  } catch {
    // Fall through with original anonErr
  }

  return {
    ok: false,
    user: auth.currentUser || null,
    error: anonErr,
    anonymousRestricted: isAnonymousAuthRestrictedError(anonErr),
  };
}

export const ENTER_COURSE_CODE_MESSAGE = 'Please enter your course code to continue.';

export type StudentGoogleAuthAction =
  | { action: 'claim_and_login'; code: string }
  | { action: 'restore_returning_login'; restoredCourseIds: string[] }
  | { action: 'reject_missing_code'; message: string };

export function resolveStudentGoogleAuthAction(params: {
  enteredCodeRaw: string;
  restoredActiveCourseIds: string[];
}): StudentGoogleAuthAction {
  const raw = String(params.enteredCodeRaw || '').trim();
  const cleanedCode = extractAndCleanCode(raw);
  if (raw && cleanedCode) {
    return { action: 'claim_and_login', code: cleanedCode };
  }

  const activeIds = Array.isArray(params.restoredActiveCourseIds)
    ? params.restoredActiveCourseIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
    : [];
  if (activeIds.length > 0) {
    return { action: 'restore_returning_login', restoredCourseIds: activeIds };
  }

  return {
    action: 'reject_missing_code',
    message: ENTER_COURSE_CODE_MESSAGE,
  };
}


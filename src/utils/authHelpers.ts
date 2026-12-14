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

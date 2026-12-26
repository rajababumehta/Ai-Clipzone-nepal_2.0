import type { Course } from '../types';
import { getCourseSlug } from './seoRouting';

export function getCourseSharePath(course: Partial<Course>): string {
  return `/courses/${getCourseSlug(course)}`;
}

export function getCourseShareUrl(course: Partial<Course>): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hamrolms.vercel.app';
  return `${origin}${getCourseSharePath(course)}`;
}

export function getCourseEnrollPath(course: Partial<Course>): string {
  return `${getCourseSharePath(course)}?enroll=1`;
}

export function getCourseEnrollUrl(course: Partial<Course>): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hamrolms.vercel.app';
  return `${origin}${getCourseEnrollPath(course)}`;
}

export interface ExternalBrowserTargets {
  isAndroid: boolean;
  directUrl: string;
  chromeUrl: string;
  firefoxUrl: string;
  firefoxSchemeUrl: string;
  googleUrl: string;
  anyBrowserUrl: string;
}

/**
 * Ensures external browser launches include `browser=1` so the destination
 * browser does not misclassify `document.referrer = android-app://...` as app mode.
 */
export function withExternalBrowserParam(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('browser')) {
      parsed.searchParams.set('browser', '1');
    }
    return parsed.toString();
  } catch {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return /[?&]browser=1(?:&|$)/.test(rawUrl) ? rawUrl : `${rawUrl}${sep}browser=1`;
  }
}

/**
 * Builds a spec-compliant Android Intent URI with ACTION_VIEW + BROWSABLE.
 * Omits S.browser_fallback_url intentionally so Chrome/TWA never loops silently
 * back into the in-app page when a specific browser package is missing or blocked.
 */
export function getAndroidBrowserIntentUrl(rawUrl: string, packageName?: string): string {
  const safeUrl = withExternalBrowserParam(rawUrl);
  const match = safeUrl.match(/^(https?):\/\/(.+)$/i);
  if (!match) return safeUrl;
  const scheme = match[1].toLowerCase();
  const hostAndPath = match[2];
  const pkgPart = packageName ? `package=${packageName};` : '';
  return `intent://${hostAndPath}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;${pkgPart}end;`;
}

/**
 * Returns direct and Android-specific browser launch targets (Chrome intent,
 * Firefox custom scheme + intent, Google app intent, and generic browser intent).
 */
export function getExternalBrowserTargets(rawUrl: string): ExternalBrowserTargets {
  const directUrl = withExternalBrowserParam(rawUrl);
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');

  if (!isAndroid) {
    return {
      isAndroid: false,
      directUrl,
      chromeUrl: directUrl,
      firefoxUrl: directUrl,
      firefoxSchemeUrl: directUrl,
      googleUrl: directUrl,
      anyBrowserUrl: directUrl,
    };
  }

  return {
    isAndroid: true,
    directUrl,
    chromeUrl: getAndroidBrowserIntentUrl(directUrl, 'com.android.chrome'),
    firefoxUrl: getAndroidBrowserIntentUrl(directUrl, 'org.mozilla.firefox'),
    firefoxSchemeUrl: `firefox://open-url?url=${encodeURIComponent(directUrl)}`,
    googleUrl: getAndroidBrowserIntentUrl(directUrl, 'com.google.android.googlequicksearchbox'),
    anyBrowserUrl: getAndroidBrowserIntentUrl(directUrl),
  };
}

/**
 * Returns the primary external browser URL (Chrome Intent on Android, direct HTTPS elsewhere).
 */
export function getExternalBrowserUrl(rawUrl: string): string {
  return getExternalBrowserTargets(rawUrl).chromeUrl;
}

function triggerAnchorNavigation(url: string, openInNewTab = false): void {
  if (typeof document === 'undefined') return;
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    if (openInNewTab || url.startsWith('http')) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    // Delay removal so Android WebView / TWA intent handlers finish picking up the navigation
    window.setTimeout(() => {
      try {
        anchor.remove();
      } catch {}
    }, 2000);
  } catch {
    try {
      window.location.href = url;
    } catch {}
  }
}

/**
 * Watches whether the browser actually left the app after a user-gesture tap.
 * Does NOT call `intent://` or `window.open` inside `setTimeout` because Android
 * Chrome strictly blocks external launches once the user-gesture token expires.
 */
export function scheduleExternalBrowserFallback(
  rawUrl: string,
  onStillInApp?: () => void
): () => void {
  const targets = getExternalBrowserTargets(rawUrl);
  if (!targets.isAndroid || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let leftApp = false;
  let timer: number | undefined;

  const cleanup = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', handleLeave);
    window.removeEventListener('pagehide', handleLeave);
    window.removeEventListener('blur', handleLeave);
  };

  const handleLeave = () => {
    if (document.hidden || !document.hasFocus()) {
      leftApp = true;
      cleanup();
    }
  };

  document.addEventListener('visibilitychange', handleLeave);
  window.addEventListener('pagehide', handleLeave);
  window.addEventListener('blur', handleLeave);

  timer = window.setTimeout(() => {
    cleanup();
    if (!leftApp && !document.hidden) {
      onStillInApp?.();
    }
  }, 1100);

  return cleanup;
}

/**
 * Attempts to open the course payment link in the device's external browser
 * synchronously during a user click gesture (no delayed `setTimeout` popups).
 */
export function openCourseEnrollInBrowser(
  course: Partial<Course>,
  options?: { onAllFailed?: () => void }
): string {
  const enrollUrl = getCourseEnrollUrl(course);
  const targets = getExternalBrowserTargets(enrollUrl);

  if (targets.isAndroid) {
    triggerAnchorNavigation(targets.chromeUrl, false);
    scheduleExternalBrowserFallback(enrollUrl, options?.onAllFailed);
  } else {
    triggerAnchorNavigation(targets.directUrl, true);
  }

  return enrollUrl;
}

/**
 * Copies plain text using Clipboard API with a textarea fallback for older WebViews.
 * Zero network or Firestore reads.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
  } catch {}

  return false;
}

/**
 * Copies plain text using Clipboard API with a textarea fallback for older WebViews.
 * Zero network or Firestore reads.
 */
export async function copyCourseLinkToClipboard(course: Partial<Course>): Promise<string | null> {
  const url = getCourseShareUrl(course);
  const ok = await copyTextToClipboard(url);
  return ok ? url : null;
}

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
 * Returns direct and Android-specific browser launch targets (Chrome first,
 * then Firefox, Google app, or generic system browser chooser).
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
      googleUrl: directUrl,
      anyBrowserUrl: directUrl,
    };
  }

  return {
    isAndroid: true,
    directUrl,
    chromeUrl: getAndroidBrowserIntentUrl(directUrl, 'com.android.chrome'),
    firefoxUrl: getAndroidBrowserIntentUrl(directUrl, 'org.mozilla.firefox'),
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
 * Monitors whether an external Android browser launch succeeded; if the app
 * remains visible (Chrome missing/disabled or TWA blocked explicit package),
 * automatically retries with a generic BROWSABLE browser intent (Firefox,
 * Google, Samsung Internet, etc.) and then a `_blank` window fallback.
 */
export function scheduleExternalBrowserFallback(
  rawUrl: string,
  onAllFailed?: () => void
): () => void {
  const targets = getExternalBrowserTargets(rawUrl);
  if (!targets.isAndroid || typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let cancelled = false;
  let step1Timer: number | undefined;
  let step2Timer: number | undefined;

  const cleanup = () => {
    cancelled = true;
    if (step1Timer !== undefined) window.clearTimeout(step1Timer);
    if (step2Timer !== undefined) window.clearTimeout(step2Timer);
    document.removeEventListener('visibilitychange', handleLeave);
    window.removeEventListener('pagehide', handleLeave);
    window.removeEventListener('blur', handleLeave);
  };

  const handleLeave = () => {
    if (document.hidden || !document.hasFocus()) {
      cleanup();
    }
  };

  document.addEventListener('visibilitychange', handleLeave);
  window.addEventListener('pagehide', handleLeave);
  window.addEventListener('blur', handleLeave);

  step1Timer = window.setTimeout(() => {
    if (cancelled || document.hidden) {
      cleanup();
      return;
    }
    // Chrome didn't open — fall back to any installed browser (Firefox, Google, Samsung Internet, chooser)
    triggerAnchorNavigation(targets.anyBrowserUrl, false);

    step2Timer = window.setTimeout(() => {
      if (cancelled || document.hidden) {
        cleanup();
        return;
      }
      // Last resort for strict WebViews that ignore intent://
      try {
        window.open(targets.directUrl, '_blank', 'noopener,noreferrer');
      } catch {}
      cleanup();
      onAllFailed?.();
    }, 900);
  }, 750);

  return cleanup;
}

/**
 * Directly opens the course payment link in the device's external browser
 * (Chrome first on Android, automatically falling back to Firefox/Google/any browser).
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

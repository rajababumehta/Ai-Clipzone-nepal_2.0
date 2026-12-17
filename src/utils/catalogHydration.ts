import type { Course, LiveSession, PaymentQrConfig, SiteSettingsConfig, SubAdminAccount } from '../types';

export interface SsrBootstrapState {
  courses?: any[];
  subAdmins?: any[];
  subAdminsResolved?: boolean;
  liveFetched?: boolean;
  deletedCourseIds?: string[];
  hiddenCourseIds?: string[];
  coursesSeeded?: boolean;
  siteSettings?: Partial<SiteSettingsConfig> | null;
  paymentQr?: Partial<PaymentQrConfig> | null;
  liveSessions?: LiveSession[];
}

export function resolveInitialCatalogHydration(params: {
  boot: SsrBootstrapState | null | undefined;
  deletedIds: string[];
  cachedCourses: Course[];
  hasCachedCatalog: boolean;
  isOnline: boolean;
  sanitizeCourse: (c: any, index: number) => Course;
}): { courses: Course[]; hasCatalog: boolean; fromLiveBootstrap: boolean } {
  const { boot, deletedIds, cachedCourses, hasCachedCatalog, isOnline, sanitizeCourse } = params;
  const deletedSet = new Set(deletedIds.map(String));
  const bootHiddenSet = new Set<string>(
    Array.isArray(boot?.hiddenCourseIds) ? boot.hiddenCourseIds.map(String) : []
  );

  // 1. Live SSR bootstrap: hydrate immediately ONLY when SSR actually fetched fresh live data
  if (boot && boot.liveFetched === true && Array.isArray(boot.courses)) {
    const cachedById = new Map<string, Course>();
    for (const c of cachedCourses) {
      if (c?.id) cachedById.set(c.id, c);
    }

    const hydrated = boot.courses
      .filter((c: any) => c && c.id && !deletedSet.has(String(c.id)))
      .map((c: any, index: number) => {
        const sanitized = sanitizeCourse(c, index);
        const existing = cachedById.get(sanitized.id);
        return {
          ...sanitized,
          ...(sanitized.isHidden === true || bootHiddenSet.has(sanitized.id) ? { isHidden: true } : {}),
          videos: Array.isArray(sanitized.videos) && sanitized.videos.length > 0 ? sanitized.videos : (existing?.videos || []),
          pdfs: Array.isArray(sanitized.pdfs) && sanitized.pdfs.length > 0 ? sanitized.pdfs : (existing?.pdfs || []),
        };
      });

    if (hydrated.length > 0 || boot.coursesSeeded === true || bootHiddenSet.size > 0) {
      const hydratedIds = new Set(hydrated.map((c) => c.id));
      // Only carry over locally known hidden courses whose IDs are confirmed hidden by server
      const confirmedHiddenExtras = cachedCourses
        .filter((c) => !hydratedIds.has(c.id) && bootHiddenSet.has(c.id))
        .map((c) => ({ ...c, isHidden: true }));
      const merged = [...hydrated, ...confirmedHiddenExtras].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return { courses: merged, hasCatalog: true, fromLiveBootstrap: true };
    }
  }

  // 2. Strictly offline mode: allow verified localStorage cache so enrolled/offline viewing still works
  if (!isOnline && hasCachedCatalog) {
    return { courses: cachedCourses, hasCatalog: true, fromLiveBootstrap: false };
  }

  // 3. Online without verified live SSR payload: NEVER flash stale localStorage or seed courses!
  //    Show loading skeletons until live Firebase/server fetch completes.
  return { courses: [], hasCatalog: false, fromLiveBootstrap: false };
}

export function resolveInitialSubAdminsHydration(params: {
  boot: SsrBootstrapState | null | undefined;
  cachedPublicSubAdmins: SubAdminAccount[];
  cachedAdminSubAdmins: SubAdminAccount[];
  builtInSubAdmins: any[];
  isOnline: boolean;
  toPublicSubAdmins: (list: any[]) => SubAdminAccount[];
}): { activeSubAdmins: SubAdminAccount[]; isSubAdminsResolved: boolean } {
  const { boot, cachedPublicSubAdmins, cachedAdminSubAdmins, builtInSubAdmins, isOnline, toPublicSubAdmins } = params;
  const builtIn = toPublicSubAdmins(builtInSubAdmins);

  if (boot && boot.liveFetched === true && boot.subAdminsResolved === true && Array.isArray(boot.subAdmins)) {
    return {
      activeSubAdmins: toPublicSubAdmins([...builtIn, ...boot.subAdmins]),
      isSubAdminsResolved: true,
    };
  }

  if (!isOnline) {
    const offlineList = toPublicSubAdmins([
      ...builtIn,
      ...(cachedPublicSubAdmins.length > 0 ? cachedPublicSubAdmins : cachedAdminSubAdmins),
    ]);
    return {
      activeSubAdmins: offlineList,
      isSubAdminsResolved: true,
    };
  }

  // Wait for live sub_admins resolution before attaching default/cached instructors
  return {
    activeSubAdmins: [],
    isSubAdminsResolved: false,
  };
}

export function resolveInitialSiteSettingsHydration(params: {
  boot: SsrBootstrapState | null | undefined;
  savedSiteSettings: Partial<SiteSettingsConfig> | null;
  isOnline: boolean;
  normalizeSiteSettings: (data: Partial<SiteSettingsConfig>) => SiteSettingsConfig;
  defaultSettings: SiteSettingsConfig;
}): SiteSettingsConfig {
  const { boot, savedSiteSettings, isOnline, normalizeSiteSettings, defaultSettings } = params;

  if (boot?.liveFetched === true && boot.siteSettings && typeof boot.siteSettings === 'object') {
    return normalizeSiteSettings(boot.siteSettings);
  }

  if (!isOnline && savedSiteSettings) {
    return normalizeSiteSettings(savedSiteSettings);
  }

  return {
    ...defaultSettings,
    showNoticeBanner: false,
    noticeBannerText: '',
  };
}

export function resolveInitialPaymentConfigHydration(params: {
  boot: SsrBootstrapState | null | undefined;
  savedPaymentConfig: Partial<PaymentQrConfig> | null;
  isOnline: boolean;
  defaultPaymentConfig: PaymentQrConfig;
}): PaymentQrConfig {
  const { boot, savedPaymentConfig, isOnline, defaultPaymentConfig } = params;

  if (boot?.liveFetched === true && boot.paymentQr && typeof boot.paymentQr === 'object') {
    return { ...defaultPaymentConfig, ...(boot.paymentQr as PaymentQrConfig) };
  }

  if (!isOnline && savedPaymentConfig) {
    return { ...defaultPaymentConfig, ...savedPaymentConfig };
  }

  return defaultPaymentConfig;
}

export function resolveInitialLiveSessionsHydration(params: {
  boot: SsrBootstrapState | null | undefined;
  savedLiveSessions: LiveSession[];
  isOnline: boolean;
}): LiveSession[] {
  const { boot, savedLiveSessions, isOnline } = params;

  if (boot?.liveFetched === true && Array.isArray(boot.liveSessions)) {
    return boot.liveSessions;
  }

  if (!isOnline && Array.isArray(savedLiveSessions)) {
    return savedLiveSessions;
  }

  return [];
}

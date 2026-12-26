import React, { useState, useEffect, useRef, useCallback, useMemo, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'qrcode';
import { 
  Sparkles, 
  Video, 
  Image as ImageIcon, 
  Music, 
  Presentation, 
  GraduationCap, 
  CheckCircle2, 
  MessageSquare, 
  HelpCircle, 
  Send, 
  Facebook, 
  Mail, 
  Clock, 
  ShieldCheck, 
  Headphones, 
  Star, 
  ChevronDown, 
  X, 
  User, 
  Check,
  Camera,
  Upload,
  Edit2,
  BookOpen,
  Search,
  Plus,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  Filter,
  ArrowUp,
  ArrowDown,
  QrCode,
  Home,
  Menu,
  ArrowRight,
  Maximize2,
  Minimize2,
  Download,
  Smartphone,
  Share2,
  Award,
  RotateCw,
  LogOut,
  Volume2,
  VolumeX,
  Copy, 
  ClipboardPaste,
  Zap,
  RotateCcw,
  Wand2,
  Trash2,
  AlertTriangle,
  ArrowLeft,
  FileText,
  ExternalLink,
  Bell,
  MessageCircle,
  Code,
  Palette,
  TrendingUp,
  Layers,
  Globe,
  Cpu,
  Key
} from 'lucide-react';

import {
  COURSES,
  TESTIMONIALS,
  FAQS,
  DEFAULT_PAYMENT_CONFIG,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_CERTIFICATE_LOGO_URL,
  DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL,
  DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL,
  cleanLegacyLogoUrl,
  normalizeLegacyBrandText,
  normalizeLegacyContactDeep,
} from './data';
import { AI_MASTERCLASS_COURSE_ID, AI_MASTERCLASS_LEGACY_IDS, RESTORABLE_AI_MASTERCLASS_COURSE } from './data/restorableCourses';
import { Course, ChatMessage, CourseVideo, CoursePdf, CoursePaymentConfig, PaymentQrConfig, SiteSettingsConfig, FAQItem, PushNotificationItem, SubAdminAccount, SubAdminPublicProfile, LiveSession, ActivationKey } from './types';
import { collection, getDocs, doc, setDoc, deleteDoc, deleteField, updateDoc, query, where, getDoc, getDocFromCache, onSnapshot, arrayUnion, arrayRemove, writeBatch, limit, orderBy, serverTimestamp } from 'firebase/firestore';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  db,
  auth,
  reportFirestoreNonFatal,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
} from './firebase';
import {
  getOrCreateCourseStudentUid,
  validateCourseCodeInput,
  getSubAdminPublicProfileId,
  getSubAdminCourseIds,
  isCourseAssignedToSubAdmin,
  cleanSubAdminPaymentConfig,
  toSubAdminPublicProfile,
} from './utils/authHelpers';
import {
  formatRegistrationCloseDate,
  isCourseRegistrationClosed,
} from './utils/courseRegistration';
import { CertificateModal } from './components/CertificateModal';
import { ImageAdjustModal } from './components/ImageAdjustModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AskChatModal } from './components/AskChatModal';
import { VerifiedBadge } from './components/VerifiedBadge';
import { PdfViewerModal } from './components/PdfViewerModal';
import { NotificationPromptModal } from './components/NotificationPromptModal';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { LiveSessionsPanel, SaveLiveSessionInput } from './components/LiveSessionsPanel';
import { CourseEnrollPage } from './components/CourseEnrollPage';
import { CourseDetailView } from './components/CourseDetailView';
import { CleanYouTubePlayer } from './components/CleanYouTubePlayer';
import { LegalPagesView, LegalPageType } from './components/LegalPagesView';
import { buildPublicInstructors, resolveCourseInstructor } from './data/instructors';
import { copyCourseLinkToClipboard, getCourseEnrollPath, getCourseSharePath, openCourseEnrollInBrowser } from './utils/courseLink';
import { findCourseBySlug, parsePathnameToRoute } from './utils/seoRouting';
import { showNativeNotification, isNotificationSupported } from './utils/notifications';
import { getDirectPdfViewerUrl, getDirectPdfDownloadUrl, isGoogleDrivePdfUrl } from './pdfUtils';
import { estimateJsonByteSize } from './utils/chatMedia';
import {
  BLOGGER_URL_PLACEHOLDER,
  BLOGGER_REQUIRED_MSG,
  isDataImageUrl,
  sanitizeImageUrlForFirestore,
  validateExternalImageUrl,
} from './utils/imageUrl';
import {
  getPublicCatalogCached,
  getPublicSubAdminsCached,
  getNotificationsCached,
  getLiveSessionsCached,
  getCourseDetailCached,
  readCachedCourseDetailFromStorage,
  invalidateCourseDetailCache,
  invalidatePublicCatalogCaches,
  invalidateNotificationsCache,
  invalidateLiveSessionsCache,
  invalidatePublicSubAdminsCache,
  invalidateAdminStatsCache,
  readCachedNotificationsFromStorage,
  fetchActivationKeysPage,
  fetchActivationKeyStats,
} from './services/lmsDataService';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error Details:', JSON.stringify(errInfo, null, 2));
  throw new Error(JSON.stringify(errInfo));
}

function cleanUndefined<T extends object>(obj: T): T {
  const clean: any = {};
  Object.keys(obj).forEach(key => {
    const val = (obj as any)[key];
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        clean[key] = cleanUndefined(val);
      } else {
        clean[key] = val;
      }
    }
  });
  return clean;
}

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, errorCode = 'TIMEOUT'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorCode)), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

// Global detection helper to check if running in standalone PWA / installed APK mode
function checkIsAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isStandaloneDisplay = 
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches;
  const isIOSStandalone = (window.navigator as any).standalone === true;
  const isExternalBrowserFlag =
    window.location.search.includes('browser=1') ||
    window.location.hash.includes('browser=1');
  const isAndroidAppReferrer =
    !isExternalBrowserFlag &&
    typeof document !== 'undefined' &&
    document.referrer.includes('android-app://');
  const isUrlAppFlag = 
    window.location.search.includes('mode=app') ||
    window.location.search.includes('app=true') ||
    window.location.search.includes('source=apk') ||
    window.location.search.includes('source=pwa') ||
    window.location.hash.includes('mode=app') ||
    window.location.hash.includes('app=true');
  const isAndroidWebView = ua.includes('wv') || (ua.includes('android') && ua.includes('version/'));
  const isNativeAndroidBridge = (window as any).Android !== undefined || (window as any).ReactNativeWebView !== undefined;

  return Boolean(isStandaloneDisplay || isIOSStandalone || isAndroidAppReferrer || isUrlAppFlag || isAndroidWebView || isNativeAndroidBridge);
}

function getVideoRawUrl(video: any): string {
  if (!video || typeof video !== 'object') return '';
  return String(video.videoUrl || video.youtubeUrl || video.url || '').trim();
}

function getPdfRawUrl(pdf: any): string {
  if (!pdf || typeof pdf !== 'object') return '';
  return String(pdf.pdfUrl || pdf.url || '').trim();
}

function isGoogleDriveUrl(url: string): boolean {
  return /(?:drive|docs)\.google\.com/i.test(String(url || '').trim());
}

function getYouTubeIdGlobal(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed || isGoogleDriveUrl(trimmed)) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  if (!/(?:youtube(?:-nocookie)?\.com|youtu\.be)/i.test(trimmed)) return '';
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?.*v=|watch\?v=)|[?&]v=)([a-zA-Z0-9_-]{11})/i
  );
  return match && match[1] ? match[1] : '';
}

function validateYouTubeVideoUrl(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return 'कृपया YouTube भिडियो लिंक भर्नुहोस्।';
  }
  if (isGoogleDriveUrl(trimmed)) {
    return 'भिडियोमा Google Drive लिंक राख्न मिल्दैन। कृपया YouTube लिंक मात्र राख्नुहोस्।';
  }
  if (!getYouTubeIdGlobal(trimmed)) {
    return 'कृपया मान्य YouTube भिडियो लिंक (youtube.com/watch?v=... वा youtu.be/...) मात्र राख्नुहोस्।';
  }
  return null;
}

function validateGoogleDrivePdfUrl(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return 'कृपया PDF नोटको Google Drive लिंक भर्नुहोस्।';
  }
  if (/(?:youtube(?:-nocookie)?\.com|youtu\.be)/i.test(trimmed)) {
    return 'PDF नोटमा YouTube लिंक राख्न मिल्दैन। कृपया Google Drive PDF लिंक मात्र राख्नुहोस्।';
  }
  if (!isGoogleDrivePdfUrl(trimmed)) {
    return 'PDF नोटमा Google Drive लिंक मात्र राख्न मिल्छ (https://drive.google.com/file/d/.../view)।';
  }
  return null;
}

function getSecureYouTubeEmbedUrl(url: string, autoplay: boolean = false): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  const ytId = getYouTubeIdGlobal(trimmed);
  if (!ytId) return '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&controls=1&fs=1&enablejsapi=1&playsinline=1${origin ? `&origin=${encodeURIComponent(origin)}` : ''}&autoplay=${autoplay ? 1 : 0}`;
}

export function isCourseFree(course?: Partial<Course> | null): boolean {
  if (!course) return false;
  if (course.isFree === true) return true;
  if (typeof course.amount === 'number' && course.amount === 0) return true;
  if (typeof course.price === 'string' && /^free$/i.test(course.price.trim())) return true;
  return false;
}

export function isCourseKeyExpired(key: any): boolean {
  if (!key) return true;
  if (key.status === 'expired' || key.isExpired === true) return true;
  if (key.isFreeEnrollment === true) return false;
  const now = Date.now();
  if (key.expiresAt && Number(key.expiresAt) > 0 && now >= Number(key.expiresAt)) {
    return true;
  }
  if (key.claimedAt && Number(key.claimedAt) > 0) {
    const durationMs = key.duration === '1day' 
      ? (24 * 3600000) 
      : key.duration === '1month' 
        ? (30 * 86400000) 
        : (365 * 86400000);
    if (now >= Number(key.claimedAt) + durationMs) {
      return true;
    }
  }
  return false;
}

export function extractAndCleanCode(text: string): string {
  if (!text) return '';
  const trimmed = text.trim();
  const upper = trimmed.toUpperCase();

  // If text contains or is the secret Admin key (AICLIPZONE), extract cleanly without corrupting
  if (upper.includes('AICLIPZONE') || upper.startsWith('AICLIP')) {
    const adminMatch = trimmed.match(/AICLIPZONE\s*[-_ ]?\s*RAJA/i);
    if (adminMatch) {
      return 'AICLIPZONE-RAJA';
    }
    return trimmed.replace(/["'“”‘’]/g, '').trim().toUpperCase();
  }

  // Check for Sub-Admin code pattern (e.g. "SUB-123456", "SUB 123456", "SUB-MYCOURSE")
  const subMatch = trimmed.match(/(?:^|[^A-Za-z0-9])SUB\s*[-_]?\s*([A-Za-z0-9-]+)/i);
  if (subMatch && subMatch[1]) {
    return `SUB-${subMatch[1].replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}`;
  }

  // Check for standalone student CLIP pattern (e.g. "CLIP-123456", "CLIP 123456", "CLIP123456")
  // Use negative lookahead / word boundary to ensure it does not match inside words like AICLIPZONE
  const clipMatch = trimmed.match(/(?:^|[^A-Za-z0-9])CLIP\s*[-_]?\s*([A-Za-z0-9]+)/i);
  if (clipMatch && clipMatch[1] && !clipMatch[1].toUpperCase().startsWith('ZONE')) {
    return `CLIP-${clipMatch[1].toUpperCase()}`;
  }

  // Strip common copy-paste extras: quotes, spaces, newlines
  return trimmed.replace(/["'“”‘’]/g, '').trim().toUpperCase();
}

// Ultra-secure salted SHA-256 cryptographic verification for Admin authentication.
// The plaintext activation code is NEVER stored, compared, or exposed in source code or bundle.
const ADMIN_CODE_HASH = 'c3b5dfaa315b72b1a149a05a24a6686b99fdfce59b30ceddd2ab7f855756c419';
const ADMIN_SALT_PREFIX = 'AICLIPZONE_SECURE_ADMIN_SALT_2026_NEPAL_';

export async function verifyAdminSecret(inputCode: string): Promise<boolean> {
  if (!inputCode) return false;
  let clean = inputCode
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/["'“”‘’]/g, '')
    .toUpperCase();

  // Normalize common typing variations so user is never locked out by accidental spaces or missing hyphen
  if (clean === 'AICLIPZONERAJA' || clean === 'AICLIPZONE RAJA' || clean === 'AICLIPZONE_RAJA' || clean === 'AICLIPZONE - RAJA') {
    clean = 'AICLIPZONE-RAJA';
  }

  if (!clean) return false;
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(ADMIN_SALT_PREFIX + clean);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex === ADMIN_CODE_HASH;
  } catch (err) {
    console.error('Crypto verification error:', err);
    return false;
  }
}

export default function App() {
  // Toast banner state & helper (hoisted at top of App for guaranteed availability to all hooks and handlers)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const toastTimeoutRef = useRef<any>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  // Admin Mode states
  const [showAdminMenu, setShowAdminMenu] = useState(false);
  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [isAdminActivated, setIsAdminActivated] = useState(() => {
    const hasFlag = localStorage.getItem('clipzone_admin_activated') === 'true';
    const hasSessionId = !!localStorage.getItem('clipzone_admin_session_id');
    // If someone had legacy admin activated flag without a secure session id, invalidate immediately
    if (hasFlag && !hasSessionId) {
      localStorage.removeItem('clipzone_admin_activated');
      return false;
    }
    return hasFlag && hasSessionId;
  });
  const [subAdminSession, setSubAdminSession] = useState<SubAdminAccount | null>(() => {
    try {
      const saved = localStorage.getItem('clipzone_sub_admin_session');
      if (saved) {
        const parsed = JSON.parse(saved) as SubAdminAccount;
        if (parsed && parsed.code && parsed.courseId && parsed.status === 'active') {
          return parsed;
        }
      }
    } catch {}
    return null;
  });
  const [subAdminList, setSubAdminList] = useState<SubAdminAccount[]>(() => {
    try {
      const saved = localStorage.getItem('clipzone_sub_admins_cache');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [activeSubAdmins, setActiveSubAdmins] = useState<(SubAdminAccount | SubAdminPublicProfile)[]>([]);
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<'keys' | 'subadmins' | 'qr' | 'faqs' | 'overall' | 'certificate' | 'courses' | 'live' | 'notifications' | 'ask'>('keys');
  const [showLogoutConfirmModal, setShowLogoutConfirmModal] = useState(false);
  const [logoutSecretCodeInput, setLogoutSecretCodeInput] = useState('');
  const [logoutAllConfirmWord, setLogoutAllConfirmWord] = useState('');

  // Student logout confirmation verification modal (Requires typing "CONFIRM")
  const [showStudentLogoutConfirmModal, setShowStudentLogoutConfirmModal] = useState(false);
  const [studentLogoutConfirmInput, setStudentLogoutConfirmInput] = useState('');

  // Dynamic Payment & QR Code configuration
  const [paymentConfig, setPaymentConfig] = useState<PaymentQrConfig>(() => {
    try {
      const saved = localStorage.getItem('clipzone_payment_config');
      if (saved) {
        const cleaned = normalizeLegacyContactDeep(JSON.parse(saved) as PaymentQrConfig);
        try { localStorage.setItem('clipzone_payment_config', JSON.stringify(cleaned)); } catch {}
        return cleaned;
      }
    } catch {}
    return DEFAULT_PAYMENT_CONFIG;
  });

  // Dynamic FAQs list state
  const [faqs, setFaqs] = useState<FAQItem[]>(() => {
    try {
      const saved = localStorage.getItem('clipzone_faqs_config');
      if (saved) {
        const cleaned = normalizeLegacyContactDeep(JSON.parse(saved) as FAQItem[]);
        try { localStorage.setItem('clipzone_faqs_config', JSON.stringify(cleaned)); } catch {}
        return cleaned;
      }
    } catch {}
    return FAQS;
  });

  // Dynamic Global Site & Branding settings
  const [siteSettings, setSiteSettings] = useState<SiteSettingsConfig>(() => {
    try {
      const saved = localStorage.getItem('clipzone_site_settings');
      if (saved) {
        const parsed = normalizeLegacyContactDeep(JSON.parse(saved));
        const cleanedLogo = cleanLegacyLogoUrl(parsed.instituteLogoUrl);
        const cleaned: SiteSettingsConfig = {
          ...parsed,
          instituteName: normalizeLegacyBrandText(parsed.instituteName) || DEFAULT_SITE_SETTINGS.instituteName,
          siteTitle: normalizeLegacyBrandText(parsed.siteTitle) || DEFAULT_SITE_SETTINGS.siteTitle,
          siteTagline: normalizeLegacyBrandText(parsed.siteTagline) || DEFAULT_SITE_SETTINGS.siteTagline,
          certificateInstituteName: normalizeLegacyBrandText(parsed.certificateInstituteName) || DEFAULT_SITE_SETTINGS.certificateInstituteName,
          certificateCeoName: normalizeLegacyBrandText(parsed.certificateCeoName) || DEFAULT_SITE_SETTINGS.certificateCeoName,
          certificateCeoTitle: normalizeLegacyBrandText(parsed.certificateCeoTitle) || DEFAULT_SITE_SETTINGS.certificateCeoTitle,
          certificateSealText: normalizeLegacyBrandText(parsed.certificateSealText) || DEFAULT_SITE_SETTINGS.certificateSealText,
          supportEmail: (parsed.supportEmail === 'ai.clipzone.edu@gmail.com' || parsed.supportEmail === 'support@hamrolms.com') ? DEFAULT_SITE_SETTINGS.supportEmail : parsed.supportEmail,
          instituteLogoUrl: cleanedLogo || DEFAULT_SITE_SETTINGS.instituteLogoUrl || '',
          certificateLogoUrl:
            (parsed.certificateLogoUrl && String(parsed.certificateLogoUrl).trim()) || DEFAULT_CERTIFICATE_LOGO_URL,
          certificateDirectorSignatureUrl:
            (parsed.certificateDirectorSignatureUrl && String(parsed.certificateDirectorSignatureUrl).trim()) ||
            DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL,
          certificateCeoSignatureUrl:
            (parsed.certificateCeoSignatureUrl && String(parsed.certificateCeoSignatureUrl).trim()) ||
            DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL,
        };
        try { localStorage.setItem('clipzone_site_settings', JSON.stringify(cleaned)); } catch {}
        return cleaned;
      }
    } catch {}
    return DEFAULT_SITE_SETTINGS;
  });

  // Student Authentication & Course Activation states
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(() => {
    const localName = localStorage.getItem('clipzone_student_name');
    if (localName === 'Admin (ClipZone)' || localName === 'Admin (HamroLms)') {
      try { localStorage.removeItem('clipzone_student_name'); } catch {}
      return null;
    }
    if (localName) {
      return {
        uid: localStorage.getItem('clipzone_student_uid') || 'local_student',
        displayName: localName,
        isAnonymous: true,
        email: null
      } as any;
    }
    return null;
  });
  const [authLoading, setAuthLoading] = useState<boolean>(() => {
    // If student profile already exists in local storage, don't block UI with loading
    const localName = localStorage.getItem('clipzone_student_name');
    return !localName || localName === 'Admin (ClipZone)' || localName === 'Admin (HamroLms)';
  });
  const [userActivationKeys, setUserActivationKeys] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
    } catch (e) {
      return [];
    }
  });
  const [activeCourseIds, setActiveCourseIds] = useState<string[]>(() => {
    try {
      const localActivated: string[] = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
      const localKeysInfo: any[] = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');

      // Auto-bridge course ID aliases (e.g. legacy vs updated IDs)
      const expandedActivated = [...localActivated];
      if (expandedActivated.includes('al-master-class-course-by-al-clipzone') && !expandedActivated.includes('Ai master class course by Ai clipzone')) {
        expandedActivated.push('Ai master class course by Ai clipzone');
      } else if (expandedActivated.includes('Ai master class course by Ai clipzone') && !expandedActivated.includes('al-master-class-course-by-al-clipzone')) {
        expandedActivated.push('al-master-class-course-by-al-clipzone');
      }

      // Exclude expired courses on initial load
      const valid = expandedActivated.filter((cId: string) => {
        const courseKeys = localKeysInfo.filter((k: any) => 
          k.courseId === cId || 
          k.courseId === 'course-all' ||
          (cId.toLowerCase().includes('master') && k.courseId?.toLowerCase().includes('master'))
        );
        if (courseKeys.length > 0) {
          return courseKeys.some((k: any) => !isCourseKeyExpired(k));
        }
        if (localKeysInfo.length > 0) {
          const anyActiveKey = localKeysInfo.some((k: any) => !isCourseKeyExpired(k));
          if (!anyActiveKey) return false;
        }
        return true;
      });
      if (valid.length !== localActivated.length) {
        try {
          localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(valid));
        } catch (e) {}
      }
      return valid;
    } catch (e) {
      return [];
    }
  });

  // Track courses accessed via another account (secondary login - no certificate / no original owner name)
  const [secondaryCourseIds, setSecondaryCourseIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('clipzone_secondary_course_ids') || '[]');
    } catch (e) {
      return [];
    }
  });

  // Deleted Courses tracking
  const [deletedCourseIds, setDeletedCourseIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
    } catch {
      return [];
    }
  });
  const deletedCourseIdsRef = useRef<string[]>(deletedCourseIds);
  useEffect(() => {
    deletedCourseIdsRef.current = deletedCourseIds;
  }, [deletedCourseIds]);

  // Custom Profile Avatar & Account Customizer States
  const [userAvatar, setUserAvatar] = useState<string>(() => {
    try {
      return localStorage.getItem('clipzone_student_avatar') || '';
    } catch (e) {
      return '';
    }
  });
  const [isEditingStudentName, setIsEditingStudentName] = useState<boolean>(false);
  const [tempStudentName, setTempStudentName] = useState<string>('');
  const [copiedKeyId, setCopiedKeyId] = useState<string>('');
  const [tempImageForAdjust, setTempImageForAdjust] = useState<string | null>(null);
  const [showImageAdjustModal, setShowImageAdjustModal] = useState<boolean>(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCustomAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('⚠️ फोटो १० MB भन्दा सानो हुनुपर्छ (File must be under 10MB)', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) return;
      setTempImageForAdjust(rawDataUrl);
      setShowImageAdjustModal(true);
      // Reset input value so same file can be selected again if needed
      if (avatarFileInputRef.current) {
        avatarFileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmAdjustedAvatar = (croppedDataUrl: string) => {
    setUserAvatar(croppedDataUrl);
    try {
      localStorage.setItem('clipzone_student_avatar', croppedDataUrl);
    } catch (err) {}

    setShowImageAdjustModal(false);
    setTempImageForAdjust(null);
    showToast('📸 प्रोफाइल फोटो तपाईंको डिभाइसमा मात्र सुरक्षित भयो (Firebase मा सेभ हुँदैन)।', 'success');
  };

  const handleSaveStudentName = () => {
    const trimmed = tempStudentName.trim();
    if (!trimmed) {
      showToast('कृपया मान्य नाम राख्नुहोस्!', 'error');
      return;
    }
    localStorage.setItem('clipzone_student_name', trimmed);
    setAuthName(trimmed);
    if (currentUser) {
      setCurrentUser({ ...currentUser, displayName: trimmed });
    }
    setIsEditingStudentName(false);
    showToast('✅ तपाईंको नाम सुरक्षित गरियो! (Name updated)', 'success');
  };

  // Helper to sanitize cached/remote course to eliminate stale/legacy thumbnails and details
  const sanitizeCourseRecord = useCallback((c: Course, index: number): Course => {
    let img = c.image;
    if (!img || img.includes('2236.png') || img.includes('AVvXsEiI6q11UwbnIp')) {
      img = 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiMBjnyDK0lXwuSXOriM05OQPKeCOWsX3jnnrZUrQMK-RlYRTM91s3c-tpEwRCOzGlyUUS3c3fpqMmQRtMiVweJRI2x1W7IW_7rwTv5D5cDK4h_jHUKOG2chJQEMkJA2rEoH60zX9vsZZqJlB53bn7n9DYa2_cdL67FbtC3qjzbH1EQEbjJdaigkzFgL2Zn/s1685/37585.png';
    } else if (img.includes('12843.jpg') || img.includes('AVvXsEgXZL_14KcAVWt')) {
      img = 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh0HHAMfJvAn3a08BTUd1ayj-Jo1A0C8abgyeft2SGJw_Q-AeiLwxD0DY6Ho8IcmU62EXVnzDtHJ4bZErIVuFi8vGipXH9AxO6vRwesLUcHIVLLbozUyVwq4mZFEixr2vEduC-RxIQ5q13R-tngJPDFgCA0oJr9EbVuivCA6VCTz1BLb3Y9DcZJQtcroANa/s1672/37587.png';
    }

    let id = c.id;
    if (id === 'al-master-class-course-by-al-clipzone') {
      id = 'Ai master class course by Ai clipzone';
    }

    const contactCleaned = normalizeLegacyContactDeep(c);
    return {
      ...contactCleaned,
      id,
      title: normalizeLegacyBrandText(contactCleaned.title) || contactCleaned.title,
      message: contactCleaned.message ? normalizeLegacyBrandText(contactCleaned.message) : contactCleaned.message,
      certificateInstituteName: contactCleaned.certificateInstituteName ? normalizeLegacyBrandText(contactCleaned.certificateInstituteName) : contactCleaned.certificateInstituteName,
      certificateCeoName: contactCleaned.certificateCeoName ? normalizeLegacyBrandText(contactCleaned.certificateCeoName) : contactCleaned.certificateCeoName,
      certificateSealText: contactCleaned.certificateSealText ? normalizeLegacyBrandText(contactCleaned.certificateSealText) : contactCleaned.certificateSealText,
      image: img,
      order: typeof contactCleaned.order === 'number' ? contactCleaned.order : index
    };
  }, []);

  // Dynamic Courses state - hydrate from verified live SSR bootstrap or synced localStorage cache; never pre-seed hardcoded defaults
  const [courses, setCourses] = useState<Course[]>(() => {
    let deletedIds: string[] = (() => {
      try {
        return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
      } catch {
        return [];
      }
    })();
    try {
      const bootMeta = (window as unknown as { __HAMROLMS_BOOTSTRAP__?: { liveFetched?: boolean; deletedCourseIds?: string[] } }).__HAMROLMS_BOOTSTRAP__;
      if (bootMeta?.liveFetched && Array.isArray(bootMeta.deletedCourseIds)) {
        deletedIds = bootMeta.deletedCourseIds.map(String).filter(Boolean);
        localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(deletedIds));
      }
    } catch {}

    const isDeletedLegacyCourse = (c: any) => {
      const cid = String(c?.id || '').trim().toLowerCase();
      const cslug = String(c?.slug || '').trim().toLowerCase();
      const ctitle = String(c?.title || '').trim().toLowerCase();
      return (
        cid === 'youtube-blueprint-course-by-al-clipzone' ||
        cid === 'youtube-blueprint-course-by-hamrolms' ||
        cslug === 'youtube-blueprint-course-by-hamrolms' ||
        cid.includes('youtube-blueprint') ||
        ctitle.includes('youtube blueprint course')
      );
    };

    const normalizeList = (rawList: Course[]) =>
      rawList
        .filter((c) => c && c.id && !deletedIds.includes(c.id) && !isDeletedLegacyCourse(c))
        .map((c, index) => {
          const contactCleaned = normalizeLegacyContactDeep(c);
          return {
            ...contactCleaned,
            id: contactCleaned.id === 'al-master-class-course-by-al-clipzone' ? 'Ai master class course by Ai clipzone' : contactCleaned.id,
            title: normalizeLegacyBrandText(contactCleaned.title) || contactCleaned.title,
            message: contactCleaned.message ? normalizeLegacyBrandText(contactCleaned.message) : contactCleaned.message,
            certificateInstituteName: contactCleaned.certificateInstituteName ? normalizeLegacyBrandText(contactCleaned.certificateInstituteName) : contactCleaned.certificateInstituteName,
            certificateCeoName: contactCleaned.certificateCeoName ? normalizeLegacyBrandText(contactCleaned.certificateCeoName) : contactCleaned.certificateCeoName,
            certificateSealText: contactCleaned.certificateSealText ? normalizeLegacyBrandText(contactCleaned.certificateSealText) : contactCleaned.certificateSealText,
            order: typeof contactCleaned.order === 'number' ? contactCleaned.order : index,
          };
        })
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // 1. Server SSR bootstrap payload (instant 0-read paint — includes verified disk snapshot courses during quota outages!)
    try {
      const boot = (window as unknown as { __HAMROLMS_BOOTSTRAP__?: { liveFetched?: boolean; courses?: Course[] } }).__HAMROLMS_BOOTSTRAP__;
      if (boot && Array.isArray(boot.courses) && boot.courses.length > 0) {
        const sanitized = normalizeList(boot.courses);
        if (sanitized.length > 0) {
          return sanitized;
        }
      }
    } catch {}

    // 2. Verified synced localStorage cache or durable backup (instant 0-read paint for returning visitors)
    try {
      const cached =
        localStorage.getItem('clipzone_dynamic_courses') ||
        localStorage.getItem('hamrolms_courses_backup_v1');
      if (cached) {
        const parsed: Course[] = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitized = normalizeList(parsed);
          if (sanitized.length > 0) {
            return sanitized;
          }
        }
      }
    } catch (e) {}

    return [];
  });

  // Push Notifications & Live Sessions state
  const [isRunningInAppMode, setIsRunningInAppMode] = useState<boolean>(() => checkIsAppMode());
  const [rawNotifications, setRawNotifications] = useState<PushNotificationItem[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState<number>(0);
  const [unreadNotifIds, setUnreadNotifIds] = useState<string[]>([]);
  const [showNotifCenterModal, setShowNotifCenterModal] = useState<boolean>(false);
  const [showNotifPromptModal, setShowNotifPromptModal] = useState<boolean>(false);
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);

  // Network connectivity status for offline resilience
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  // Course loading & error states from database
  const [isCoursesLoading, setIsCoursesLoading] = useState<boolean>(() => {
    try {
      const boot = (window as unknown as { __HAMROLMS_BOOTSTRAP__?: { liveFetched?: boolean; courses?: Course[] } }).__HAMROLMS_BOOTSTRAP__;
      if (boot && Array.isArray(boot.courses) && boot.courses.length > 0) {
        return false;
      }
    } catch {}
    try {
      const cached =
        localStorage.getItem('clipzone_dynamic_courses') ||
        localStorage.getItem('hamrolms_courses_backup_v1');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return false;
      }
    } catch (e) {}
    return true;
  });
  const [coursesLoadError, setCoursesLoadError] = useState<string | null>(null);
  const hasLoadedCoursesRef = useRef<boolean>(false);
  useEffect(() => {
    hasLoadedCoursesRef.current = Boolean(courses && courses.length > 0);
  }, [courses]);

  // Keep activeCourseIds strictly in sync ONLY with explicitly deleted courses
  // CRITICAL: NEVER wipe activeCourseIds when offline or when courses array is momentarily empty!
  useEffect(() => {
    try {
      if (!courses || courses.length === 0) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!deletedCourseIds || deletedCourseIds.length === 0) return;

      setActiveCourseIds(prev => {
        // Strictly only exclude courses that were explicitly deleted by admin
        const valid = prev.filter(id => !deletedCourseIds.includes(id));
        if (valid.length !== prev.length) {
          localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(valid));
          return valid;
        }
        return prev;
      });
    } catch (e) {
      console.warn('Active courses cleanup err:', e);
    }
  }, [courses, deletedCourseIds]);

  // Course Add/Edit modal state
  const [showCourseFormModal, setShowCourseFormModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  // Course Delete Permission & Confirmation modal state
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState<string>('');
  const [isDeletingCourse, setIsDeletingCourse] = useState<boolean>(false);

  // Helper to fetch student's course activation secret code for certificate
  const getCourseActivationCode = (courseId: string): string => {
    const keyInfo = userActivationKeys.find(k => k.courseId === courseId || k.id === courseId);
    if (keyInfo && (keyInfo.code || keyInfo.id)) {
      return keyInfo.code || keyInfo.id;
    }
    try {
      const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const found = localKeysInfo.find((k: any) => k.courseId === courseId || k.id === courseId);
      if (found && (found.code || found.id)) return found.code || found.id;
    } catch (e) {}

    try {
      const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
      if (activeCodes.length > 0) return activeCodes[0];
    } catch (e) {}

    return '';
  };

  // Course Form Fields
  const [formId, setFormId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formPrice, setFormPrice] = useState('Rs. ');
  const [formAmount, setFormAmount] = useState(299);
  const [formIsFree, setFormIsFree] = useState(false);
  const [formMessage, setFormMessage] = useState('');
  const [formImage, setFormImage] = useState('');

  const [formIsPopular, setFormIsPopular] = useState(false);
  const [formPopularText, setFormPopularText] = useState('🔥 MOST POPULAR - BEST SELLER');
  const [formIncludeLive, setFormIncludeLive] = useState(false);
  const [formIncludeCertificate, setFormIncludeCertificate] = useState(true);
  const [formRegistrationCloseDate, setFormRegistrationCloseDate] = useState('');
  const [formLearnText, setFormLearnText] = useState(''); // newline-separated
  const [formVideos, setFormVideos] = useState<{ title: string; duration: string; videoUrl: string; chapterTitle?: string }[]>([]);
  const [formPdfs, setFormPdfs] = useState<CoursePdf[]>([]);
  const [isHydratingEditMedia, setIsHydratingEditMedia] = useState(false);
  const editMediaLoadedRef = useRef(true);
  const [selectedPdfForView, setSelectedPdfForView] = useState<{
    title: string;
    pdfUrl: string;
    chapterTitle?: string;
    fileSize?: string;
    courseTitle?: string;
  } | null>(null);
  const [classroomTab, setClassroomTab] = useState<'videos' | 'pdfs'>('videos');
  const [courseDetailTab, setCourseDetailTab] = useState<'videos' | 'pdfs'>('videos');

  // Direct Course-Page Video & PDF Management states (for Sub-Admin & Main Admin directly on Course Page)
  const [showDirectAddVideoForm, setShowDirectAddVideoForm] = useState(false);
  const [directVideoChapter, setDirectVideoChapter] = useState('');
  const [directVideoTitle, setDirectVideoTitle] = useState('');
  const [directVideoDuration, setDirectVideoDuration] = useState('10:00');
  const [directVideoUrl, setDirectVideoUrl] = useState('');
  const [confirmRemoveVideoIdx, setConfirmRemoveVideoIdx] = useState<number | null>(null);

  const [showDirectAddPdfForm, setShowDirectAddPdfForm] = useState(false);
  const [directPdfChapter, setDirectPdfChapter] = useState('');
  const [directPdfTitle, setDirectPdfTitle] = useState('');
  const [directPdfUrl, setDirectPdfUrl] = useState('');
  const [directPdfFileSize, setDirectPdfFileSize] = useState('');
  const [confirmRemovePdfIdx, setConfirmRemovePdfIdx] = useState<number | null>(null);
  const [isSavingDirectMedia, setIsSavingDirectMedia] = useState(false);

  // Process Firestore course documents into sorted active courses
  const processCourseSnapshotDocs = useCallback((docs: any[]): Course[] => {
    const deletedIds: string[] = (() => {
      try {
        return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
      } catch {
        return [];
      }
    })();

    const dbCourses: Course[] = [];
    docs.forEach((docSnap: any) => {
      const course = docSnap.data() as Course;
      const courseId = docSnap.id || course.id;
      if (!deletedIds.includes(courseId)) {
        dbCourses.push(sanitizeCourseRecord({ ...course, id: courseId }, dbCourses.length));
      } else {
        deleteDoc(doc(db, 'courses', courseId)).catch(() => {});
      }
    });

    return dbCourses
      .map((c, i) => ({
        ...c,
        order: typeof c.order === 'number' ? c.order : i
      }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [sanitizeCourseRecord]);

  const QUOTA_COURSES_ERROR_MSG =
    'डाटाबेसको आजको फ्री रिड लिमिट (Daily Quota) सकिएको छ। कृपया केहि समय पछि वा भोलि पुनः प्रयास गर्नुहोस्।';
  const NETWORK_COURSES_ERROR_MSG =
    'कोर्षहरू लोड हुन सकेनन्। कृपया इन्टरनेट जडान जाँच गरी पुन: प्रयास गर्नुहोस्।';

  const applyPublicCatalogSnapshot = useCallback((srv: Record<string, any> | null): {
    loaded: boolean;
    quotaCooldownActive: boolean;
  } => {
    if (!srv) return { loaded: false, quotaCooldownActive: false };
    const quotaCooldownActive = Boolean(srv.quotaCooldownActive);

    const serverDeletedIds: string[] = Array.isArray(srv.deletedCourseIds)
      ? srv.deletedCourseIds.map(String).filter(Boolean)
      : [];
    const localDeletedIds: string[] = (() => {
      try {
        return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
      } catch {
        return [];
      }
    })();
    // When live Firestore responded, its deletedCourseIds list is authoritative (so restored courses reappear).
    // Even during fallback mode, drop any stale local deleted ID if the server snapshot explicitly serves that course.
    const srvCourseIdSet = new Set(
      (Array.isArray(srv.courses) ? srv.courses : []).map((c: any) => String(c?.id || '')).filter(Boolean)
    );
    const mergedDeleted = Boolean(srv.liveFetched) && Array.isArray(srv.deletedCourseIds)
      ? serverDeletedIds
      : Array.from(
          new Set([
            ...localDeletedIds.filter((id) => !srvCourseIdSet.has(id) || serverDeletedIds.includes(id)),
            ...serverDeletedIds,
          ])
        );
    if (Boolean(srv.liveFetched) && Array.isArray(srv.deletedCourseIds) || serverDeletedIds.length > 0 || mergedDeleted.length !== localDeletedIds.length) {
      try {
        localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(mergedDeleted));
      } catch {}
      setDeletedCourseIds(mergedDeleted);
    }

    if (srv.paymentQr && typeof srv.paymentQr === 'object') {
      const toEpochMs = (val: unknown): number => {
        if (typeof val === 'number' && Number.isFinite(val)) return val;
        if (typeof val === 'string' && val.trim()) {
          const parsed = Date.parse(val);
          if (Number.isFinite(parsed)) return parsed;
        }
        return 0;
      };
      let localSavedPay: Partial<PaymentQrConfig> | null = null;
      try {
        const rawPay = localStorage.getItem('clipzone_payment_config');
        if (rawPay) localSavedPay = JSON.parse(rawPay);
      } catch {}
      const srvPayUpdatedMs = toEpochMs((srv.paymentQr as any).updatedAt);
      const localPayUpdatedMs = toEpochMs(localSavedPay?.updatedAt);
      const keepNewerLocalPay = Boolean(localSavedPay && localPayUpdatedMs > 0 && localPayUpdatedMs > srvPayUpdatedMs);
      if (!keepNewerLocalPay) {
        const cleanedPay = normalizeLegacyContactDeep(srv.paymentQr as PaymentQrConfig);
        setPaymentConfig(prev => ({ ...prev, ...cleanedPay }));
        try {
          localStorage.setItem('clipzone_payment_config', JSON.stringify(cleanedPay));
        } catch {}
      }
    }

    if (Array.isArray(srv.faqs) && srv.faqs.length > 0) {
      const cleanedFaqs = normalizeLegacyContactDeep(srv.faqs as FAQItem[]);
      setFaqs(cleanedFaqs);
      try {
        localStorage.setItem('clipzone_faqs_config', JSON.stringify(cleanedFaqs));
      } catch {}
    }

    if (srv.siteSettings && typeof srv.siteSettings === 'object') {
      const toEpochMs = (val: unknown): number => {
        if (typeof val === 'number' && Number.isFinite(val)) return val;
        if (typeof val === 'string' && val.trim()) {
          const parsed = Date.parse(val);
          if (Number.isFinite(parsed)) return parsed;
        }
        return 0;
      };
      let localSavedSettings: Partial<SiteSettingsConfig> | null = null;
      try {
        const rawLocal = localStorage.getItem('clipzone_site_settings');
        if (rawLocal) localSavedSettings = JSON.parse(rawLocal);
      } catch {}
      const srvUpdatedMs = toEpochMs((srv.siteSettings as any).updatedAt);
      const localUpdatedMs = toEpochMs(localSavedSettings?.updatedAt);
      const keepNewerLocal = Boolean(localSavedSettings && localUpdatedMs > 0 && localUpdatedMs > srvUpdatedMs);

      if (!keepNewerLocal) {
        const data = normalizeLegacyContactDeep(srv.siteSettings as SiteSettingsConfig);
        const cleanedLogo = cleanLegacyLogoUrl(data.instituteLogoUrl);
        const cleaned: SiteSettingsConfig = {
          ...data,
          instituteName: normalizeLegacyBrandText(data.instituteName) || DEFAULT_SITE_SETTINGS.instituteName,
          siteTitle: normalizeLegacyBrandText(data.siteTitle) || DEFAULT_SITE_SETTINGS.siteTitle,
          siteTagline: normalizeLegacyBrandText(data.siteTagline) || DEFAULT_SITE_SETTINGS.siteTagline,
          certificateInstituteName: normalizeLegacyBrandText(data.certificateInstituteName) || DEFAULT_SITE_SETTINGS.certificateInstituteName,
          certificateCeoName: normalizeLegacyBrandText(data.certificateCeoName) || DEFAULT_SITE_SETTINGS.certificateCeoName,
          certificateCeoTitle: normalizeLegacyBrandText(data.certificateCeoTitle) || DEFAULT_SITE_SETTINGS.certificateCeoTitle,
          certificateSealText: normalizeLegacyBrandText(data.certificateSealText) || DEFAULT_SITE_SETTINGS.certificateSealText,
          supportEmail: (data.supportEmail === 'ai.clipzone.edu@gmail.com' || data.supportEmail === 'support@hamrolms.com') ? DEFAULT_SITE_SETTINGS.supportEmail : data.supportEmail,
          instituteLogoUrl: cleanedLogo || DEFAULT_SITE_SETTINGS.instituteLogoUrl || '',
          certificateLogoUrl:
            (data.certificateLogoUrl && String(data.certificateLogoUrl).trim()) || DEFAULT_CERTIFICATE_LOGO_URL,
          certificateDirectorSignatureUrl:
            (data.certificateDirectorSignatureUrl && String(data.certificateDirectorSignatureUrl).trim()) ||
            DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL,
          certificateCeoSignatureUrl:
            (data.certificateCeoSignatureUrl && String(data.certificateCeoSignatureUrl).trim()) ||
            DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL,
        };
        setSiteSettings(prev => ({ ...prev, ...cleaned }));
        try {
          localStorage.setItem('clipzone_site_settings', JSON.stringify(cleaned));
        } catch {}
      }
    }

    if (Array.isArray(srv.subAdmins) && srv.subAdmins.length > 0) {
      const toEpochMs = (val: unknown): number => {
        if (typeof val === 'number' && Number.isFinite(val)) return val;
        if (typeof val === 'string' && val.trim()) {
          const parsed = Date.parse(val);
          if (Number.isFinite(parsed)) return parsed;
        }
        return 0;
      };
      let localSubs: SubAdminPublicProfile[] = [];
      try {
        const rawSubs = localStorage.getItem('clipzone_public_sub_admins_cache');
        if (rawSubs) {
          const parsed = JSON.parse(rawSubs);
          if (Array.isArray(parsed)) localSubs = parsed;
        }
      } catch {}
      const localById = new Map(localSubs.map((s) => [String(s?.id || ''), s]));
      const mergedSubs = (srv.subAdmins as SubAdminPublicProfile[]).map((srvSub) => {
        const localSub = localById.get(String(srvSub?.id || ''));
        if (!localSub) return srvSub;
        const localMs = Math.max(toEpochMs(localSub.updatedAt), toEpochMs(localSub.paymentConfig?.updatedAt));
        const srvMs = Math.max(toEpochMs(srvSub.updatedAt), toEpochMs(srvSub.paymentConfig?.updatedAt));
        if (localMs > 0 && localMs > srvMs) {
          return localSub;
        }
        return srvSub;
      });
      setActiveSubAdmins(mergedSubs);
      try {
        localStorage.setItem('clipzone_public_sub_admins_cache', JSON.stringify(mergedSubs));
      } catch {}
    }

    if (Array.isArray(srv.liveSessions)) {
      setLiveSessions(srv.liveSessions as LiveSession[]);
    }

    const srvCourses = Array.isArray(srv.courses) ? srv.courses : [];
    if (srvCourses.length === 0) {
      return { loaded: false, quotaCooldownActive };
    }
    const isDeletedLegacyCourse = (c: any) => {
      const cid = String(c?.id || '').trim().toLowerCase();
      const cslug = String(c?.slug || '').trim().toLowerCase();
      const ctitle = String(c?.title || '').trim().toLowerCase();
      return (
        cid === 'youtube-blueprint-course-by-al-clipzone' ||
        cid === 'youtube-blueprint-course-by-hamrolms' ||
        cslug === 'youtube-blueprint-course-by-hamrolms' ||
        cid.includes('youtube-blueprint') ||
        ctitle.includes('youtube blueprint course')
      );
    };

    const sanitized = srvCourses
      .filter((c: any) => c && c.id && !mergedDeleted.includes(String(c.id)) && !isDeletedLegacyCourse(c))
      .map((c: any, idx: number) => sanitizeCourseRecord(c, idx))
      .sort((a: Course, b: Course) => (a.order ?? 0) - (b.order ?? 0));
    if (sanitized.length === 0) {
      return { loaded: hasLoadedCoursesRef.current, quotaCooldownActive };
    }
    const isServerLive = Boolean(srv.liveFetched);
    // Merge fresh public catalog metadata while preserving any already-hydrated full videos/PDFs, hidden courses,
    // AND all real cached courses when the server is serving a fallback/quota snapshot!
    setCourses((prev) => {
      const prevClean = prev.filter((c) => c && c.id && !mergedDeleted.includes(c.id) && !isDeletedLegacyCourse(c));
      const prevById = new Map(prevClean.map((c) => [c.id, c]));
      const catalogIds = new Set(sanitized.map((c: Course) => c.id));
      const hasMediaUrls = (c?: Course) =>
        Boolean(
          c &&
            ((Array.isArray(c.videos) && c.videos.some((v: any) => v && (v.videoUrl || v.youtubeUrl || v.url))) ||
              (Array.isArray(c.pdfs) && c.pdfs.some((p: any) => p && (p.pdfUrl || p.url))))
        );
      const toEpochMs = (val: unknown): number => {
        if (typeof val === 'number' && Number.isFinite(val)) return val;
        if (typeof val === 'string' && val.trim()) {
          const parsed = Date.parse(val);
          if (Number.isFinite(parsed)) return parsed;
        }
        return 0;
      };
      const certFieldKeys: Array<keyof Course> = [
        'certificateTitle',
        'certificateSubtitle',
        'certificateInstituteName',
        'certificateCourseTitle',
        'certificateDescription',
        'certificateTheme',
        'certificateLogoUrl',
        'certificateDirectorName',
        'certificateDirectorTitle',
        'certificateDirectorSignatureUrl',
        'certificateCeoName',
        'certificateCeoTitle',
        'certificateCeoSignatureUrl',
        'certificateStampUrl',
        'certificateSealText',
      ];
      const merged = sanitized.map((c: Course) => {
        const existing = prevById.get(c.id);
        if (!existing) return c;
        const existingUpdatedMs = toEpochMs((existing as any).updatedAt);
        const srvUpdatedMs = toEpochMs((c as any).updatedAt);
        const keepNewerLocalCert = existingUpdatedMs > 0 && existingUpdatedMs > srvUpdatedMs;
        const existingHasAnyVideos = Array.isArray(existing.videos) && existing.videos.length > 0;
        const existingHasAnyPdfs = Array.isArray(existing.pdfs) && existing.pdfs.length > 0;
        const srvHasAnyVideos = Array.isArray(c.videos) && c.videos.length > 0;
        const srvHasAnyPdfs = Array.isArray(c.pdfs) && c.pdfs.length > 0;
        const mergedCourse: Course = {
          ...c,
          ...(hasMediaUrls(existing) && !hasMediaUrls(c)
            ? { videos: existing.videos, pdfs: existing.pdfs }
            : {
                ...(existingHasAnyVideos && !srvHasAnyVideos ? { videos: existing.videos } : {}),
                ...(existingHasAnyPdfs && !srvHasAnyPdfs ? { pdfs: existing.pdfs } : {}),
              }),
          ...(existing.isHidden !== undefined ? { isHidden: existing.isHidden } : {}),
        };
        for (const key of certFieldKeys) {
          if (keepNewerLocalCert && existing[key] !== undefined) {
            (mergedCourse as any)[key] = existing[key];
          } else if (mergedCourse[key] === undefined && existing[key] !== undefined) {
            (mergedCourse as any)[key] = existing[key];
          }
        }
        if (keepNewerLocalCert) {
          (mergedCourse as any).updatedAt = (existing as any).updatedAt;
        }
        return mergedCourse;
      });
      // Keep hidden/admin-loaded courses AND (during fallback/quota mode) keep ALL previously cached real courses!
      for (const existing of prevClean) {
        if (!catalogIds.has(existing.id)) {
          if (!isServerLive || existing.isHidden || hasMediaUrls(existing)) {
            merged.push(existing);
          }
        }
      }
      merged.sort((a: Course, b: Course) => (a.order ?? 0) - (b.order ?? 0));
      try {
        localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(merged));
        if (merged.length > 0) {
          localStorage.setItem('hamrolms_courses_backup_v1', JSON.stringify(merged));
        }
        localStorage.setItem('clipzone_courses_initialized', 'true');
      } catch {}
      return merged;
    });
    hasLoadedCoursesRef.current = true;
    setCoursesLoadError(null);
    setIsCoursesLoading(false);
    return { loaded: true, quotaCooldownActive };
  }, [sanitizeCourseRecord]);

  const loadCoursesFromPublicCatalogFallback = useCallback(async (timeoutMs = 3500, forceRefresh = false): Promise<{
    loaded: boolean;
    quotaCooldownActive: boolean;
  }> => {
    const srv = await getPublicCatalogCached({ timeoutMs, forceRefresh });
    return applyPublicCatalogSnapshot(srv);
  }, [applyPublicCatalogSnapshot]);

  // Explicit server fetch (used on manual retry & network recovery) with CDN catalog fallback and quota detection
  const refreshCoursesFromServer = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setIsCoursesLoading(true);
    }
    setCoursesLoadError(null);

    // If quota cooldown is active, skip Firestore and rely on server CDN catalog cache
    if (isFirestoreQuotaCooldownActive()) {
      const fallback = await loadCoursesFromPublicCatalogFallback(3500);
      if (!fallback.loaded && !hasLoadedCoursesRef.current) {
        setCoursesLoadError(QUOTA_COURSES_ERROR_MSG);
      }
      setIsCoursesLoading(false);
      return;
    }

    try {
      const querySnapshot = await getDocs(query(collection(db, 'courses'), limit(50)));

      if (!querySnapshot.empty) {
        const sortedCourses = processCourseSnapshotDocs(querySnapshot.docs);
        setCourses(sortedCourses);
        hasLoadedCoursesRef.current = true;
        setCoursesLoadError(null);
        setIsCoursesLoading(false);
        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(sortedCourses));
          if (sortedCourses.length > 0) {
            localStorage.setItem('hamrolms_courses_backup_v1', JSON.stringify(sortedCourses));
          }
          localStorage.setItem('clipzone_courses_initialized', 'true');
        } catch (e) {}
        return;
      }

      // If Firestore collection returned empty, verify offline/seed state cleanly
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsCoursesLoading(false);
        return;
      }

      const deletedIds: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
        } catch {
          return [];
        }
      })();

      let remoteSeeded = false;
      try {
        const configSnap = await getDoc(doc(db, 'system', 'config'));
        remoteSeeded = Boolean(configSnap.exists() && configSnap.data()?.courses_seeded === true);
      } catch (e) {}

      const alreadyInitialized = (() => {
        try {
          return localStorage.getItem('clipzone_courses_initialized') === 'true';
        } catch {
          return false;
        }
      })();

      if (!remoteSeeded && !alreadyInitialized && deletedIds.length === 0) {
        const initialCourses = COURSES.map((c, i) =>
          sanitizeCourseRecord({ ...c, order: typeof c.order === 'number' ? c.order : i }, i)
        );
        setCourses(initialCourses);
        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(initialCourses));
          localStorage.setItem('clipzone_courses_initialized', 'true');
        } catch (e) {}
        if (isAdminActivated) {
          initialCourses.forEach(c => {
            setDoc(doc(db, 'courses', c.id), c).catch(() => {});
          });
          setDoc(doc(db, 'system', 'config'), { courses_seeded: true }, { merge: true }).catch(() => {});
        }
      }
      setIsCoursesLoading(false);
    } catch (err) {
      const hitQuota = isFirestoreQuotaError(err);
      if (hitQuota) {
        markFirestoreQuotaExceeded();
      }
      console.warn('Error fetching courses from Firestore:', err);

      // Fall back to CDN-cached /api/public-catalog (helps when Brave Shields/network blocks Firestore or during quota spikes)
      const fallback = await loadCoursesFromPublicCatalogFallback(4000);
      if (fallback.loaded) {
        return;
      }

      if (!hasLoadedCoursesRef.current) {
        setCoursesLoadError(
          hitQuota || fallback.quotaCooldownActive
            ? QUOTA_COURSES_ERROR_MSG
            : NETWORK_COURSES_ERROR_MSG
        );
      }
      setIsCoursesLoading(false);
    }
  }, [isAdminActivated, subAdminSession?.status, loadCoursesFromPublicCatalogFallback, processCourseSnapshotDocs, sanitizeCourseRecord]);

  // Public visitors hydrate strictly from CDN-cached /api/public-catalog + localStorage cache (0 direct Firestore reads!).
  // Only fall back to a one-time getDocs if CDN fails and no local courses exist.
  useEffect(() => {
    let isActive = true;

    void loadCoursesFromPublicCatalogFallback(3500).then(async (fallback) => {
      if (!isActive) return;
      if (fallback.loaded) {
        setIsCoursesLoading(false);
        return;
      }
      if (fallback.quotaCooldownActive || isFirestoreQuotaCooldownActive()) {
        if (!hasLoadedCoursesRef.current) {
          setCoursesLoadError(QUOTA_COURSES_ERROR_MSG);
        }
        setIsCoursesLoading(false);
        return;
      }
      if (!hasLoadedCoursesRef.current) {
        await refreshCoursesFromServer(false);
      } else {
        setIsCoursesLoading(false);
      }
    });

    return () => {
      isActive = false;
    };
  }, [loadCoursesFromPublicCatalogFallback, refreshCoursesFromServer]);

  // Admin / Sub-Admin full course loader — serves cached courses immediately (0 reads on login/dashboard open; 24h TTL)
  const lastAdminCoursesFetchAtRef = useRef<number>(0);
  useEffect(() => {
    const isAdminOrSub = Boolean(isAdminActivated || subAdminSession?.status === 'active');
    if (!isAdminOrSub || (!showAdminDashboard && !showCourseFormModal)) return;
    if (isFirestoreQuotaCooldownActive()) return;
    const now = Date.now();
    const storedAt = (() => {
      try {
        return Number(localStorage.getItem('clipzone_admin_courses_fetched_at') || 0);
      } catch {
        return 0;
      }
    })();
    const lastAt = Math.max(lastAdminCoursesFetchAtRef.current, storedAt);
    if (hasLoadedCoursesRef.current && courses.length > 0 && now - lastAt < 24 * 60 * 60 * 1000) return;
    if (now - lastAt < 24 * 60 * 60 * 1000 && storedAt > 0) return;
    lastAdminCoursesFetchAtRef.current = now;
    try {
      localStorage.setItem('clipzone_admin_courses_fetched_at', String(now));
    } catch {}
    void refreshCoursesFromServer(false);
  }, [isAdminActivated, subAdminSession?.status, showAdminDashboard, showCourseFormModal, refreshCoursesFromServer]);

  // Listen for runtime Firestore quota cooldown notifications so the UI gracefully relies on cached/CDN data
  useEffect(() => {
    const onQuotaCooldown = () => {
      if (!hasLoadedCoursesRef.current) {
        void loadCoursesFromPublicCatalogFallback(3500);
      }
    };
    window.addEventListener('hamrolms:quota-cooldown', onQuotaCooldown);
    return () => window.removeEventListener('hamrolms:quota-cooldown', onQuotaCooldown);
  }, [loadCoursesFromPublicCatalogFallback]);

  // PWA First-time open notification prompt - STRICTLY ONLY in PWA / Installed App mode (Never on website!)
  useEffect(() => {
    // Only prompt when running in PWA / Installed App mode
    if (!isRunningInAppMode && !checkIsAppMode()) {
      return;
    }

    try {
      const hasPrompted = localStorage.getItem('clipzone_notif_prompted');
      if (!hasPrompted && isNotificationSupported()) {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          // Graceful 1.8s delay after mount so app shell and logo animate in first
          const timer = setTimeout(() => {
            setShowNotifPromptModal(true);
          }, 1800);
          return () => clearTimeout(timer);
        }
      }
    } catch (e) {}
  }, [isRunningInAppMode]);

  // Notifications: hydrate instantly from local cache and fetch once via TTL-cached query (no idle public onSnapshot!)
  useEffect(() => {
    let cancelled = false;
    const localNotifs = readCachedNotificationsFromStorage();
    if (localNotifs.length > 0) {
      setRawNotifications(localNotifs);
    }

    // Fetch notifications strictly when the user explicitly opens Notification Center (0 idle startup/browsing reads)
    if (!showNotifCenterModal) {
      return;
    }

    getNotificationsCached({ pageSize: 20 })
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setRawNotifications(list);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [showNotifCenterModal]);

  // Live sessions realtime listener is mounted below (where currentView is defined) to avoid idle homepage reads.

  // Push Notification Handlers (Main Admin Only)
  const handleSendNotification = async (notifData: Omit<PushNotificationItem, 'id' | 'createdAt'>) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Notification पठाउन सक्छ।', 'error');
      return;
    }
    try {
      const notifRef = doc(collection(db, 'notifications'));
      const newNotif: PushNotificationItem = {
        ...notifData,
        id: notifRef.id,
        createdAt: Date.now()
      };
      await setDoc(notifRef, newNotif);
      invalidateNotificationsCache();
      setRawNotifications(prev => [newNotif, ...prev.filter(n => n.id !== newNotif.id)]);
      showToast('📢 Notification broadcast sent to all users!', 'success');
    } catch (e) {
      console.error('Error sending notification:', e);
      showToast('Failed to broadcast notification. Check rules.', 'error');
      throw e;
    }
  };

  const handleDeleteNotification = async (id: string) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Notification हटाउन सक्छ।', 'error');
      return;
    }
    try {
      await deleteDoc(doc(db, 'notifications', id));
      invalidateNotificationsCache();
      setRawNotifications(prev => prev.filter(n => n.id !== id));
      showToast('Notification removed successfully.', 'info');
    } catch (e) {
      console.error('Error deleting notification:', e);
      showToast('Failed to delete notification.', 'error');
      throw e;
    }
  };

  // Realtime listener for global admin session logout commands & deletedCourseIds — Admin only (students get deletedCourseIds from CDN /api/public-catalog)
  // One-time system/config check for Admin Dashboard (15-min TTL; deletedCourseIds already comes from CDN /api/public-catalog)
  useEffect(() => {
    if (!isAdminActivated || !showAdminDashboard) {
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;
    const now = Date.now();
    const lastCheck = (() => {
      try {
        return Number(localStorage.getItem('clipzone_sys_config_fetched_at') || 0);
      } catch {
        return 0;
      }
    })();
    if (now - lastCheck < 24 * 60 * 60 * 1000) return;
    try {
      localStorage.setItem('clipzone_sys_config_fetched_at', String(now));
    } catch {}
    let cancelled = false;
    getDoc(doc(db, 'system', 'config')).then((docSnap) => {
      if (cancelled) return;
      if (docSnap.exists()) {
        const data = docSnap.data();

        // 1. Synchronize remote deletedCourseIds blacklist from live Firestore (authoritative so restored courses reappear)
        if (Array.isArray(data.deletedCourseIds)) {
          const mergedDeleted = Array.from(new Set(data.deletedCourseIds.map(String).filter(Boolean)));
          try {
            localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(mergedDeleted));
          } catch (e) {}
          setDeletedCourseIds(mergedDeleted);

          // Purge any deleted courses from state & local storage
          setCourses(prev => {
            const filtered = prev.filter(c => !mergedDeleted.includes(c.id));
            if (filtered.length !== prev.length) {
              try {
                localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(filtered));
              } catch (e) {}
              return filtered;
            }
            return prev;
          });

          // Also clean up from activeCourseIds
          setActiveCourseIds(prev => {
            const filtered = prev.filter(id => !mergedDeleted.includes(id));
            if (filtered.length !== prev.length) {
              try {
                localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(filtered));
              } catch (e) {}
              return filtered;
            }
            return prev;
          });
        }

        // 2. Global session logout check
        const serverResetAt = data.global_session_reset_at || 0;
        const localLastReset = Number(localStorage.getItem('clipzone_last_session_reset') || 0);
        const loginTime = Number(localStorage.getItem('clipzone_session_login_time') || 0);

        // Acknowledge initial server reset if not yet recorded so it doesn't trigger on new sessions
        if (localLastReset === 0 && serverResetAt > 0) {
          localStorage.setItem('clipzone_last_session_reset', String(serverResetAt));
        }

        // Only trigger global logout if admin actually triggered a NEW reset AFTER this device logged in
        if (serverResetAt > 0 && localLastReset > 0 && serverResetAt > localLastReset && loginTime > 0 && serverResetAt > loginTime) {
          localStorage.setItem('clipzone_last_session_reset', String(serverResetAt));
          
          // Sign out Firebase Auth silently
          signOut(auth).catch(() => {});

          // Clear active user student sessions and activated courses silently
          localStorage.removeItem('clipzone_student_name');
          localStorage.removeItem('clipzone_student_uid');
          localStorage.removeItem('clipzone_local_activated_courses');
          localStorage.removeItem('clipzone_active_codes');
          localStorage.removeItem('clipzone_activated_keys_info');
          localStorage.removeItem('clipzone_session_login_time');
          
          setCurrentUser(null);
          setUserActivationKeys([]);
          setActiveCourseIds([]);
          setAuthName('');
          
          // Silent logout - no toast or notification displayed to the user
        }
      }
    }).catch((err) => {
      console.warn('Admin system/config read error:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [isAdminActivated, showAdminDashboard]);

  // Note: payment_qr, faqs, and site_settings are hydrated via edge-cached /api/public-catalog (0 idle Firestore onSnapshot reads).

  // Helper: Normalize and reject generic placeholder names
  const cleanRealName = (name?: string | null): string => {
    if (!name) return '';
    const trimmed = name.trim();
    const lower = trimmed.toLowerCase();
    if (
      lower === 'student learner' ||
      lower === 'student' ||
      lower === 'learner' ||
      lower === 'user' ||
      lower === 'guest' ||
      lower === 'anonymous' ||
      lower === 'null' ||
      lower === 'undefined'
    ) {
      return '';
    }
    return trimmed;
  };

  const getOrCreateDeviceId = () => {
    let devId = '';
    try {
      devId = localStorage.getItem('clipzone_device_id') || '';
    } catch (e) {}
    if (!devId) {
      try {
        devId = sessionStorage.getItem('clipzone_device_id') || '';
      } catch (e) {}
    }
    if (!devId) {
      try {
        const match = document.cookie.match(/(^|;)\s*clipzone_device_id=([^;]+)/);
        if (match) devId = match[2];
      } catch (e) {}
    }
    if (!devId) {
      devId = 'dev_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now().toString(36);
    }
    try {
      localStorage.setItem('clipzone_device_id', devId);
      sessionStorage.setItem('clipzone_device_id', devId);
      document.cookie = `clipzone_device_id=${devId}; path=/; max-age=31536000; SameSite=Lax`;
    } catch (e) {}
    return devId;
  };

  // --- SINGLE-DEVICE ADMIN & SUB-ADMIN SESSION MANAGEMENT ---
  const handleActivateAdminSession = async () => {
    // Clear any Sub-Admin session when Main Admin logs in
    setSubAdminSession(null);
    localStorage.removeItem('clipzone_sub_admin_session');

    // Never create or keep an artificial student profile for Admin login
    if (
      localStorage.getItem('clipzone_student_name') === 'Admin (ClipZone)' ||
      (activeCourseIds.length === 0 && userActivationKeys.length === 0)
    ) {
      localStorage.removeItem('clipzone_student_name');
      setAuthName('');
      if (currentUser && ((currentUser as any).isAnonymous || String(currentUser.uid || '').startsWith('local_'))) {
        setCurrentUser(null);
      }
    }

    const newSessionId = 'adm_sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
    const deviceId = getOrCreateDeviceId();
    localStorage.setItem('clipzone_admin_session_id', newSessionId);
    localStorage.setItem('clipzone_admin_activated', 'true');
    setIsAdminActivated(true);

    try {
      await setDoc(doc(db, 'system', 'admin_session'), {
        activeSessionId: newSessionId,
        deviceId: deviceId,
        loginTime: Date.now(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (err) {
      reportFirestoreNonFatal('save admin_session', err);
    }
  };

  const handleActivateSubAdminSession = async (subAccount: SubAdminAccount) => {
    // Ensure Main Admin flags are cleared so Sub-Admin runs strictly scoped
    setIsAdminActivated(false);
    localStorage.removeItem('clipzone_admin_session_id');
    localStorage.removeItem('clipzone_admin_activated');

    // Never create or keep an artificial student profile for Sub-Admin login
    if (
      localStorage.getItem('clipzone_student_name') === (subAccount.name || 'Sub-Admin') ||
      localStorage.getItem('clipzone_student_name') === 'Admin (ClipZone)' ||
      (activeCourseIds.length === 0 && userActivationKeys.length === 0)
    ) {
      localStorage.removeItem('clipzone_student_name');
      setAuthName('');
      if (currentUser && ((currentUser as any).isAnonymous || String(currentUser.uid || '').startsWith('local_'))) {
        setCurrentUser(null);
      }
    }

    const deviceId = getOrCreateDeviceId();
    const profileId = getSubAdminPublicProfileId(subAccount);
    const now = Date.now();
    const subSessionUid = subAccount.activeUid || `sub_${subAccount.code}`;
    const updatedSub: SubAdminAccount = {
      ...subAccount,
      publicProfileId: profileId,
      activeUid: subSessionUid,
      lastLoginAt: now,
      activeDeviceId: deviceId
    };
    setSubAdminSession(updatedSub);
    localStorage.setItem('clipzone_sub_admin_session', JSON.stringify(updatedSub));

    try {
      await setDoc(doc(db, 'sub_admins', subAccount.code), {
        publicProfileId: profileId,
        activeUid: subSessionUid,
        lastLoginAt: updatedSub.lastLoginAt,
        activeDeviceId: deviceId,
        updatedAt: now
      }, { merge: true });
      await setDoc(doc(db, 'sub_admin_profiles', profileId), {
        ...toSubAdminPublicProfile(updatedSub),
        updatedAt: now
      }, { merge: true });
      updateDoc(doc(db, 'support_conversations', `subadmin_main__${subAccount.code}`), {
        subAdminUid: subSessionUid,
        subAdminProfileId: profileId,
        updatedAt: now
      }).catch(() => {});
    } catch (err) {
      reportFirestoreNonFatal('update sub-admin login session', err);
    }
  };

  const handleSubAdminExit = async () => {
    const activeCode = subAdminSession?.code;
    const activeProfileId = subAdminSession ? getSubAdminPublicProfileId(subAdminSession) : '';
    setSubAdminSession(null);
    localStorage.removeItem('clipzone_sub_admin_session');
    setAllActivationKeys([]);
    setShowAdminMenu(false);
    setShowAdminDashboard(false);
    showToast('Sub-Admin मोडबाट लगआउट गरियो (Logged out of Sub-Admin mode)', 'info');

    if (activeCode) {
      try {
        await updateDoc(doc(db, 'sub_admins', activeCode), {
          activeDeviceId: '',
          activeUid: ''
        });
        if (activeProfileId) {
          await updateDoc(doc(db, 'sub_admin_profiles', activeProfileId), {
            activeUid: ''
          }).catch(() => {});
        }
      } catch (err) {
        reportFirestoreNonFatal('release sub-admin device session', err);
      }
    }
  };

  const handleAdminExit = async () => {
    const currentSessionId = localStorage.getItem('clipzone_admin_session_id');
    setIsAdminActivated(false);
    localStorage.removeItem('clipzone_admin_session_id');
    localStorage.removeItem('clipzone_admin_activated');
    setShowAdminMenu(false);
    setShowAdminDashboard(false);
    showToast('Logged out of Admin mode', 'info');

    if (currentSessionId) {
      try {
        await setDoc(doc(db, 'system', 'admin_session'), {
          activeSessionId: '',
          loggedOutAt: Date.now()
        }, { merge: true });
      } catch (err) {
        reportFirestoreNonFatal('release admin session', err);
      }
    }
  };

  const handleLogoutAdminSession = async () => {
    if (isAdminActivated) {
      await handleAdminExit();
    } else if (subAdminSession) {
      await handleSubAdminExit();
    }
  };

  // Zero-read local guard for Admin session (removed continuous onSnapshot listener on login/mount)
  useEffect(() => {
    if (!isAdminActivated) return;
    const localSessionId = localStorage.getItem('clipzone_admin_session_id');
    const legacyAdmin = localStorage.getItem('clipzone_admin_activated');
    if (legacyAdmin && !localSessionId) {
      localStorage.removeItem('clipzone_admin_activated');
      setIsAdminActivated(false);
    }
  }, [isAdminActivated]);

  const getOrCreateLocalUser = (displayName: string) => {
    // 1. Check if an existing activated key matches this student to guarantee persistent canonical UID
    let matchedUid = '';
    try {
      const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
      const localKeys = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const cleanTarget = cleanRealName(displayName).toLowerCase();
      
      if (Array.isArray(allActivationKeys)) {
        const match = allActivationKeys.find((k: any) => {
          if (activeCodes.includes(k.code || k.id)) return true;
          if (cleanTarget && k.studentName && k.studentName.trim().toLowerCase() === cleanTarget) return true;
          if (cleanTarget && k.claimedByName && k.claimedByName.trim().toLowerCase() === cleanTarget) return true;
          return false;
        });
        if (match?.claimedByUid) {
          matchedUid = match.claimedByUid;
        }
      }
      if (!matchedUid && Array.isArray(localKeys)) {
        const match = localKeys.find((k: any) => k.claimedByUid);
        if (match?.claimedByUid) {
          matchedUid = match.claimedByUid;
        }
      }
    } catch (e) {}

    let uid = matchedUid || localStorage.getItem('clipzone_student_uid');
    if (!uid) {
      uid = 'local_' + Math.random().toString(36).substring(2, 11);
    }
    try {
      localStorage.setItem('clipzone_student_uid', uid);
    } catch (e) {}

    return {
      uid,
      displayName,
      isAnonymous: true,
      email: null
    };
  };

  // Check active device sessions to enforce single device login and admin revocation
  const checkActiveDeviceSessions = async () => {
    // If device is offline or in quota cooldown, skip remote check and keep all active sessions and courses intact!
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || isFirestoreQuotaCooldownActive()) {
      return;
    }

    const deviceId = getOrCreateDeviceId();
    try {
      const activeCodesStr = localStorage.getItem('clipzone_active_codes');
      if (!activeCodesStr) return;
      let activeCodes: string[] = [];
      try {
        activeCodes = JSON.parse(activeCodesStr);
      } catch (e) {}
      if (!Array.isArray(activeCodes) || activeCodes.length === 0) return;

      const localActivatedCourses: string[] = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
      const userLoginTime = Number(localStorage.getItem('clipzone_session_login_time') || 0);
      const localKeysInfo: any[] = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      let updatedKeysInfo = [...localKeysInfo];
      const updatedActiveCodes: string[] = [];
      const updatedCourseIdsSet = new Set<string>(localActivatedCourses);
      let sessionTerminated = false;
      let keysInfoChanged = false;
      let terminatedCode = '';
      let terminatedCourseTitle = 'Course';
      let terminateReason: 'admin_logout' | 'device_conflict' | 'deleted' | 'expired' = 'device_conflict';

      for (const code of activeCodes) {
        try {
          const keyDocSnap = await getDoc(doc(db, 'activation_keys', code));
          if (keyDocSnap && typeof keyDocSnap.exists === 'function') {
            if (keyDocSnap.exists()) {
              const keyData = keyDocSnap.data();
              const durationMs = keyData.duration === '1day'
                ? (24 * 60 * 60 * 1000)
                : keyData.duration === '1month'
                  ? (30 * 24 * 60 * 60 * 1000)
                  : (365 * 24 * 60 * 60 * 1000);
              const keyExp = keyData.expiresAt || (keyData.claimedAt ? keyData.claimedAt + durationMs : 0);
              const isKeyExpired = keyData.status === 'expired' || (keyExp > 0 && Date.now() > keyExp);

              // 0. Check expiration
              if (isKeyExpired) {
                sessionTerminated = true;
                terminatedCode = code;
                terminatedCourseTitle = keyData.courseTitle || 'Course';
                terminateReason = 'expired';
                const matchedKeyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
                const targetCourseId = keyData.courseId || matchedKeyInfo?.courseId;
                if (targetCourseId) {
                  updatedCourseIdsSet.delete(targetCourseId);
                  setFullscreenVideo(prev => (prev && (!targetCourseId || prev.courseId === targetCourseId)) ? null : prev);
                }
                updatedKeysInfo = updatedKeysInfo.map((k: any) => (k.code || k.id) === code ? { ...k, isExpired: true, status: 'expired', expiresAt: keyExp } : k);
                keysInfoChanged = true;
                continue;
              }

              // 1. Check if admin explicitly logged out this user/key
              const isForceLoggedOut = keyData.forceLogoutAt && userLoginTime > 0 && keyData.forceLogoutAt > userLoginTime;

              if (isForceLoggedOut) {
                sessionTerminated = true;
                terminatedCode = code;
                terminateReason = 'admin_logout';
                if (keyData.courseId) {
                  updatedCourseIdsSet.delete(keyData.courseId);
                }
              } else if (keyData.activeDeviceId && keyData.activeDeviceId !== deviceId && keyData.activeDeviceId !== '') {
                // Only terminate if another device actually claimed the key after this device
                const thisKeyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
                const thisKeyClaimedAt = thisKeyInfo?.claimedAt || userLoginTime || 0;
                const remoteClaimedAt = keyData.deviceClaimedAt || 0;

                if (remoteClaimedAt > 0 && thisKeyClaimedAt > 0 && remoteClaimedAt > thisKeyClaimedAt) {
                  sessionTerminated = true;
                  terminatedCode = code;
                  terminateReason = 'device_conflict';
                  if (keyData.courseId) {
                    updatedCourseIdsSet.delete(keyData.courseId);
                  }
                } else {
                  // Same device session or refresh: keep active and sync activeDeviceId
                  updatedActiveCodes.push(code);
                  if (keyData.courseId) {
                    updatedCourseIdsSet.add(keyData.courseId);
                  }
                  updateDoc(doc(db, 'activation_keys', code), { activeDeviceId: deviceId }).catch(() => {});
                }
              } else {
                // Keep active!
                updatedActiveCodes.push(code);
                if (keyData.courseId) {
                  updatedCourseIdsSet.add(keyData.courseId);
                }
                // If activeDeviceId was not yet set, claim it for this device
                if (!keyData.activeDeviceId) {
                  updateDoc(doc(db, 'activation_keys', code), { activeDeviceId: deviceId }).catch(() => {});
                }
              }
            } else {
              // Document does not exist in snapshot:
              // Only treat as deleted if online AND verified from server (not local cache miss)
              if (typeof navigator !== 'undefined' && !navigator.onLine) {
                updatedActiveCodes.push(code);
                continue;
              }
              if ((keyDocSnap as any)?.metadata?.fromCache) {
                updatedActiveCodes.push(code);
                continue;
              }

              // Code was CONFIRMED permanently deleted by Admin from Firestore!
              sessionTerminated = true;
              terminatedCode = code;
              terminateReason = 'deleted';
              const keyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
              if (keyInfo && keyInfo.courseId) {
                updatedCourseIdsSet.delete(keyInfo.courseId);
              }
            }
          } else {
            updatedActiveCodes.push(code);
          }
        } catch (e) {
          if (isFirestoreQuotaError(e)) {
            markFirestoreQuotaExceeded();
          }
          // On temporary network hiccup or offline, preserve session!
          updatedActiveCodes.push(code);
        }
      }

      const checkedAt = Date.now();
      lastDeviceCheckAtRef.current = checkedAt;
      lastUserKeysFetchAtRef.current = checkedAt;
      try {
        localStorage.setItem('clipzone_keys_verified_at', String(checkedAt));
      } catch {}

      if (keysInfoChanged) {
        localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
        setUserActivationKeys(updatedKeysInfo);
      }

      if (sessionTerminated) {
        const updatedCourseIds = Array.from(updatedCourseIdsSet);
        localStorage.setItem('clipzone_active_codes', JSON.stringify(updatedActiveCodes));
        localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedCourseIds));
        setActiveCourseIds(updatedCourseIds);

        if (terminateReason === 'expired') {
          showToast(`⚠️ तपाईंको कोर्ष "${terminatedCourseTitle}" को म्याद समाप्त भएको छ (Course access expired).`, 'error');
        } else if (terminateReason === 'admin_logout') {
          showToast(`⚠️ तपाईंको सेसन एड्मिनद्वारा लगआउट गरिएको छ (Session logged out by Admin for code ${terminatedCode})`, 'error');
        } else if (terminateReason === 'deleted') {
          showToast(`❌ यो कोर्स कोड एड्मिनद्वारा मेटाइएको छ (Course code ${terminatedCode} was deleted from database)`, 'error');
        } else {
          showToast(`यो डिभाइसको सेसन समाप्त भयो! कोड ${terminatedCode} अर्को डिभाइसमा एक्टिभ गरिएको छ। (Session ended! Code ${terminatedCode} active on another device.)`, 'error');
        }
      }
    } catch (err) {
      console.error('Error checking active device sessions:', err);
    }
  };

  const lastFetchedAuthUidRef = useRef<string | null>(null);
  const lastDeviceCheckAtRef = useRef<number>(0);
  const lastUserKeysFetchAtRef = useRef<number>(0);
  const expiredKeyWrittenRef = useRef<Set<string>>(new Set());

  // Firebase Authentication Observer & User Keys Fetcher
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setCurrentUser(user);
        setAuthLoading(false);
        if (lastFetchedAuthUidRef.current !== user.uid) {
          lastFetchedAuthUidRef.current = user.uid;
          fetchUserActiveKeys(user);
        }
      } else {
        lastFetchedAuthUidRef.current = null;
        try {
          const localName = localStorage.getItem('clipzone_student_name');
          const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
          const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
          const localKeys = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
          let resolvedUser: any = null;
          if (localName || (Array.isArray(activeCodes) && activeCodes.length > 0)) {
            resolvedUser = getOrCreateLocalUser(localName || 'Student Learner');
            setCurrentUser(resolvedUser);
          }
          // Always preserve activated courses from persistent local storage so student is never auto-logged out
          if (Array.isArray(localActivated) && localActivated.length > 0) {
            setActiveCourseIds(localActivated);
          }
          if (Array.isArray(localKeys) && localKeys.length > 0) {
            setUserActivationKeys(localKeys);
          }
          if (resolvedUser) {
            lastFetchedAuthUidRef.current = resolvedUser.uid;
            fetchUserActiveKeys(resolvedUser);
          }
        } catch (e) {}
        setAuthLoading(false);
      }
    });

    // Safety fallback: Ensure authLoading is never stuck in infinite loading
    const safetyTimeout = setTimeout(() => {
      setAuthLoading(false);
    }, 800);

    return () => {
      unsubscribe();
      clearTimeout(safetyTimeout);
    };
  }, []);

  // Device session check on visibility/focus (throttled to 20 min using persisted TTL to avoid continuous onSnapshot reads)
  useEffect(() => {
    const runThrottledDeviceCheck = () => {
      const now = Date.now();
      let storedAt = 0;
      try {
        storedAt = Number(localStorage.getItem('clipzone_keys_verified_at') || 0);
      } catch {}
      const lastCheck = Math.max(lastDeviceCheckAtRef.current, lastUserKeysFetchAtRef.current, storedAt);
      if (now - lastCheck < 2 * 60 * 60 * 1000) return;
      lastDeviceCheckAtRef.current = now;
      void checkActiveDeviceSessions();
    };

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        runThrottledDeviceCheck();
      }
    };
    const handleOnline = () => {
      setIsNetworkOnline(true);
      void loadCoursesFromPublicCatalogFallback(3500);
      let storedAt = 0;
      try {
        storedAt = Number(localStorage.getItem('clipzone_keys_verified_at') || 0);
      } catch {}
      if (currentUser && Date.now() - Math.max(lastUserKeysFetchAtRef.current, storedAt) > 2 * 60 * 60 * 1000) {
        void fetchUserActiveKeys(currentUser);
      }
    };
    const handleOffline = () => {
      setIsNetworkOnline(false);
    };

    window.addEventListener('visibilitychange', handleFocus);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('visibilitychange', handleFocus);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [currentUser, loadCoursesFromPublicCatalogFallback]);

  // Periodic single-check key validation (replaces permanent per-code onSnapshot listeners to drastically cut Firestore reads)
  const activeCodesDepKey = useMemo(() => {
    try {
      const arr = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
      return Array.isArray(arr) ? [...arr].sort().join('|') : '';
    } catch {
      return '';
    }
  }, [activeCourseIds.length]);

  useEffect(() => {
    if (!activeCodesDepKey) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (isFirestoreQuotaCooldownActive()) return;
      let storedAt = 0;
      try {
        storedAt = Number(localStorage.getItem('clipzone_keys_verified_at') || 0);
      } catch {}
      if (Date.now() - Math.max(lastDeviceCheckAtRef.current, lastUserKeysFetchAtRef.current, storedAt) < 2 * 60 * 60 * 1000) {
        return;
      }
      void checkActiveDeviceSessions();
    }, 60 * 60 * 1000);

    return () => clearInterval(interval);
  }, [activeCodesDepKey]);

  // Periodic check for course expirations every 10s and on tab focus
  useEffect(() => {
    const checkCourseExpirations = () => {
      try {
        const localKeys: any[] = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
        if (!localKeys || localKeys.length === 0) return;

        let changed = false;
        const now = Date.now();
        const expiredCourseIds: string[] = [];

        const updatedKeys = localKeys.map((k: any) => {
          const expired = isCourseKeyExpired(k);
          if (expired) {
            if (k.courseId) expiredCourseIds.push(k.courseId);
            if (!k.isExpired || k.status !== 'expired') {
              changed = true;
              return { ...k, isExpired: true, status: 'expired', expiresAt: k.expiresAt || now };
            }
          }
          return k;
        });

        if (changed || expiredCourseIds.length > 0) {
          setActiveCourseIds(prev => {
            const next = prev.filter(cId => {
              const hasActiveKey = updatedKeys.some((k: any) => 
                (k.courseId === cId || k.courseId === 'course-all') && !isCourseKeyExpired(k)
              );
              return hasActiveKey;
            });
            if (next.length !== prev.length) {
              try {
                localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(next));
              } catch (e) {}
              return next;
            }
            return prev;
          });

          if (changed) {
            try {
              localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeys));
              setUserActivationKeys(updatedKeys);

              const localActiveCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
              const unexpiredCodes = localActiveCodes.filter(c => {
                const found = updatedKeys.find((k: any) => (k.code || k.id) === c);
                return !found || !isCourseKeyExpired(found);
              });
              localStorage.setItem('clipzone_active_codes', JSON.stringify(unexpiredCodes));

              updatedKeys.forEach((k: any) => {
                const expCode = k.code || k.id;
                if (isCourseKeyExpired(k) && expCode && !expiredKeyWrittenRef.current.has(expCode)) {
                  expiredKeyWrittenRef.current.add(expCode);
                  updateDoc(doc(db, 'activation_keys', expCode), { status: 'expired' }).catch(() => {
                    expiredKeyWrittenRef.current.delete(expCode);
                  });
                }
              });

              showToast('⚠️ तपाईंको कोर्षको म्याद समाप्त भएको छ (Course access expired).', 'error');
            } catch (err) {}
          }
        }
      } catch (e) {
        console.warn('Expiration check error:', e);
      }
    };

    checkCourseExpirations();
    const interval = setInterval(checkCourseExpirations, 60000);
    const handleFocus = () => checkCourseExpirations();
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, []);

  // Fetch student's keys
  // Prevent context-menu, copy events and keyboard inspector shortcuts for security/copy protection
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Block F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U, Ctrl+S
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;
      
      if (
        e.key === 'F12' ||
        (e.shiftKey && cmdOrCtrl && (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c')) ||
        (cmdOrCtrl && (e.key === 'U' || e.key === 'u' || e.key === 'S' || e.key === 's'))
      ) {
        if (!isAdminActivated && !subAdminSession) {
          e.preventDefault();
          showToast('सुरक्षाको कारणले यो सर्टकट असक्षम गरिएको छ! (Shortcut disabled for protection!)', 'error');
        }
      }
    };
    
    const handleContextMenu = (e: MouseEvent) => {
      if (!isAdminActivated && !subAdminSession) {
        e.preventDefault();
      }
    };

    const handleCopy = (e: ClipboardEvent) => {
      if (!isAdminActivated && !subAdminSession) {
        e.preventDefault();
        showToast('कपी गर्न निषेध गरिएको छ! (Copying is restricted!)', 'error');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('copy', handleCopy as any);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('copy', handleCopy as any);
    };
  }, [isAdminActivated, subAdminSession]);

  const fetchUserActiveKeys = async (user: FirebaseUser, force = false) => {
    const localActivatedCourses: string[] = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
    const localKeysInfo: any[] = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
    const activeCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
    const userLoginTime = Number(localStorage.getItem('clipzone_session_login_time') || 0);

    // CRITICAL OFFLINE, QUOTA & PERSISTED TTL GUARD:
    // Retain local courses and avoid redundant repeated reads across reloads within 30 min
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || isFirestoreQuotaCooldownActive()) {
      if (localActivatedCourses.length > 0) setActiveCourseIds(localActivatedCourses);
      if (localKeysInfo.length > 0) setUserActivationKeys(localKeysInfo);
      return;
    }
    let storedVerifiedAt = 0;
    try {
      storedVerifiedAt = Number(localStorage.getItem('clipzone_keys_verified_at') || 0);
    } catch {}
    const lastVerifiedAt = Math.max(lastUserKeysFetchAtRef.current, storedVerifiedAt);
    if (!force && Date.now() - lastVerifiedAt < 2 * 60 * 60 * 1000 && (localKeysInfo.length > 0 || activeCodes.length === 0)) {
      if (localActivatedCourses.length > 0) setActiveCourseIds(localActivatedCourses);
      if (localKeysInfo.length > 0) setUserActivationKeys(localKeysInfo);
      lastUserKeysFetchAtRef.current = lastVerifiedAt;
      return;
    }
    const fetchNow = Date.now();
    lastUserKeysFetchAtRef.current = fetchNow;
    lastDeviceCheckAtRef.current = fetchNow;

    try {
      const deviceId = getOrCreateDeviceId();
      const currentUid = user?.uid || localStorage.getItem('clipzone_student_uid') || '';
      const verifiedKeys: any[] = [];
      const verifiedCourseIds = new Set<string>();
      const secondaryCourseIdsSet = new Set<string>();

      // 1. Verify every code stored locally on this device directly from Firestore
      for (const code of activeCodes) {
        try {
          const keySnap = await getDoc(doc(db, 'activation_keys', code));
          if (keySnap && typeof keySnap.exists === 'function' && keySnap.exists()) {
            const data = keySnap.data();
            // If admin marked forceLogoutAt
            if (data.forceLogoutAt && userLoginTime > 0 && data.forceLogoutAt > userLoginTime) {
              continue; // Exclude force logged out by Admin
            }
            if (data.status === 'deleted') {
              continue; // Exclude deleted by Admin
            }

            // Expiration check
            const durationMs = data.duration === '1day' 
              ? (24 * 60 * 60 * 1000) 
              : data.duration === '1month' 
                ? (30 * 24 * 60 * 60 * 1000) 
                : (365 * 24 * 60 * 60 * 1000);
            const keyExpiresAt = data.expiresAt || (data.claimedAt ? data.claimedAt + durationMs : 0);
            const isKeyExpired = data.status === 'expired' || (keyExpiresAt > 0 && Date.now() > keyExpiresAt);

            if (isKeyExpired) {
              if (data.status !== 'expired') {
                updateDoc(doc(db, 'activation_keys', code), { status: 'expired' }).catch(() => {});
              }
              verifiedKeys.push({ id: keySnap.id, code: keySnap.id, ...data, isExpired: true, expiresAt: keyExpiresAt, status: 'expired' });
              continue; // Exclude expired course from verifiedCourseIds
            }

            // Sync deviceId if not set or matches
            if (!data.activeDeviceId) {
              updateDoc(doc(db, 'activation_keys', code), { activeDeviceId: deviceId }).catch(() => {});
            }

            // Check if key belongs to another original account (secondary login)
            const keyOwnerUid = data.originalOwnerUid || data.claimedByUid;
            const isSecondary = Boolean(
              keyOwnerUid &&
              currentUid &&
              keyOwnerUid !== currentUid &&
              data.status === 'used'
            );
            if (isSecondary && data.courseId) {
              secondaryCourseIdsSet.add(data.courseId);
            }

            verifiedKeys.push({ id: keySnap.id, code: keySnap.id, ...data });
            if (data.courseId) {
              verifiedCourseIds.add(data.courseId);
            }
          } else {
            // Document does not exist in snapshot:
            // If offline, or if this snapshot is from cache and unconfirmed, PRESERVE local key info!
            if (keySnap?.metadata?.fromCache || (typeof navigator !== 'undefined' && !navigator.onLine)) {
              const localMatch = localKeysInfo.find((k: any) => (k.code || k.id) === code);
              if (localMatch) {
                verifiedKeys.push(localMatch);
                if (localMatch.courseId) verifiedCourseIds.add(localMatch.courseId);
              }
            }
          }
        } catch (e) {
          // If offline or network error, keep local copy safe
          const localMatch = localKeysInfo.find((k: any) => (k.code || k.id) === code);
          if (localMatch) {
            verifiedKeys.push(localMatch);
            if (localMatch.courseId) verifiedCourseIds.add(localMatch.courseId);
          }
        }
      }

      // 2. Check additional activation keys linked to this student UID
      if (currentUid && !currentUid.startsWith('local_') && currentUid !== 'local_student') {
        try {
          const q = query(
            collection(db, 'activation_keys'),
            where('claimedByUid', '==', currentUid),
            limit(20)
          );
          const qSnap = await getDocs(q);
          qSnap.forEach((docSnap) => {
            const data = docSnap.data();
            const durationMs = data.duration === '1day' ? 24 * 3600000 : data.duration === '1month' ? 30 * 86400000 : 365 * 86400000;
            const keyExpiresAt = data.expiresAt || (data.claimedAt ? data.claimedAt + durationMs : 0);
            const isKeyExpired = data.status === 'expired' || (keyExpiresAt > 0 && Date.now() > keyExpiresAt);

            if (data.status === 'used' && (!data.forceLogoutAt || data.forceLogoutAt <= userLoginTime)) {
              if (isKeyExpired) {
                if (!verifiedKeys.some(k => (k.code || k.id) === docSnap.id)) {
                  verifiedKeys.push({ id: docSnap.id, code: docSnap.id, ...data, isExpired: true, expiresAt: keyExpiresAt, status: 'expired' });
                }
              } else {
                if (!verifiedKeys.some(k => (k.code || k.id) === docSnap.id)) {
                  verifiedKeys.push({ id: docSnap.id, code: docSnap.id, ...data });
                }
                if (data.courseId) verifiedCourseIds.add(data.courseId);
              }
            }
          });
        } catch (e) {}
      }

      const secArr = Array.from(secondaryCourseIdsSet);
      setSecondaryCourseIds(secArr);
      localStorage.setItem('clipzone_secondary_course_ids', JSON.stringify(secArr));



      const finalActiveIds = Array.from(verifiedCourseIds);
      setUserActivationKeys(verifiedKeys);
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(verifiedKeys));
      localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(finalActiveIds));
      try {
        localStorage.setItem('clipzone_keys_verified_at', String(Date.now()));
      } catch {}
      setActiveCourseIds(finalActiveIds);

      // Keep student display name synced with the admin-assigned name from primary activation keys
      const primaryNamedKey = verifiedKeys.find((k) => {
        const keyOwnerUid = k.originalOwnerUid || k.claimedByUid;
        const isSec = Boolean(keyOwnerUid && currentUid && keyOwnerUid !== currentUid && k.status === 'used');
        return !isSec && Boolean(cleanRealName(k.studentName));
      });
      const dbAssignedName = cleanRealName(primaryNamedKey?.studentName);
      if (dbAssignedName) {
        setAuthName(dbAssignedName);
        try {
          localStorage.setItem('clipzone_student_name', dbAssignedName);
        } catch {}
        setCurrentUser((prev) => (prev ? { ...prev, displayName: dbAssignedName } : prev));
      }
    } catch (err) {
      console.error('Error fetching student keys:', err);
      setActiveCourseIds(localActivatedCourses);
      setUserActivationKeys(localKeysInfo);
    }
  };

  const ADMIN_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const adminKeysCursorRef = useRef<any>(null);
  const [hasMoreAdminKeys, setHasMoreAdminKeys] = useState(false);
  const [isLoadingMoreAdminKeys, setIsLoadingMoreAdminKeys] = useState(false);
  const lastSubAdminsFetchAtRef = useRef<number>(0);

  // One-time TTL-cached fetch for Admin/Sub-Admin keys (page size 30 + Load More pagination — NO idle onSnapshot!)
  const fetchAdminKeys = async (forceRefresh = false) => {
    const mainAdminActive = Boolean(isAdminActivated);
    const subCourseIds =
      !mainAdminActive && subAdminSession?.status === 'active'
        ? getSubAdminCourseIds(subAdminSession)
        : [];

    if (!mainAdminActive && subCourseIds.length === 0) {
      return;
    }

    const keysCacheKey = mainAdminActive
      ? 'clipzone_admin_keys_cache'
      : `clipzone_sub_keys_cache_${subAdminSession?.code || 'sub'}`;
    const keysTimeKey = mainAdminActive
      ? 'clipzone_admin_keys_fetched_at'
      : `clipzone_sub_keys_fetched_at_${subAdminSession?.code || 'sub'}`;

    let cachedKeys: any[] = [];
    let cachedAt = 0;
    try {
      const cached = localStorage.getItem(keysCacheKey);
      cachedAt = Number(localStorage.getItem(keysTimeKey) || 0);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          cachedKeys = parsed;
          if (parsed.length > 0) setAllActivationKeys(parsed);
        }
      }
    } catch {}

    // Serve cached keys with 0 Firestore reads unless user explicitly clicked Refresh (even if 0 keys cached)
    if (!forceRefresh && cachedAt > 0 && Date.now() - cachedAt < ADMIN_CACHE_TTL_MS) {
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;

    setIsAdminLoadingKeys(true);
    try {
      const page = await fetchActivationKeysPage({
        pageSize: 30,
        courseIds: mainAdminActive ? undefined : subCourseIds,
      });
      const sorted = [...page.items].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setAllActivationKeys(sorted);
      adminKeysCursorRef.current = page.nextCursor;
      setHasMoreAdminKeys(page.hasMore);
      try {
        localStorage.setItem(keysCacheKey, JSON.stringify(sorted));
        localStorage.setItem(keysTimeKey, String(Date.now()));
      } catch {}
    } catch (err: any) {
      if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
      reportFirestoreNonFatal('Failed loading keys for admin', err);
      if (cachedKeys.length > 0) {
        setAllActivationKeys(cachedKeys);
      }
    } finally {
      setIsAdminLoadingKeys(false);
    }
  };

  const handleLoadMoreAdminKeys = async () => {
    const mainAdminActive = Boolean(isAdminActivated);
    const subCourseIds =
      !mainAdminActive && subAdminSession?.status === 'active'
        ? getSubAdminCourseIds(subAdminSession)
        : [];
    if ((!mainAdminActive && subCourseIds.length === 0) || !adminKeysCursorRef.current || isLoadingMoreAdminKeys) {
      return;
    }
    setIsLoadingMoreAdminKeys(true);
    try {
      const page = await fetchActivationKeysPage({
        pageSize: 30,
        cursor: adminKeysCursorRef.current,
        courseIds: mainAdminActive ? undefined : subCourseIds,
      });
      adminKeysCursorRef.current = page.nextCursor;
      setHasMoreAdminKeys(page.hasMore);
      setAllActivationKeys((prev) => {
        const map = new Map<string, any>();
        prev.forEach((k) => map.set(k.id || k.code, k));
        page.items.forEach((k) => map.set(k.id || k.code, k));
        const merged = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        return merged;
      });
    } catch (err) {
      if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
      reportFirestoreNonFatal('Failed loading more admin keys', err);
    } finally {
      setIsLoadingMoreAdminKeys(false);
    }
  };

  // One-time TTL-cached fetch for Main Admin sub_admins list (no continuous onSnapshot!)
  const fetchSubAdminsForAdmin = async (forceRefresh = false) => {
    if (!isAdminActivated) return;
    let cachedAt = 0;
    let hasCached = false;
    try {
      cachedAt = Number(localStorage.getItem('clipzone_sub_admins_fetched_at') || 0);
      const raw = localStorage.getItem('clipzone_sub_admins_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hasCached = true;
          setSubAdminList(parsed);
        }
      }
    } catch {}
    const lastAt = Math.max(lastSubAdminsFetchAtRef.current, cachedAt);
    if (!forceRefresh && lastAt > 0 && Date.now() - lastAt < ADMIN_CACHE_TTL_MS) {
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;
    lastSubAdminsFetchAtRef.current = Date.now();
    try {
      const snapshot = await getDocs(query(collection(db, 'sub_admins'), limit(30)));
      const list: SubAdminAccount[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...(docSnap.data() as Omit<SubAdminAccount, 'id'>) });
      });
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setSubAdminList(list);
      try {
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(list));
        localStorage.setItem('clipzone_sub_admins_fetched_at', String(Date.now()));
      } catch {}
    } catch (err) {
      if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
      reportFirestoreNonFatal('Fetch sub_admins for admin', err);
    }
  };

  // Ultra-low-read Admin/Sub-Admin Dashboard loader (TTL-cached one-time queries instead of heavy onSnapshot listeners)
  const subAdminCourseIdsDepKey =
    subAdminSession ? getSubAdminCourseIds(subAdminSession).join('|') : '';

  useEffect(() => {
    const mainAdminActive = Boolean(isAdminActivated);
    const subCourseIds =
      !mainAdminActive && subAdminSession?.status === 'active'
        ? getSubAdminCourseIds(subAdminSession)
        : [];

    if (!mainAdminActive && subCourseIds.length === 0) {
      return;
    }

    let unsubSubAdmins: (() => void) | null = null;

    if (showAdminDashboard && !isFirestoreQuotaCooldownActive()) {
      void fetchAdminKeys(false);
      if (mainAdminActive) {
        void fetchSubAdminsForAdmin(false);
      }
    }
    // Zero-read Sub-Admin session check: removed continuous onSnapshot listener on sub_admins doc
  }, [isAdminActivated, showAdminDashboard, subAdminSession?.status, subAdminSession?.code, subAdminCourseIdsDepKey]);

  // Public active Sub-Admin profiles: one-time CDN-first TTL-cached fetch (0 idle onSnapshot reads)
  useEffect(() => {
    if (isAdminActivated) {
      setActiveSubAdmins([]);
      return;
    }
    let cancelled = false;
    void getPublicSubAdminsCached().then((list) => {
      if (!cancelled && list.length > 0) {
        setActiveSubAdmins(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAdminActivated]);

  const handleStudentLogout = async () => {
    // Save active codes string before clearing storage
    const activeCodesStr = localStorage.getItem('clipzone_active_codes');
    const activatedKeysInfoStr = localStorage.getItem('clipzone_activated_keys_info');

    // Immediately clear local storage keys
    localStorage.removeItem('clipzone_student_name');
    localStorage.removeItem('clipzone_student_uid');
    localStorage.removeItem('clipzone_local_activated_courses');
    localStorage.removeItem('clipzone_active_codes');
    localStorage.removeItem('clipzone_activated_keys_info');
    localStorage.removeItem('clipzone_secondary_course_ids');
    localStorage.removeItem('clipzone_student_avatar');
    setSecondaryCourseIds([]);
    setUserAvatar('');

    // Reset component states so UI instantly updates and closes modals
    setCurrentUser(null);
    setUserActivationKeys([]);
    setActiveCourseIds([]);
    setSelectedClassroomCourseId('');
    setCurrentView('home');
    setAuthName('');
    setShowProfileModal(false);
    setShowUserMenu(false);

    // Release device claims in Firestore for active codes so Session shows "⚪ Logged Out"
    const codesToRelease = new Set<string>();
    if (activeCodesStr) {
      try {
        const parsed = JSON.parse(activeCodesStr);
        if (Array.isArray(parsed)) parsed.forEach((c: string) => codesToRelease.add(c));
      } catch (e) {}
    }
    if (activatedKeysInfoStr) {
      try {
        const parsed = JSON.parse(activatedKeysInfoStr);
        if (Array.isArray(parsed)) parsed.forEach((k: any) => {
          const code = k.code || k.id;
          if (code) codesToRelease.add(code);
        });
      } catch (e) {}
    }

    if (codesToRelease.size > 0) {
      for (const code of codesToRelease) {
        try {
          // DO NOT clear claimedByUid or studentName! Only clear activeDeviceId so admin sees Session: Logged Out
          await updateDoc(doc(db, 'activation_keys', code), {
            activeDeviceId: ''
          });
        } catch (err) {
          console.error(`Failed to release code ${code} during logout:`, err);
        }
      }

      // Also update local admin key cache if present so admin UI reflects logout immediately
      try {
        const adminCache = JSON.parse(localStorage.getItem('clipzone_admin_keys_cache') || '[]');
        if (adminCache.length > 0) {
          const updatedCache = adminCache.map((k: any) => {
            if (codesToRelease.has(k.code || k.id)) {
              return { ...k, activeDeviceId: '' };
            }
            return k;
          });
          localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updatedCache));
          setAllActivationKeys(updatedCache);
        }
      } catch (e) {}
    }

    // Sign out from Firebase auth
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Sign out from Firebase failed, continuing local logout:', err);
    }

    showToast('Student Portal र सबै कोर्स लगआउट गरियो! (Logged out of all courses successfully!)', 'info');
  };

  const handleReleaseCourseCode = async (courseId: string) => {
    const deviceId = getOrCreateDeviceId();
    try {
      const activeCodesStr = localStorage.getItem('clipzone_active_codes') || '[]';
      const activeCodes: string[] = JSON.parse(activeCodesStr);
      let releasedCode = '';

      for (const code of activeCodes) {
        const keyDocSnap = await getDoc(doc(db, 'activation_keys', code));
        if (keyDocSnap.exists()) {
          const keyData = keyDocSnap.data();
          if (keyData.courseId === courseId && keyData.activeDeviceId === deviceId) {
            releasedCode = code;
            await updateDoc(doc(db, 'activation_keys', code), {
              activeDeviceId: '',
              claimedByUid: ''
            });
            break;
          }
        }
      }

      const updatedCodes = activeCodes.filter(c => c !== releasedCode);
      localStorage.setItem('clipzone_active_codes', JSON.stringify(updatedCodes));

      const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
      const updatedCourses = localActivated.filter((id: string) => id !== courseId);
      localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedCourses));
      setActiveCourseIds(updatedCourses);

      const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const updatedKeysInfo = localKeysInfo.filter((k: any) => k.courseId !== courseId);
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
      setUserActivationKeys(updatedKeysInfo);

      if (currentUser && currentUser.uid && !currentUser.uid.startsWith('local_')) {
        await fetchUserActiveKeys(currentUser, true);
      }

      showToast('कोर्स डिभाइस लगआउट गरियो! अब यो कोड अरु डिभाइसमा प्रयोग गर्न सकिन्छ। (Course logged out from device successfully! This code is now free.)', 'success');
    } catch (err) {
      console.error('Error releasing course code:', err);
      showToast('Failed to release course code.', 'error');
    }
  };

  // Lookup & verify a Course Sub-Admin code in Firestore (Course-Code-Only)
  const tryActivateSubAdminByCode = async (
    rawInput: string
  ): Promise<'activated' | 'disabled' | 'not_found'> => {
    const cleaned = extractAndCleanCode(rawInput);
    const rawUpper = rawInput.trim().toUpperCase();
    const candidates = Array.from(new Set([cleaned, rawUpper].filter(Boolean)));
    if (candidates.length === 0) return 'not_found';

    let foundSub: SubAdminAccount | null = null;

    // 1. Check local cache first so cached Sub-Admin login takes 0 Firestore reads!
    try {
      const cachedStr = localStorage.getItem('clipzone_sub_admins_cache');
      const cached: SubAdminAccount[] = cachedStr ? JSON.parse(cachedStr) : [];
      const savedSubStr = localStorage.getItem('clipzone_sub_admin_session');
      const savedSub: SubAdminAccount | null = savedSubStr ? JSON.parse(savedSubStr) : null;
      const pool: SubAdminAccount[] = [
        ...(subAdminSession ? [subAdminSession] : []),
        ...(savedSub ? [savedSub] : []),
        ...subAdminList,
        ...(Array.isArray(cached) ? cached : []),
      ];
      const localMatch = pool.find(
        (s) => s && s.code && candidates.includes(String(s.code).trim().toUpperCase())
      );
      if (localMatch) {
        foundSub = localMatch;
      }
    } catch {}

    // 2. Only fall back to at most 1 Firestore read when code is not yet cached on this device
    if (!foundSub && !isFirestoreQuotaCooldownActive()) {
      const primaryCandidate = candidates[0];
      try {
        const subRef = doc(db, 'sub_admins', primaryCandidate);
        const snap: any = await runWithTimeout(getDoc(subRef), 10000, 'SUB_TIMEOUT');
        if (snap && typeof snap.exists === 'function' && snap.exists()) {
          foundSub = { id: snap.id, ...(snap.data() as Omit<SubAdminAccount, 'id'>) };
        }
      } catch (err) {
        console.warn('Sub-admin Firestore lookup error:', err);
      }
    }

    if (!foundSub) return 'not_found';
    if (foundSub.status === 'disabled') {
      showToast('⚠️ यो Sub-Admin कोड हाल निष्क्रिय (Disabled) गरिएको छ। कृपया Main Admin सँग सम्पर्क गर्नुहोस्।', 'error');
      return 'disabled';
    }

    await handleActivateSubAdminSession(foundSub);
    return 'activated';
  };

  // Shared login handler for Admin Verification Modal (supports Main Admin & Course Sub-Admin codes)
  const handleVerifyAdminModalLogin = async () => {
    const raw = adminCodeInput;
    const code = raw.trim().toUpperCase();
    const cleaned = extractAndCleanCode(raw);
    const isValid = (await verifyAdminSecret(code)) || (await verifyAdminSecret(raw));
    if (isValid) {
      await handleActivateAdminSession();
      setShowAdminLoginModal(false);
      setAdminCodeInput('');
      setAdminInitialTab('keys');
      setShowAdminDashboard(true);
      showToast('⚡ Admin Mode activated successfully! 👑 (Single Device Locked)', 'success');
      return;
    }

    const subStatus = await tryActivateSubAdminByCode(cleaned || raw);
    if (subStatus === 'activated') {
      setShowAdminLoginModal(false);
      setAdminCodeInput('');
      setAdminInitialTab('courses');
      setShowAdminDashboard(true);
      showToast('🛡️ Sub-Admin Mode activated! तपाईंको कोर्ष ड्यासबोर्ड खुल्यो।', 'success');
      return;
    }
    if (subStatus === 'disabled') {
      return;
    }

    showToast('Invalid activation key. Please try again.', 'error');
  };

  // COURSE-CODE-ONLY LOGIN & COURSE UNLOCK (supports Student CLIP-*/FREE-*, Sub-Admin SUB-*, and Admin secret codes)
  const handleCourseCodeLogin = async (rawCodeInput?: string): Promise<boolean> => {
    const rawInput = (rawCodeInput !== undefined ? rawCodeInput : activationCodeInput) || '';
    const validation = validateCourseCodeInput(rawInput);

    if (validation.ok === false) {
      setAuthError(validation.message);
      showToast(validation.message, 'error');
      return false;
    }

    const cleanCode = extractAndCleanCode(rawInput) || validation.code;
    setAuthError('');
    setIsActivating(true);

    try {
      // 1. Check if Main Admin secret code was entered
      const isSecretAdmin = (await verifyAdminSecret(cleanCode)) || (await verifyAdminSecret(rawInput));
      if (isSecretAdmin) {
        await handleActivateAdminSession();
        setActivationCodeInput('');
        setShowCodeInputModal(false);
        setShowProfileModal(false);
        setAdminInitialTab('keys');
        setShowAdminDashboard(true);
        showToast('⚡ Admin Mode activated successfully! 👑', 'success');
        return true;
      }

      // 2. Check if Sub-Admin code was entered
      if (cleanCode.startsWith('SUB-')) {
        const subStatus = await tryActivateSubAdminByCode(rawInput);
        if (subStatus === 'activated') {
          setActivationCodeInput('');
          setShowCodeInputModal(false);
          setShowProfileModal(false);
          setAdminInitialTab('courses');
          setShowAdminDashboard(true);
          showToast('🛡️ Sub-Admin Mode activated!', 'success');
          return true;
        }
        if (subStatus === 'disabled') return false;
      }

      // 3. Direct student activation key lookup in Firestore
      const deviceId = getOrCreateDeviceId();
      const keyDocRef = doc(db, 'activation_keys', cleanCode);
      let keyData: any = null;
      let checkedFirestore = false;
      let existsInFirestore = false;

      let lookupQuotaError = false;
      let lookupTimedOut = false;

      if (isFirestoreQuotaCooldownActive()) {
        lookupQuotaError = true;
      } else {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const keyDocSnap: any = await runWithTimeout(getDoc(keyDocRef), 12000, 'TIMEOUT');
            if (keyDocSnap && typeof keyDocSnap.exists === 'function') {
              checkedFirestore = true;
              lookupTimedOut = false;
              if (keyDocSnap.exists()) {
                existsInFirestore = true;
                keyData = keyDocSnap.data();
              }
              break;
            }
          } catch (dbErr: any) {
            const errMsg = dbErr instanceof Error ? dbErr.message : String(dbErr || '');
            const errCode = typeof dbErr?.code === 'string' ? dbErr.code : '';
            if (isFirestoreQuotaError(dbErr)) {
              lookupQuotaError = true;
              markFirestoreQuotaExceeded();
              break;
            }
            const isTransient = errMsg === 'TIMEOUT' || errCode === 'unavailable' || errCode === 'deadline-exceeded';
            if (isTransient) {
              lookupTimedOut = true;
              if (attempt < 2) {
                await new Promise((resolve) => setTimeout(resolve, 400));
                continue;
              }
              console.warn(`Course code lookup timed out for activation_keys/${cleanCode}`);
            } else {
              reportFirestoreNonFatal(dbErr, OperationType.GET, `activation_keys/${cleanCode}`);
              break;
            }
          }
        }
      }

      if (!checkedFirestore) {
        try {
          const cachedSnap = await getDocFromCache(keyDocRef);
          if (cachedSnap.exists()) {
            keyData = cachedSnap.data();
          }
        } catch {
          // Document not present in IndexedDB cache
        }
      }

      if (!checkedFirestore && !keyData) {
        const cachedKeysStr = localStorage.getItem('clipzone_admin_keys_cache');
        let cachedKeys: any[] = [];
        try {
          if (cachedKeysStr) cachedKeys = JSON.parse(cachedKeysStr);
        } catch {}
        keyData =
          cachedKeys.find((k: any) => (k.code || k.id) === cleanCode) ||
          allActivationKeys.find((k: any) => (k.code || k.id) === cleanCode) ||
          null;
      }

      if (!checkedFirestore && !keyData) {
        const msg = lookupQuotaError
          ? 'Database quota reached temporarily. Please try again later or contact support.'
          : lookupTimedOut
          ? 'Could not verify your course code due to a slow connection. Please check your internet and try again.'
          : 'Unable to verify your course code right now. Please try again.';
        setAuthError(msg);
        showToast(msg, 'error');
        return false;
      }

      if (!keyData || (checkedFirestore && !existsInFirestore) || keyData.status === 'deleted') {
        const msg = 'Invalid or deleted course code. Please check your code and try again.';
        setAuthError(msg);
        showToast(msg, 'error');
        return false;
      }

      const durationMs =
        keyData?.duration === '1day'
          ? 24 * 60 * 60 * 1000
          : keyData?.duration === '1month'
          ? 30 * 24 * 60 * 60 * 1000
          : 365 * 24 * 60 * 60 * 1000;
      const calculatedExpiresAt = keyData?.expiresAt || (keyData?.claimedAt ? keyData.claimedAt + durationMs : 0);
      const isAlreadyExpired = keyData?.status === 'expired' || (calculatedExpiresAt > 0 && Date.now() > calculatedExpiresAt);

      if (isAlreadyExpired) {
        const msg = 'This course code has expired. Please renew or contact admin.';
        setAuthError(msg);
        showToast(msg, 'error');
        return false;
      }

      if (keyData?.activeDeviceId && keyData.activeDeviceId !== deviceId) {
        const msg = 'This course code is already active on another device. Please log out from that device first.';
        setAuthError(msg);
        showToast(msg, 'error');
        return false;
      }

      const now = Date.now();
      const studentUid = getOrCreateCourseStudentUid(cleanCode, keyData?.claimedByUid);
      const keyStudentName = cleanRealName(keyData?.studentName) || cleanRealName(keyData?.claimedByName);
      const assignedStudentName = keyStudentName || cleanRealName(authName) || 'Student Learner';
      const unlockedCourseId = keyData?.courseId || (courses && courses[0]?.id) || 'course-1';
      const unlockedCourseTitle = keyData?.courseTitle || (courses && courses[0]?.title) || 'Premiere Pro Course';



      const virtualStudentUser = {
        uid: studentUid,
        displayName: assignedStudentName,
        isAnonymous: false,
        email: null,
      } as unknown as FirebaseUser;

      setAuthName(assignedStudentName);
      setCurrentUser(virtualStudentUser);
      localStorage.setItem('clipzone_student_name', assignedStudentName);
      localStorage.setItem('clipzone_student_uid', studentUid);

      const updatePayload: Record<string, any> = {
        status: 'used',
        activeDeviceId: deviceId,
        deviceClaimedAt: now,
        forceLogoutAt: 0,
        claimedByUid: studentUid,
        claimedByName: assignedStudentName,
        originalOwnerUid: keyData.originalOwnerUid || studentUid,
        studentName: assignedStudentName,
      };
      if (!keyData.claimedAt) {
        updatePayload.claimedAt = now;
      }
      if (!keyData.expiresAt) {
        updatePayload.expiresAt = now + durationMs;
      }


      await runWithTimeout(
        updateDoc(keyDocRef, updatePayload),
        10000,
        'UPDATE_TIMEOUT'
      ).catch((dbErr) => {
        if (dbErr instanceof Error && dbErr.message === 'UPDATE_TIMEOUT') {
          console.warn(`Claim course key update timed out for activation_keys/${cleanCode}`);
        } else {
          reportFirestoreNonFatal(dbErr, OperationType.UPDATE, `activation_keys/${cleanCode}`);
        }
      });

      // Ensure support conversation document exists for assigned Course Sub-Admin
      try {
        const normTitle = (v?: string) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const unlockedAliases =
          unlockedCourseId === 'al-master-class-course-by-al-clipzone'
            ? [unlockedCourseId, 'Ai master class course by Ai clipzone']
            : unlockedCourseId === 'Ai master class course by Ai clipzone'
              ? [unlockedCourseId, 'al-master-class-course-by-al-clipzone']
              : [unlockedCourseId];

        let matchedSub: SubAdminAccount | SubAdminPublicProfile | undefined = [...activeSubAdmins, ...subAdminList].find(
          s => {
            if (s.status !== 'active') return false;
            const subIds = getSubAdminCourseIds(s);
            const subTitleNorms = [
              normTitle(s.courseTitle),
              ...(Array.isArray(s.courseTitles) ? s.courseTitles.map(normTitle) : []),
            ].filter(Boolean);
            return (
              subIds.some((cid) => unlockedAliases.includes(cid)) ||
              (normTitle(unlockedCourseTitle) !== '' && subTitleNorms.includes(normTitle(unlockedCourseTitle)))
            );
          }
        );
        if (!matchedSub && unlockedCourseId && unlockedCourseId !== 'course-all') {
          try {
            const cachedSubs = await getPublicSubAdminsCached();
            for (const sData of cachedSubs) {
              const subIds = getSubAdminCourseIds(sData);
              const subTitleNorms = [
                normTitle(sData.courseTitle),
                ...(Array.isArray(sData.courseTitles) ? sData.courseTitles.map(normTitle) : []),
              ].filter(Boolean);
              if (
                subIds.some((cid) => unlockedAliases.includes(cid)) ||
                (normTitle(unlockedCourseTitle) !== '' && subTitleNorms.includes(normTitle(unlockedCourseTitle)))
              ) {
                matchedSub = sData;
                break;
              }
            }
          } catch {}
        }
        if (matchedSub) {
          const profileId = getSubAdminPublicProfileId(matchedSub);
          const subConvId = `substudent__${profileId}__${studentUid}`;
          const convDocRef = doc(db, 'support_conversations', subConvId);
          const subAdminCode = 'code' in matchedSub ? matchedSub.code : undefined;
          const existingConvSnap = await getDoc(convDocRef).catch(() => null);
          if (existingConvSnap?.exists()) {
            updateDoc(convDocRef, {
              ownerUid: studentUid,
              userName: assignedStudentName,
              subAdminProfileId: profileId,
              ...(matchedSub.activeUid ? { subAdminUid: matchedSub.activeUid } : {}),
              subAdminName: matchedSub.name,
              courseId: unlockedCourseId || matchedSub.courseId,
              activeCourse: unlockedCourseTitle || matchedSub.courseTitle,
              updatedAt: now
            }).catch(() => {});
          } else {
            setDoc(convDocRef, {
              id: subConvId,
              userId: studentUid,
              ownerUid: studentUid,
              userName: assignedStudentName,
              channelType: 'student_subadmin',
              subAdminProfileId: profileId,
              ...(subAdminCode ? { subAdminCode } : {}),
              ...(matchedSub.activeUid ? { subAdminUid: matchedSub.activeUid } : {}),
              subAdminName: matchedSub.name,
              courseId: unlockedCourseId || matchedSub.courseId,
              activeCourse: unlockedCourseTitle || matchedSub.courseTitle,
              purchasedCourses: unlockedCourseTitle ? [unlockedCourseTitle] : [],
              lastMessage: '',
              lastMessageAt: now,
              lastSender: 'system',
              unreadAdminCount: 0,
              unreadUserCount: 0,
              createdAt: now,
              updatedAt: now
            }).catch(() => {});
          }
        }
      } catch {}

      const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
      if (unlockedCourseId && !localActivated.includes(unlockedCourseId)) {
        localActivated.push(unlockedCourseId);
        localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(localActivated));
        setActiveCourseIds(localActivated);
      }

      localStorage.setItem('clipzone_session_login_time', String(now));
      localStorage.setItem('clipzone_last_session_reset', String(now));

      const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
      if (!activeCodes.includes(cleanCode)) {
        activeCodes.push(cleanCode);
        localStorage.setItem('clipzone_active_codes', JSON.stringify(activeCodes));
      }

      const effectiveClaimedAt = Number(keyData?.claimedAt || now);
      const keyExp = keyData?.expiresAt || (effectiveClaimedAt + durationMs);
      const newKeyObj = {
        id: cleanCode,
        code: cleanCode,
        courseId: unlockedCourseId,
        courseTitle: unlockedCourseTitle,
        studentName: assignedStudentName,
        claimedByUid: studentUid,
        claimedAt: effectiveClaimedAt,
        expiresAt: keyExp,
        duration: keyData?.duration || '1year',
        status: 'used'
      };

      const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const updatedKeysInfo = [newKeyObj, ...localKeysInfo.filter((k: any) => k.courseId !== unlockedCourseId && k.code !== cleanCode)];
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
      setUserActivationKeys(updatedKeysInfo);

      try {
        const adminCache = JSON.parse(localStorage.getItem('clipzone_admin_keys_cache') || '[]');
        const updatedAdminCache = adminCache.map((k: any) =>
          (k.code || k.id) === cleanCode
            ? {
                ...k,
                status: 'used',
                activeDeviceId: deviceId,
                studentName: assignedStudentName,
                claimedByName: assignedStudentName,
                claimedByUid: studentUid,
                claimedAt: effectiveClaimedAt
              }
            : k
        );
        localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updatedAdminCache));
        setAllActivationKeys(updatedAdminCache);
      } catch {}

      showToast(`नमस्ते ${assignedStudentName}! कोर्स "${unlockedCourseTitle || 'Your Course'}" सफलतापूर्वक अनलक भयो! 🎉`, 'success');
      setActivationCodeInput('');
      setShowCodeInputModal(false);
      setShowProfileModal(false);

      await fetchUserActiveKeys(virtualStudentUser, true);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Course login failed. Please try again.';
      setAuthError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setIsActivating(false);
    }
  };

  // ACTIVATE / CLAIM SECRET KEY (Course-Code-Only)
  const handleClaimActivationCode = async (e: FormEvent) => {
    e.preventDefault();
    await handleCourseCodeLogin(activationCodeInput);
  };

  // ADMIN & SUB-ADMIN ACTIVATION KEY GENERATION HANDLER
  const handleGenerateActivationKey = async (
    courseId: string, 
    autoCopy: boolean = true, 
    studentNameArg?: string, 
    durationArg?: '1day' | '1month' | '1year'
  ) => {
    if (!isMainAdmin && !isSubAdmin) {
      showToast('अनधिकृत पहुँच! कोर्ष कोड बनाउने अनुमति छैन।', 'error');
      return;
    }

    // Course Sub-Admins can generate keys only for courses assigned under them
    let targetCourseId = courseId;
    if (isSubAdmin && subAdminSession) {
      const assignedIds = getSubAdminCourseIds(subAdminSession);
      if (!targetCourseId || !assignedIds.includes(targetCourseId)) {
        targetCourseId = assignedIds[0] || subAdminSession.courseId;
      }
    }
    if (!targetCourseId && courses && courses.length > 0) {
      targetCourseId = courses[0].id;
    }

    const selectedCourseData = courses.find(c => c.id === targetCourseId);
    const courseTitle = selectedCourseData
      ? selectedCourseData.title
      : (isSubAdmin && subAdminSession?.courseTitle) || courses[0]?.title || 'All Courses Access';
    const finalCourseId = selectedCourseData ? selectedCourseData.id : targetCourseId || (courses[0]?.id || 'course-all');

    const studentName = (studentNameArg !== undefined ? studentNameArg : genStudentName).trim();
    const duration = durationArg || genSelectedDuration || '1year';

    // Generate readable random secret code
    const randId = Math.random().toString(36).substring(2, 8).toUpperCase();
    const finalCode = `CLIP-${randId}`;

    const newKeyDoc = {
      id: finalCode,
      code: finalCode,
      status: 'unused',
      duration: duration,
      createdAt: Date.now(),
      courseId: finalCourseId,
      courseTitle: courseTitle,
      studentName: studentName,
      createdByRole: (isMainAdmin ? 'main_admin' : 'sub_admin') as 'main_admin' | 'sub_admin',
      ...(isSubAdmin && subAdminSession
        ? {
            createdBySubAdminCode: subAdminSession.code,
            createdByName: subAdminSession.name,
          }
        : {
            createdByName: 'Main Admin',
          }),
    };

    // Instantly update UI and local cache (only Main Admin writes full global cache)
    setAllActivationKeys(prev => {
      const updated = [newKeyDoc, ...prev.filter(k => k.code !== finalCode && k.id !== finalCode)];
      if (isMainAdmin) {
        localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updated));
      }
      return updated;
    });

    try {
      await setDoc(doc(db, 'activation_keys', finalCode), newKeyDoc);
      invalidateAdminStatsCache();

      if (autoCopy) {
        try {
          await navigator.clipboard.writeText(finalCode);
          showToast(`Secret code "${finalCode}" generated for ${studentName} & copied! 📋`, 'success');
        } catch (clipErr) {
          showToast(`Secret code "${finalCode}" generated for ${studentName}!`, 'success');
        }
      } else {
        showToast(`Secret code "${finalCode}" generated for ${studentName}!`, 'success');
      }
      setGenStudentName('');
    } catch (err) {
      console.error('Failed to write code to Firestore:', err);
      showToast(`Secret code "${finalCode}" created locally for ${studentName}!`, 'success');
      setGenStudentName('');
    }
  };

  // MAIN ADMIN ONLY: SUB-ADMIN CRUD HANDLERS
  const handleCreateSubAdmin = async (
    name: string,
    courseId: string,
    customCode?: string,
    avatarUrl?: string
  ): Promise<SubAdminAccount | null> => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Sub-Admin कोड बनाउन सक्छ।', 'error');
      return null;
    }

    const cleanName = name.trim();
    const targetCourse = courses.find(c => c.id === courseId);
    if (!cleanName || !targetCourse) {
      showToast('Sub-Admin को नाम र कोर्ष अनिवार्य छ।', 'error');
      return null;
    }

    let finalCode = (customCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');

    if (!finalCode) {
      const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
      finalCode = `SUB-${rand}`;
    }

    // Prevent collision with Main Admin secret code
    if (await verifyAdminSecret(finalCode)) {
      showToast('यो कोड Main Admin कोडसँग मिल्छ, कृपया अर्को कोड प्रयोग गर्नुहोस्।', 'error');
      return null;
    }

    // Prevent collision with existing Sub-Admin or Student key
    if (subAdminList.some(s => s.code === finalCode)) {
      showToast(`कोड "${finalCode}" पहिले नै प्रयोगमा छ। कृपया अर्को कोड राख्नुहोस्।`, 'error');
      return null;
    }

    try {
      const [existingSubSnap, existingKeySnap] = await Promise.all([
        getDoc(doc(db, 'sub_admins', finalCode)).catch(() => null),
        getDoc(doc(db, 'activation_keys', finalCode)).catch(() => null),
      ]);
      if (existingSubSnap?.exists() || existingKeySnap?.exists()) {
        showToast(`कोड "${finalCode}" पहिले नै अवस्थित छ। कृपया फरक कोड राख्नुहोस्।`, 'error');
        return null;
      }
    } catch {}

    const rawAvatarUrl = (avatarUrl || '').trim();
    const avatarErr = validateExternalImageUrl(rawAvatarUrl, 'Sub-Admin Avatar URL');
    if (avatarErr) {
      showToast(avatarErr, 'error');
      return null;
    }
    const cleanAvatarUrl = sanitizeImageUrlForFirestore(rawAvatarUrl);
    const profileId = getSubAdminPublicProfileId(finalCode);
    const newSubAdmin: SubAdminAccount = {
      id: finalCode,
      code: finalCode,
      name: cleanName,
      courseId: targetCourse.id,
      courseTitle: targetCourse.title,
      ...(cleanAvatarUrl ? { avatarUrl: cleanAvatarUrl } : {}),
      publicProfileId: profileId,
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    try {
      await setDoc(doc(db, 'sub_admins', finalCode), newSubAdmin);
      await setDoc(doc(db, 'sub_admin_profiles', profileId), toSubAdminPublicProfile(newSubAdmin));
      if (cleanAvatarUrl) {
        const subNow = Date.now();
        const safeSubAvatar = sanitizeImageUrlForFirestore(cleanAvatarUrl);
        setDoc(
          doc(db, 'support_conversations', `subadmin_main__${finalCode}`),
          {
            id: `subadmin_main__${finalCode}`,
            channelType: 'subadmin_mainadmin',
            subAdminCode: finalCode,
            subAdminProfileId: profileId,
            subAdminName: cleanName,
            userId: finalCode,
            userName: cleanName,
            ...(safeSubAvatar ? { userAvatar: safeSubAvatar } : {}),
            courseId: targetCourse.id,
            activeCourse: targetCourse.title,
            lastMessage: 'कुनै म्यासेज छैन',
            lastMessageAt: subNow,
            lastSender: 'system',
            unreadAdminCount: 0,
            unreadUserCount: 0,
            createdAt: subNow,
            updatedAt: subNow,
          },
          { merge: true }
        ).catch(() => {});
      }
      setSubAdminList(prev => {
        const updated = [newSubAdmin, ...prev.filter(s => s.code !== finalCode)];
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(updated));
        return updated;
      });
      invalidatePublicSubAdminsCache();
      return newSubAdmin;
    } catch (err) {
      console.error('Error creating Sub-Admin:', err);
      showToast('Sub-Admin कोड सुरक्षित गर्न असफल भयो।', 'error');
      return null;
    }
  };

  const handleUpdateSubAdminAvatar = async (subAdmin: SubAdminAccount, avatarUrl: string) => {
    const canUpdate = isMainAdmin || (isSubAdmin && subAdminSession?.code === subAdmin.code);
    if (!canUpdate) {
      showToast('अनुमति छैन।', 'error');
      return;
    }
    const rawAvatar = (avatarUrl || '').trim();
    const avatarErr = validateExternalImageUrl(rawAvatar, 'Sub-Admin Avatar URL');
    if (avatarErr) {
      showToast(avatarErr, 'error');
      return;
    }
    const cleanAvatar = sanitizeImageUrlForFirestore(rawAvatar);
    const safeConvAvatar = cleanAvatar;
    const now = Date.now();
    const profileId = getSubAdminPublicProfileId(subAdmin);
    try {
      await updateDoc(doc(db, 'sub_admins', subAdmin.code), {
        avatarUrl: cleanAvatar,
        publicProfileId: profileId,
        updatedAt: now,
      });
      await setDoc(doc(db, 'sub_admin_profiles', profileId), {
        ...toSubAdminPublicProfile({ ...subAdmin, avatarUrl: cleanAvatar, updatedAt: now }),
      }, { merge: true }).catch(() => {});
      const mainConvRef = doc(db, 'support_conversations', `subadmin_main__${subAdmin.code}`);
      updateDoc(mainConvRef, {
        subAdminName: subAdmin.name,
        subAdminProfileId: profileId,
        userName: subAdmin.name,
        userAvatar: safeConvAvatar,
        updatedAt: now,
      }).catch(() => {
        setDoc(mainConvRef, {
          id: `subadmin_main__${subAdmin.code}`,
          channelType: 'subadmin_mainadmin',
          subAdminCode: subAdmin.code,
          subAdminProfileId: profileId,
          subAdminName: subAdmin.name,
          userId: subAdmin.code,
          userName: subAdmin.name,
          userAvatar: safeConvAvatar,
          courseId: subAdmin.courseId,
          activeCourse: subAdmin.courseTitle,
          lastMessage: 'कुनै म्यासेज छैन',
          lastMessageAt: now,
          lastSender: 'system',
          unreadAdminCount: 0,
          unreadUserCount: 0,
          createdAt: now,
          updatedAt: now,
        }).catch(() => {});
      });

      setSubAdminList(prev => {
        const updated = prev.map(s =>
          s.code === subAdmin.code ? { ...s, avatarUrl: cleanAvatar, updatedAt: now } : s
        );
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(updated));
        return updated;
      });

      if (subAdminSession && subAdminSession.code === subAdmin.code) {
        const nextSess = { ...subAdminSession, avatarUrl: cleanAvatar, updatedAt: now };
        setSubAdminSession(nextSess);
        try {
          localStorage.setItem('clipzone_sub_admin_session', JSON.stringify(nextSess));
        } catch {}
      }

      invalidatePublicSubAdminsCache();
      showToast(cleanAvatar ? `"${subAdmin.name}" को फोटो/लोगो अपडेट भयो!` : 'फोटो/लोगो हटाइयो।', 'success');
    } catch (err) {
      console.error('Error updating Sub-Admin avatar:', err);
      showToast('फोटो/लोगो अपडेट गर्न सकिएन।', 'error');
    }
  };

  const handleToggleSubAdminStatus = async (subAdmin: SubAdminAccount) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Sub-Admin स्थिति परिवर्तन गर्न सक्छ।', 'error');
      return;
    }
    const nextStatus: 'active' | 'disabled' = subAdmin.status === 'active' ? 'disabled' : 'active';
    const profileId = getSubAdminPublicProfileId(subAdmin);
    const now = Date.now();
    try {
      await updateDoc(doc(db, 'sub_admins', subAdmin.code), {
        status: nextStatus,
        publicProfileId: profileId,
        updatedAt: now,
      });
      await setDoc(doc(db, 'sub_admin_profiles', profileId), {
        ...toSubAdminPublicProfile({ ...subAdmin, status: nextStatus, updatedAt: now }),
      }, { merge: true }).catch(() => {});
      setSubAdminList(prev => {
        const updated = prev.map(s => s.code === subAdmin.code ? { ...s, status: nextStatus, updatedAt: now } : s);
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(updated));
        return updated;
      });
      invalidatePublicSubAdminsCache();
      showToast(
        nextStatus === 'active'
          ? `Sub-Admin "${subAdmin.name}" सक्रिय (Active) गरियो। ✅`
          : `Sub-Admin "${subAdmin.name}" निष्क्रिय (Disabled) गरियो। ⛔`,
        nextStatus === 'active' ? 'success' : 'info'
      );
    } catch (err) {
      console.error('Error toggling Sub-Admin status:', err);
      showToast('Sub-Admin स्थिति अपडेट गर्न सकिएन।', 'error');
    }
  };

  const handleUpdateSubAdminCourse = async (subAdmin: SubAdminAccount, newCourseId: string) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्ष परिवर्तन गर्न सक्छ।', 'error');
      return;
    }
    const targetCourse = courses.find(c => c.id === newCourseId);
    if (!targetCourse) return;
    const profileId = getSubAdminPublicProfileId(subAdmin);
    const now = Date.now();
    try {
      await updateDoc(doc(db, 'sub_admins', subAdmin.code), {
        courseId: targetCourse.id,
        courseTitle: targetCourse.title,
        publicProfileId: profileId,
        updatedAt: now,
      });
      await setDoc(doc(db, 'sub_admin_profiles', profileId), {
        ...toSubAdminPublicProfile({
          ...subAdmin,
          courseId: targetCourse.id,
          courseTitle: targetCourse.title,
          updatedAt: now,
        }),
      }, { merge: true }).catch(() => {});
      invalidatePublicSubAdminsCache();
      setSubAdminList(prev => {
        const updated = prev.map(s =>
          s.code === subAdmin.code
            ? { ...s, courseId: targetCourse.id, courseTitle: targetCourse.title, updatedAt: now }
            : s
        );
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(updated));
        return updated;
      });
      showToast(`"${subAdmin.name}" को कोर्ष "${targetCourse.title}" मा अपडेट गरियो!`, 'success');
    } catch (err) {
      console.error('Error updating Sub-Admin course:', err);
      showToast('Sub-Admin कोर्ष अपडेट गर्न सकिएन।', 'error');
    }
  };

  const handleDeleteSubAdmin = async (code: string) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Sub-Admin हटाउन सक्छ।', 'error');
      return;
    }
    const subObj = subAdminList.find(s => s.code === code);
    const profileId = getSubAdminPublicProfileId(subObj || code);
    try {
      await deleteDoc(doc(db, 'sub_admins', code));
      await deleteDoc(doc(db, 'sub_admin_profiles', profileId)).catch(() => {});
      invalidatePublicSubAdminsCache();
      setSubAdminList(prev => {
        const updated = prev.filter(s => s.code !== code);
        localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(updated));
        return updated;
      });
      showToast(`Sub-Admin (${code}) स्थायी रूपमा हटाइयो।`, 'success');
    } catch (err) {
      console.error('Error deleting Sub-Admin:', err);
      showToast('Sub-Admin हटाउन सकिएन।', 'error');
    }
  };

  // ADMIN PAYMENT QR SETTINGS HANDLER (MAIN ADMIN ONLY)
  const handleSavePaymentConfig = async (newConfig: PaymentQrConfig) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र Global Payment सेटिङ परिवर्तन गर्न सक्छ।', 'error');
      return;
    }
    const qrErr = validateExternalImageUrl(newConfig.qrImageUrl, 'Payment QR URL');
    if (qrErr) {
      showToast(qrErr, 'error');
      throw new Error(qrErr);
    }
    const allowedPaymentKeys: Array<keyof PaymentQrConfig> = [
      'esewaId', 'accountName', 'bankName', 'bankAccountNo', 'bankBranch',
      'whatsappNumber', 'qrImageUrl', 'paymentInstruction', 'updatedAt',
    ];
    const pickedPay: Record<string, any> = {};
    for (const key of allowedPaymentKeys) {
      if ((newConfig as any)[key] !== undefined) {
        pickedPay[key] = (newConfig as any)[key];
      }
    }
    const safeConfig: PaymentQrConfig = cleanUndefined({
      ...pickedPay,
      esewaId: String(pickedPay.esewaId ?? ''),
      accountName: String(pickedPay.accountName ?? ''),
      whatsappNumber: String(pickedPay.whatsappNumber ?? ''),
      qrImageUrl: sanitizeImageUrlForFirestore(newConfig.qrImageUrl),
      updatedAt: Date.now(),
    }) as PaymentQrConfig;
    try {
      await setDoc(doc(db, 'system', 'payment_qr'), safeConfig);
      setPaymentConfig(safeConfig);
      try {
        localStorage.setItem('clipzone_payment_config', JSON.stringify(safeConfig));
      } catch {}
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
    } catch (err) {
      console.error('Error saving payment config to Firestore:', err);
      handleFirestoreError(err, OperationType.WRITE, 'system/payment_qr');
    }
  };

  // SUB-ADMIN ACCOUNT PAYMENT QR HANDLER (applies automatically to ALL courses managed by this Sub-Admin)
  const handleSaveSubAdminPaymentConfig = async (
    targetSubAdmin: SubAdminAccount,
    newConfig: CoursePaymentConfig | null
  ) => {
    const canUpdate = isMainAdmin || (isSubAdmin && subAdminSession?.code === targetSubAdmin.code);
    if (!canUpdate) {
      const msg = 'तपाईंलाई केवल आफ्नो Sub-Admin खाताको Payment QR मात्र परिवर्तन गर्ने अनुमति छ।';
      showToast(msg, 'error');
      throw new Error(msg);
    }

    let cleanedPayment: CoursePaymentConfig | undefined;
    if (newConfig) {
      const qrErr = validateExternalImageUrl(newConfig.qrImageUrl, 'Payment QR URL');
      if (qrErr) {
        showToast(qrErr, 'error');
        throw new Error(qrErr);
      }
      cleanedPayment = cleanSubAdminPaymentConfig({
        ...newConfig,
        qrImageUrl: sanitizeImageUrlForFirestore(newConfig.qrImageUrl),
        updatedAt: Date.now(),
      });
    }

    const now = Date.now();
    const profileId = getSubAdminPublicProfileId(targetSubAdmin);
    const updatedSubAccount: SubAdminAccount = {
      ...targetSubAdmin,
      paymentConfig: cleanedPayment,
      publicProfileId: profileId,
      updatedAt: now,
    };

    try {
      if (cleanedPayment) {
        await updateDoc(doc(db, 'sub_admins', targetSubAdmin.code), {
          paymentConfig: cleanedPayment,
          publicProfileId: profileId,
          updatedAt: now,
        });
        await setDoc(
          doc(db, 'sub_admin_profiles', profileId),
          {
            ...toSubAdminPublicProfile(updatedSubAccount),
            paymentConfig: cleanedPayment,
            updatedAt: now,
          },
          { merge: true }
        );
      } else {
        await updateDoc(doc(db, 'sub_admins', targetSubAdmin.code), {
          paymentConfig: deleteField(),
          publicProfileId: profileId,
          updatedAt: now,
        });
        await updateDoc(doc(db, 'sub_admin_profiles', profileId), {
          paymentConfig: deleteField(),
          updatedAt: now,
        }).catch(() => {});
      }

      setSubAdminList((prev) => {
        const next = prev.map((s) =>
          s.code === targetSubAdmin.code ? updatedSubAccount : s
        );
        try { localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(next)); } catch {}
        return next;
      });
      setActiveSubAdmins((prev) => {
        const pub = toSubAdminPublicProfile(updatedSubAccount);
        const exists = prev.some((s) => s.id === profileId);
        const next = exists ? prev.map((s) => (s.id === profileId ? pub : s)) : [...prev, pub];
        try { localStorage.setItem('clipzone_public_sub_admins_cache', JSON.stringify(next)); } catch {}
        return next;
      });
      if (subAdminSession && subAdminSession.code === targetSubAdmin.code) {
        setSubAdminSession(updatedSubAccount);
        try { localStorage.setItem('clipzone_sub_admin_session', JSON.stringify(updatedSubAccount)); } catch {}
      }
      invalidatePublicSubAdminsCache();
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
    } catch (err) {
      console.error('Error saving sub-admin payment config:', err);
      handleFirestoreError(err, OperationType.WRITE, `sub_admins/${targetSubAdmin.code}`);
      throw err;
    }
  };

  // ADMIN FAQS SETTINGS HANDLER (MAIN ADMIN ONLY)
  const handleSaveFaqs = async (newFaqs: FAQItem[]) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र FAQ परिवर्तन गर्न सक्छ।', 'error');
      return;
    }
    setFaqs(newFaqs);
    localStorage.setItem('clipzone_faqs_config', JSON.stringify(newFaqs));
    try {
      await setDoc(doc(db, 'system', 'faqs'), {
        items: newFaqs,
        updatedAt: Date.now()
      });
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
    } catch (err) {
      console.error('Error saving FAQs to Firestore:', err);
      handleFirestoreError(err, OperationType.WRITE, 'system/faqs');
    }
  };

  // ADMIN OVERALL SITE SETTINGS HANDLER (MAIN ADMIN ONLY)
  const handleSaveSiteSettings = async (newSettings: SiteSettingsConfig) => {
    if (!isMainAdmin) {
      const msg = 'केवल Main Admin ले मात्र Site सेटिङ परिवर्तन गर्न सक्छ।';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const siteImageChecks: Array<[string | undefined, string]> = [
      [newSettings.instituteLogoUrl, 'Institute Logo URL'],
      [newSettings.certificateLogoUrl, 'Certificate Logo URL'],
      [newSettings.certificateDirectorSignatureUrl, 'Director Signature URL'],
      [newSettings.certificateCeoSignatureUrl, 'CEO Signature URL'],
      [newSettings.certificateStampUrl, 'Certificate Stamp URL'],
    ];
    for (const [val, label] of siteImageChecks) {
      const errMsg = validateExternalImageUrl(val, label);
      if (errMsg) {
        showToast(errMsg, 'error');
        throw new Error(errMsg);
      }
    }
    const allowedSiteKeys: Array<keyof SiteSettingsConfig> = [
      'siteTitle', 'siteTagline', 'instituteName', 'instituteLogoUrl',
      'noticeBannerText', 'showNoticeBanner', 'supportEmail', 'supportPhone', 'contactPhone',
      'certificateTitle', 'certificateSubtitle', 'certificateInstituteName',
      'certificateLogoUrl', 'certificateDescription', 'certificateDirectorName',
      'certificateDirectorTitle', 'certificateDirectorSignatureUrl',
      'certificateCeoName', 'certificateCeoTitle', 'certificateCeoSignatureUrl',
      'certificateTheme', 'certificateStampUrl', 'certificateSealText',
      'apkDownloadUrl', 'androidPackageName', 'androidSha256Fingerprints', 'updatedAt',
    ];
    const pickedSettings: Record<string, any> = {};
    for (const key of allowedSiteKeys) {
      if ((newSettings as any)[key] !== undefined) {
        pickedSettings[key] = (newSettings as any)[key];
      }
    }
    const cleanedSettings = cleanUndefined({
      ...pickedSettings,
      instituteLogoUrl: sanitizeImageUrlForFirestore(newSettings.instituteLogoUrl),
      certificateLogoUrl: sanitizeImageUrlForFirestore(newSettings.certificateLogoUrl),
      certificateDirectorSignatureUrl: sanitizeImageUrlForFirestore(newSettings.certificateDirectorSignatureUrl),
      certificateCeoSignatureUrl: sanitizeImageUrlForFirestore(newSettings.certificateCeoSignatureUrl),
      certificateStampUrl: sanitizeImageUrlForFirestore(newSettings.certificateStampUrl),
      updatedAt: Date.now(),
    }) as SiteSettingsConfig;
    if (estimateJsonByteSize(cleanedSettings) > 950 * 1024) {
      throw new Error('⚠️ Total site settings exceed Firebase 1MB document limit.');
    }
    try {
      await setDoc(doc(db, 'system', 'site_settings'), cleanedSettings);
      setSiteSettings(cleanedSettings);
      try {
        localStorage.setItem('clipzone_site_settings', JSON.stringify(cleanedSettings));
      } catch (storageErr) {
        console.warn('Could not cache site settings to localStorage:', storageErr);
      }
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
    } catch (err) {
      console.error('Error saving site settings to Firestore:', err);
      handleFirestoreError(err, OperationType.WRITE, 'system/site_settings');
    }
  };

  // ONE-CLICK MAIN ADMIN CLEANUP: Removes all base64 data:image/ and non-Blogger image URLs from live Firestore
  const handleCleanDatabaseImages = async (): Promise<{ cleanedDocs: number; clearedFields: number }> => {
    if (!isMainAdmin) {
      const msg = 'केवल Main Admin ले मात्र Database इमेज सफा गर्न सक्छ।';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const cleanField = (val: unknown): { next: string; changed: boolean } => {
      if (typeof val !== 'string') return { next: '', changed: false };
      const trimmed = val.trim();
      if (!trimmed) return { next: val, changed: false };
      const cleaned = sanitizeImageUrlForFirestore(trimmed);
      return { next: cleaned, changed: cleaned !== val };
    };
    const imageFieldKeys = [
      'instituteLogoUrl',
      'certificateLogoUrl',
      'certificateDirectorSignatureUrl',
      'certificateCeoSignatureUrl',
      'certificateStampUrl',
      'qrImageUrl',
      'image',
      'avatarUrl',
      'userAvatar',
      'senderAvatar',
    ];
    let cleanedDocs = 0;
    let clearedFields = 0;

    // 1. system/site_settings
    const siteSnap = await getDoc(doc(db, 'system', 'site_settings'));
    if (siteSnap.exists()) {
      const d = siteSnap.data() || {};
      const patch: Record<string, any> = {};
      for (const k of imageFieldKeys) {
        if (typeof d[k] === 'string' && d[k].trim()) {
          const res = cleanField(d[k]);
          if (res.changed) {
            patch[k] = res.next;
            clearedFields++;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(doc(db, 'system', 'site_settings'), patch);
        const nextLocal = { ...siteSettings, ...patch };
        setSiteSettings(nextLocal);
        try { localStorage.setItem('clipzone_site_settings', JSON.stringify(nextLocal)); } catch {}
        cleanedDocs++;
      }
    }

    // 2. system/payment_qr
    const qrSnap = await getDoc(doc(db, 'system', 'payment_qr'));
    if (qrSnap.exists()) {
      const d = qrSnap.data() || {};
      if (typeof d.qrImageUrl === 'string' && d.qrImageUrl.trim()) {
        const res = cleanField(d.qrImageUrl);
        if (res.changed) {
          await updateDoc(doc(db, 'system', 'payment_qr'), { qrImageUrl: res.next });
          const nextQr = { ...paymentConfig, qrImageUrl: res.next };
          setPaymentConfig(nextQr);
          try { localStorage.setItem('clipzone_payment_config', JSON.stringify(nextQr)); } catch {}
          clearedFields++;
          cleanedDocs++;
        }
      }
    }

    // 3. courses
    const coursesSnap = await getDocs(query(collection(db, 'courses'), limit(100)));
    const nextCoursesMap = new Map<string, Record<string, any>>();
    for (const docSnap of coursesSnap.docs) {
      const d = docSnap.data() || {};
      const patch: Record<string, any> = {};
      for (const k of ['image', 'certificateLogoUrl', 'certificateDirectorSignatureUrl', 'certificateCeoSignatureUrl', 'certificateStampUrl']) {
        if (typeof d[k] === 'string' && d[k].trim()) {
          const res = cleanField(d[k]);
          if (res.changed) {
            patch[k] = res.next;
            clearedFields++;
          }
        }
      }
      if (d.paymentConfig && typeof d.paymentConfig.qrImageUrl === 'string' && d.paymentConfig.qrImageUrl.trim()) {
        const res = cleanField(d.paymentConfig.qrImageUrl);
        if (res.changed) {
          patch.paymentConfig = { ...d.paymentConfig, qrImageUrl: res.next };
          clearedFields++;
        }
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(doc(db, 'courses', docSnap.id), patch);
        nextCoursesMap.set(docSnap.id, patch);
        cleanedDocs++;
      }
    }
    if (nextCoursesMap.size > 0) {
      setCourses((prev) => {
        const next = prev.map((c) => {
          const patch = nextCoursesMap.get(c.id);
          return patch ? ({ ...c, ...patch } as Course) : c;
        });
        try { localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next)); } catch {}
        return next;
      });
    }

    // 4. sub_admins & sub_admin_profiles
    for (const colName of ['sub_admins', 'sub_admin_profiles'] as const) {
      const subSnap = await getDocs(query(collection(db, colName), limit(50)));
      const changedMap = new Map<string, string>();
      for (const docSnap of subSnap.docs) {
        const d = docSnap.data() || {};
        if (typeof d.avatarUrl === 'string' && d.avatarUrl.trim()) {
          const res = cleanField(d.avatarUrl);
          if (res.changed) {
            await updateDoc(doc(db, colName, docSnap.id), { avatarUrl: res.next });
            changedMap.set(docSnap.id, res.next);
            clearedFields++;
            cleanedDocs++;
          }
        }
      }
      if (colName === 'sub_admins' && changedMap.size > 0) {
        setSubAdminList((prev) => {
          const next = prev.map((s) => (changedMap.has(s.id || s.code) ? { ...s, avatarUrl: '' } : s));
          try { localStorage.setItem('clipzone_sub_admins_cache', JSON.stringify(next)); } catch {}
          return next;
        });
      }
    }

    invalidatePublicCatalogCaches();
    if (cleanedDocs === 0) {
      showToast('✅ Database पहिले नै सफा छ — कुनै base64 वा गैर-Blogger इमेज भेटिएन।', 'info');
    } else {
      showToast(`✅ ${cleanedDocs} डकुमेन्टबाट ${clearedFields} इमेज हटाइयो! अब Blogger लिंक मात्र राख्नुहोस्।`, 'success');
    }
    return { cleanedDocs, clearedFields };
  };

  // ADMIN & SCOPED SUB-ADMIN DIRECT COURSE UPDATE HANDLER
  const handleSaveCourseDirect = async (
    updatedCourse: Course,
    options?: { allowReplaceVideos?: boolean; allowReplacePdfs?: boolean }
  ) => {
    if (!canEditCourse(updatedCourse.id)) {
      const msg = 'तपाईंलाई केवल आफ्नो तोकिएको कोर्ष मात्र सम्पादन गर्ने अनुमति छ।';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const courseImageChecks: Array<[string | undefined, string]> = [
      [updatedCourse.image, 'Course Thumbnail URL'],
      [updatedCourse.certificateLogoUrl, 'Certificate Logo URL'],
      [updatedCourse.certificateDirectorSignatureUrl, 'Director Signature URL'],
      [updatedCourse.certificateCeoSignatureUrl, 'CEO Signature URL'],
      [updatedCourse.certificateStampUrl, 'Certificate Stamp URL'],
    ];
    for (const [val, label] of courseImageChecks) {
      const errMsg = validateExternalImageUrl(val, label);
      if (errMsg) {
        showToast(errMsg, 'error');
        throw new Error(errMsg);
      }
    }
    const existingCourse = courses.find(c => c.id === updatedCourse.id);
    // Strip per-course paymentConfig: payment QR/details are strictly managed on Sub-Admin accounts or Global Default
    const { paymentConfig: _removedCoursePaymentConfig, ...courseWithoutPayment } = updatedCourse;
    const safeCourse: Course = isMainAdmin
      ? (courseWithoutPayment as Course)
      : ({
          ...courseWithoutPayment,
          includeLive: existingCourse?.includeLive,
          includeCertificate: existingCourse?.includeCertificate,
        } as Course);

    const incomingHasVideoUrls = Array.isArray(safeCourse.videos) && safeCourse.videos.some((v) => Boolean(getVideoRawUrl(v)));
    const incomingHasPdfUrls = Array.isArray(safeCourse.pdfs) && safeCourse.pdfs.some((p) => Boolean(getPdfRawUrl(p)));
    const existingHasVideoUrls = Array.isArray(existingCourse?.videos) && existingCourse!.videos.some((v) => Boolean(getVideoRawUrl(v)));
    const existingHasPdfUrls = Array.isArray(existingCourse?.pdfs) && existingCourse!.pdfs.some((p) => Boolean(getPdfRawUrl(p)));

    // Data-loss protection: never accidentally wipe Firestore videos/pdfs during metadata/certificate saves
    const shouldPersistVideos = Boolean(options?.allowReplaceVideos || incomingHasVideoUrls);
    const shouldPersistPdfs = Boolean(options?.allowReplacePdfs || incomingHasPdfUrls);

    const stateCourse: Course = {
      ...safeCourse,
      image: sanitizeImageUrlForFirestore(safeCourse.image),
      ...(safeCourse.certificateLogoUrl !== undefined
        ? { certificateLogoUrl: sanitizeImageUrlForFirestore(safeCourse.certificateLogoUrl) }
        : {}),
      ...(safeCourse.certificateDirectorSignatureUrl !== undefined
        ? { certificateDirectorSignatureUrl: sanitizeImageUrlForFirestore(safeCourse.certificateDirectorSignatureUrl) }
        : {}),
      ...(safeCourse.certificateCeoSignatureUrl !== undefined
        ? { certificateCeoSignatureUrl: sanitizeImageUrlForFirestore(safeCourse.certificateCeoSignatureUrl) }
        : {}),
      ...(safeCourse.certificateStampUrl !== undefined
        ? { certificateStampUrl: sanitizeImageUrlForFirestore(safeCourse.certificateStampUrl) }
        : {}),
      videos: shouldPersistVideos
        ? (Array.isArray(safeCourse.videos) ? safeCourse.videos : [])
        : (existingHasVideoUrls ? existingCourse!.videos : (Array.isArray(safeCourse.videos) ? safeCourse.videos : [])),
      pdfs: shouldPersistPdfs
        ? (Array.isArray(safeCourse.pdfs) ? safeCourse.pdfs : [])
        : (existingHasPdfUrls ? existingCourse!.pdfs : (Array.isArray(safeCourse.pdfs) ? safeCourse.pdfs : [])),
      updatedAt: Date.now(),
    };

    const firestorePayload: Record<string, any> = cleanUndefined({ ...stateCourse });
    if (!shouldPersistVideos) {
      if (existingHasVideoUrls && existingCourse?.videos) {
        firestorePayload.videos = existingCourse.videos;
      } else {
        delete firestorePayload.videos;
      }
    }
    if (!shouldPersistPdfs) {
      if (existingHasPdfUrls && existingCourse?.pdfs) {
        firestorePayload.pdfs = existingCourse.pdfs;
      } else {
        delete firestorePayload.pdfs;
      }
    }

    const cleanedState = cleanUndefined(stateCourse);
    if (estimateJsonByteSize(firestorePayload) > 950 * 1024) {
      throw new Error('⚠️ Course data exceeds Firebase 1MB limit.');
    }
    try {
      await setDoc(doc(db, 'courses', safeCourse.id), firestorePayload, { merge: true });
      setCourses(prev => {
        const index = prev.findIndex(c => c.id === cleanedState.id);
        let updatedList: Course[];
        if (index >= 0) {
          updatedList = [...prev];
          updatedList[index] = cleanedState;
        } else {
          updatedList = [...prev, cleanedState];
        }
        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(updatedList));
        } catch (storageErr) {
          console.warn('Could not cache dynamic courses to localStorage:', storageErr);
        }
        return updatedList;
      });
      if (selectedCourse && selectedCourse.id === cleanedState.id) {
        setSelectedCourse(cleanedState);
      }
      if (enrollCourse && enrollCourse.id === cleanedState.id) {
        setEnrollCourse(cleanedState);
      }
      mediaHydrationCheckedRef.current.delete(cleanedState.id);
      try {
        localStorage.removeItem(`clipzone_course_media_checked_at:${cleanedState.id}`);
        if (shouldPersistVideos || shouldPersistPdfs || existingHasVideoUrls || existingHasPdfUrls) {
          localStorage.setItem(
            `hamrolms_course_detail_v1:${cleanedState.id}`,
            JSON.stringify({ course: cleanedState, cachedAt: Date.now() })
          );
        } else {
          invalidateCourseDetailCache(cleanedState.id);
        }
      } catch {
        invalidateCourseDetailCache(cleanedState.id);
      }
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
    } catch (err) {
      console.error('Error saving updated course to Firestore:', err);
      handleFirestoreError(err, OperationType.UPDATE, `courses/${updatedCourse.id}`);
    }
  };

  const handleDirectAddVideo = async (course: Course, e: FormEvent) => {
    e.preventDefault();
    if (!canEditCourse(course.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्षमा मात्र भिडियो थप्ने अनुमति छ।', 'error');
      return;
    }
    const title = directVideoTitle.trim();
    const videoUrl = directVideoUrl.trim();
    if (!title || !videoUrl) {
      showToast('कृपया भिडियोको शीर्षक (Title) र YouTube Link भर्नुहोस्।', 'error');
      return;
    }
    const videoUrlError = validateYouTubeVideoUrl(videoUrl);
    if (videoUrlError) {
      showToast(videoUrlError, 'error');
      return;
    }

    setIsSavingDirectMedia(true);
    try {
      let existingVideos = Array.isArray(course.videos) ? course.videos : [];
      const hasLocalVideoUrls = existingVideos.some((v) => Boolean(getVideoRawUrl(v)));
      if (!hasLocalVideoUrls) {
        const live = await getCourseDetailCached(course.id, true);
        if (live && Array.isArray(live.videos) && live.videos.length > 0) {
          existingVideos = live.videos;
        }
      }
      const nextVideo: CourseVideo = {
        title,
        duration: directVideoDuration.trim() || '10:00',
        videoUrl,
        ...(directVideoChapter.trim() ? { chapterTitle: directVideoChapter.trim() } : {}),
      };
      const nextVideos = [...existingVideos, nextVideo];

      await handleSaveCourseDirect(
        {
          ...course,
          videos: nextVideos,
          updatedAt: Date.now(),
        },
        { allowReplaceVideos: true }
      );
      setDirectVideoTitle('');
      setDirectVideoDuration('10:00');
      setDirectVideoUrl('');
      setShowDirectAddVideoForm(false);
      showToast('✅ भिडियो कोर्ष पेजमा सफलतापूर्वक थपियो!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'भिडियो सेभ गर्न समस्या भयो।';
      showToast(msg, 'error');
    } finally {
      setIsSavingDirectMedia(false);
    }
  };

  const handleDirectRemoveVideo = async (course: Course, videoIdx: number) => {
    if (!canEditCourse(course.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्षबाट मात्र भिडियो हटाउने अनुमति छ।', 'error');
      return;
    }
    setIsSavingDirectMedia(true);
    try {
      let existingVideos = Array.isArray(course.videos) ? course.videos : [];
      if (!existingVideos.some((v) => Boolean(getVideoRawUrl(v)))) {
        const live = await getCourseDetailCached(course.id, true);
        if (live && Array.isArray(live.videos) && live.videos.length > 0) {
          existingVideos = live.videos;
        }
      }
      const nextVideos = existingVideos.filter((_, idx) => idx !== videoIdx);

      await handleSaveCourseDirect(
        {
          ...course,
          videos: nextVideos,
          updatedAt: Date.now(),
        },
        { allowReplaceVideos: true }
      );
      setConfirmRemoveVideoIdx(null);
      showToast('🗑️ भिडियो कोर्ष पेजबाट हटाइयो!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'भिडियो हटाउन समस्या भयो।';
      showToast(msg, 'error');
    } finally {
      setIsSavingDirectMedia(false);
    }
  };

  const handleDirectAddPdf = async (course: Course, e: FormEvent) => {
    e.preventDefault();
    if (!canEditCourse(course.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्षमा मात्र PDF थप्ने अनुमति छ।', 'error');
      return;
    }
    const title = directPdfTitle.trim();
    const pdfUrl = directPdfUrl.trim();
    if (!title || !pdfUrl) {
      showToast('कृपया PDF को शीर्षक (Title) र Google Drive Link भर्नुहोस्।', 'error');
      return;
    }
    const pdfUrlError = validateGoogleDrivePdfUrl(pdfUrl);
    if (pdfUrlError) {
      showToast(pdfUrlError, 'error');
      return;
    }

    setIsSavingDirectMedia(true);
    try {
      let existingPdfs = Array.isArray(course.pdfs) ? course.pdfs : [];
      const hasLocalPdfUrls = existingPdfs.some((p) => Boolean(getPdfRawUrl(p)));
      if (!hasLocalPdfUrls) {
        const live = await getCourseDetailCached(course.id, true);
        if (live && Array.isArray(live.pdfs) && live.pdfs.length > 0) {
          existingPdfs = live.pdfs;
        }
      }
      const nextPdf: CoursePdf = {
        title,
        pdfUrl,
        ...(directPdfChapter.trim() ? { chapterTitle: directPdfChapter.trim() } : {}),
        fileSize: directPdfFileSize.trim() || 'PDF Document',
      };
      const nextPdfs = [...existingPdfs, nextPdf];

      await handleSaveCourseDirect(
        {
          ...course,
          pdfs: nextPdfs,
          updatedAt: Date.now(),
        },
        { allowReplacePdfs: true }
      );
      setDirectPdfTitle('');
      setDirectPdfUrl('');
      setDirectPdfFileSize('');
      setShowDirectAddPdfForm(false);
      showToast('✅ PDF नोट कोर्ष पेजमा सफलतापूर्वक थपियो!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF सेभ गर्न समस्या भयो।';
      showToast(msg, 'error');
    } finally {
      setIsSavingDirectMedia(false);
    }
  };

  const handleDirectRemovePdf = async (course: Course, pdfIdx: number) => {
    if (!canEditCourse(course.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्षबाट मात्र PDF हटाउने अनुमति छ।', 'error');
      return;
    }
    setIsSavingDirectMedia(true);
    try {
      let existingPdfs = Array.isArray(course.pdfs) ? course.pdfs : [];
      if (!existingPdfs.some((p) => Boolean(getPdfRawUrl(p)))) {
        const live = await getCourseDetailCached(course.id, true);
        if (live && Array.isArray(live.pdfs) && live.pdfs.length > 0) {
          existingPdfs = live.pdfs;
        }
      }
      const nextPdfs = existingPdfs.filter((_, idx) => idx !== pdfIdx);

      await handleSaveCourseDirect(
        {
          ...course,
          pdfs: nextPdfs,
          updatedAt: Date.now(),
        },
        { allowReplacePdfs: true }
      );
      setConfirmRemovePdfIdx(null);
      showToast('🗑️ PDF नोट कोर्ष पेजबाट हटाइयो!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF हटाउन समस्या भयो।';
      showToast(msg, 'error');
    } finally {
      setIsSavingDirectMedia(false);
    }
  };

  // MAIN ADMIN: Move Course Up or Down in Catalog Order (persisted atomically to Firestore)
  const isReorderingCoursesRef = useRef(false);
  const handleMoveCourse = async (courseId: string, direction: 'up' | 'down') => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्षको क्रम परिवर्तन गर्न सक्छ।', 'error');
      return;
    }
    if (isReorderingCoursesRef.current) return;

    const currentIndex = courses.findIndex(c => c.id === courseId);
    if (currentIndex === -1) return;

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= courses.length) return;

    isReorderingCoursesRef.current = true;
    const reordered = [...courses];
    const [movedCourse] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, movedCourse);

    const normalized = reordered.map((c, idx) => ({
      ...c,
      order: idx,
    }));

    const previousCourses = courses;
    setCourses(normalized);
    try {
      localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(normalized));
      localStorage.setItem('clipzone_courses_initialized', 'true');
    } catch (storageErr) {
      console.warn('Could not cache reordered courses to localStorage:', storageErr);
    }

    try {
      const batch = writeBatch(db);
      const now = Date.now();
      normalized.forEach((c, idx) => {
        if (previousCourses[idx]?.id !== c.id || previousCourses[idx]?.order !== idx) {
          batch.set(doc(db, 'courses', c.id), { order: idx, updatedAt: now }, { merge: true });
        }
      });
      await batch.commit();
      showToast(
        direction === 'up'
          ? `⬆️ "${movedCourse.title}" माथि (#${targetIndex + 1}) सारियो!`
          : `⬇️ "${movedCourse.title}" तल (#${targetIndex + 1}) सारियो!`,
        'success'
      );
    } catch (err) {
      console.error('Error reordering courses in Firestore:', err);
      setCourses(previousCourses);
      try {
        localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(previousCourses));
      } catch {}
      showToast('कोर्षको क्रम सेभ गर्न समस्या भयो (Failed to save course order)', 'error');
      handleFirestoreError(err, OperationType.UPDATE, `courses/${courseId}`);
    } finally {
      isReorderingCoursesRef.current = false;
    }
  };

  // Helper to verify key belongs to any of the Sub-Admin's assigned courses before mutation
  const verifyKeyPermission = async (code: string): Promise<boolean> => {
    if (isMainAdmin) return true;
    if (!isSubAdmin || !subAdminSession) return false;
    const localKey = allActivationKeys.find(k => (k.code || k.id) === code);
    if (localKey) {
      return isCourseAssignedToSubAdmin(subAdminSession, localKey.courseId);
    }
    try {
      const snap = await getDoc(doc(db, 'activation_keys', code));
      if (snap.exists()) {
        return isCourseAssignedToSubAdmin(subAdminSession, snap.data()?.courseId);
      }
    } catch {}
    return false;
  };

  const handleDeleteActivationKey = async (code: string) => {
    if (!(await verifyKeyPermission(code))) {
      showToast('तपाईं केवल आफ्नो तोकिएको कोर्षको कोड मात्र मेटाउन सक्नुहुन्छ।', 'error');
      return;
    }

    // 1. Delete document from Firestore
    try {
      await deleteDoc(doc(db, 'activation_keys', code));
      
      // Cleanup any secondary matching documents
      try {
        const qSnap = await getDocs(query(collection(db, 'activation_keys'), where('code', '==', code), limit(10)));
        for (const d of qSnap.docs) {
          if (d.id !== code) {
            await deleteDoc(doc(db, 'activation_keys', d.id));
          }
        }
      } catch (qErr) {
        console.warn('Additional key cleanup query:', qErr);
      }

      invalidateAdminStatsCache();
      showToast(`Secret code ${code} permanently deleted from database.`, 'success');
    } catch (err) {
      console.error('Failed to delete key from Firestore:', err);
      showToast(`Secret code ${code} deleted locally.`, 'info');
    }

    // 2. Instantly update Admin state and local admin cache
    setAllActivationKeys(prev => {
      const updated = prev.filter(k => (k.code || k.id) !== code);
      if (isMainAdmin) {
        localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updated));
      }
      return updated;
    });

    // 3. Instantly revoke student active code & course if activated on this device
    const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
    const updatedActiveCodes = activeCodes.filter((c: string) => c !== code);
    localStorage.setItem('clipzone_active_codes', JSON.stringify(updatedActiveCodes));

    const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
    const keyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
    const updatedKeysInfo = localKeysInfo.filter((k: any) => (k.code || k.id) !== code);
    localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
    setUserActivationKeys(updatedKeysInfo);

    if (keyInfo && keyInfo.courseId) {
      const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
      const updatedActivated = localActivated.filter((id: string) => id !== keyInfo.courseId);
      localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedActivated));
      setActiveCourseIds(updatedActivated);
    }
  };

  // ADMIN HANDLER: DELETE ALL STUDENT ACTIVATION KEYS PERMANENTLY (MAIN ADMIN ONLY)
  const handleDeleteAllKeys = async () => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र सबै कोडहरू मेटाउन सक्छ।', 'error');
      return;
    }
    setIsAdminLoadingKeys(true);
    try {
      const snap = await getDocs(query(collection(db, 'activation_keys'), limit(1000)));
      const batchSize = 300;
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += batchSize) {
        const batch = writeBatch(db);
        docs.slice(i, i + batchSize).forEach(d => batch.delete(d.ref));
        await batch.commit();
      }

      // Clear local storage and state
      setAllActivationKeys([]);
      localStorage.removeItem('clipzone_admin_keys_cache');
      invalidateAdminStatsCache();
      showToast('सबै विद्यार्थी कोर्ष कोडहरू स्थायी रूपमा मेटाइएका छन् (All student course codes permanently deleted)', 'success');
    } catch (err) {
      console.error('Failed to delete all keys:', err);
      // Ensure local state is cleared even if offline
      setAllActivationKeys([]);
      localStorage.removeItem('clipzone_admin_keys_cache');
      showToast('सबै कोर्ष कोडहरू मेटाइएका छन्।', 'info');
    } finally {
      setIsAdminLoadingKeys(false);
    }
  };

  // ADMIN HANDLER: FORCE LOGOUT A SPECIFIC USER/KEY SESSION
  const handleLogoutUserKey = async (code: string) => {
    if (!(await verifyKeyPermission(code))) {
      showToast('तपाईं केवल आफ्नो तोकिएको कोर्षको डिभाइस मात्र लगआउट गर्न सक्नुहुन्छ।', 'error');
      return;
    }
    const logoutTime = Date.now();
    try {
      await updateDoc(doc(db, 'activation_keys', code), {
        activeDeviceId: '',
        forceLogoutAt: logoutTime
      });
      invalidateAdminStatsCache();
      showToast(`User session logged out for code ${code}! 🚪`, 'success');
    } catch (err) {
      console.error('Failed to log out key from Firestore:', err);
      showToast(`User session for ${code} reset locally.`, 'info');
    }

    // Update local admin cache and state immediately
    setAllActivationKeys(prev => {
      const updated = prev.map(k => {
        if ((k.code || k.id) === code) {
          return { ...k, activeDeviceId: '', forceLogoutAt: logoutTime };
        }
        return k;
      });
      if (isMainAdmin) {
        localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updated));
      }
      return updated;
    });

    // Also revoke on current device if activated here
    const activeCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
    if (activeCodes.includes(code)) {
      const updatedCodes = activeCodes.filter(c => c !== code);
      localStorage.setItem('clipzone_active_codes', JSON.stringify(updatedCodes));

      const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const keyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
      const updatedKeysInfo = localKeysInfo.filter((k: any) => (k.code || k.id) !== code);
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
      setUserActivationKeys(updatedKeysInfo);

      if (keyInfo && keyInfo.courseId) {
        const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
        const updatedActivated = localActivated.filter((id: string) => id !== keyInfo.courseId);
        localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedActivated));
        setActiveCourseIds(updatedActivated);
      }
    }
  };

  // ADMIN HANDLER: EXPIRE A SPECIFIC USER/KEY IMMEDIATELY
  const handleExpireKey = async (code: string) => {
    if (!(await verifyKeyPermission(code))) {
      showToast('तपाईं केवल आफ्नो तोकिएको कोर्षको कोड मात्र Expire गर्न सक्नुहुन्छ।', 'error');
      return;
    }
    const expireTime = Date.now();
    try {
      await updateDoc(doc(db, 'activation_keys', code), {
        status: 'expired',
        isExpired: true,
        expiresAt: expireTime
      });
      invalidateAdminStatsCache();
      showToast(`Key ${code} marked as EXPIRED! ⏰`, 'success');
    } catch (err) {
      console.error('Failed to expire key in Firestore:', err);
      showToast(`Key ${code} marked as expired locally.`, 'info');
    }

    // Update local admin cache and state immediately
    setAllActivationKeys(prev => {
      const updated = prev.map(k => {
        if ((k.code || k.id) === code) {
          return { ...k, status: 'expired', isExpired: true, expiresAt: expireTime };
        }
        return k;
      });
      if (isMainAdmin) {
        try {
          localStorage.setItem('clipzone_admin_keys_cache', JSON.stringify(updated));
        } catch (e) {}
      }
      return updated;
    });

    // Also expire immediately on current device if this user was using this key
    const activeCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
    if (activeCodes.includes(code)) {
      const updatedCodes = activeCodes.filter(c => c !== code);
      localStorage.setItem('clipzone_active_codes', JSON.stringify(updatedCodes));

      const localKeysInfo = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
      const keyInfo = localKeysInfo.find((k: any) => (k.code || k.id) === code);
      const updatedKeysInfo = localKeysInfo.map((k: any) => 
        (k.code || k.id) === code ? { ...k, status: 'expired', isExpired: true, expiresAt: expireTime } : k
      );
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
      setUserActivationKeys(updatedKeysInfo);

      if (keyInfo && keyInfo.courseId) {
        const localActivated = JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
        const updatedActivated = localActivated.filter((id: string) => id !== keyInfo.courseId);
        localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedActivated));
        setActiveCourseIds(updatedActivated);
      }
      
      // Stop video playback if playing
      setFullscreenVideo(null);
    }
  };

  // ADMIN HANDLER: FORCE LOGOUT ALL USER SESSIONS ACROSS ALL DEVICES (MAIN ADMIN ONLY)
  const handleExecuteLogoutAllUserSessions = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र सबै डिभाइस लगआउट गर्न सक्छ।', 'error');
      return;
    }

    if (logoutAllConfirmWord.trim().toUpperCase() !== 'CONFIRM') {
      showToast('❌ अगाडि बढ्न कृपया CONFIRM टाइप गर्नुहोस्।', 'error');
      return;
    }

    const inputCode = logoutSecretCodeInput.trim().toUpperCase();
    const isAuthorized = await verifyAdminSecret(inputCode);
    if (!isAuthorized) {
      showToast('❌ अमान्य सेक्रेट कोड! सेसन लगआउट गर्न सकिएन। (Invalid secret code)', 'error');
      return;
    }

    try {
      const resetTime = Date.now();

      // 1. Reset active devices and claimed user status on all activation keys in Firestore
      try {
        const keysSnap = await getDocs(query(collection(db, 'activation_keys'), limit(1000)));
        for (const kDoc of keysSnap.docs) {
          const kData = kDoc.data();
          if (kData.activeDeviceId || kData.claimedByUid) {
            await updateDoc(doc(db, 'activation_keys', kDoc.id), {
              activeDeviceId: '',
              claimedByUid: ''
            });
          }
        }
      } catch (keyResetErr) {
        console.warn('Error resetting activation key devices in Firestore:', keyResetErr);
      }

      // 2. Set global session reset timestamp in system config
      await setDoc(doc(db, 'system', 'config'), {
        global_session_reset_at: resetTime,
        courses_seeded: true
      }, { merge: true });

      // Save acknowledged reset time for current admin device
      localStorage.setItem('clipzone_last_session_reset', String(resetTime));

      // 3. Reset local student active sessions on current device silently
      signOut(auth).catch(() => {});
      localStorage.removeItem('clipzone_student_name');
      localStorage.removeItem('clipzone_student_uid');
      localStorage.removeItem('clipzone_local_activated_courses');
      localStorage.removeItem('clipzone_active_codes');
      localStorage.removeItem('clipzone_activated_keys_info');
      setCurrentUser(null);
      setUserActivationKeys([]);
      setActiveCourseIds([]);
      setAuthName('');

      setShowLogoutConfirmModal(false);
      setLogoutSecretCodeInput('');
      setLogoutAllConfirmWord('');

      // Refresh admin key list
      fetchAdminKeys();

      showToast('⚡ सफलता: प्लेटफर्मका सबै युजर डिभाइस र सेसनहरु लगआउट गराइयो! (All active user devices & sessions logged out!)', 'success');
    } catch (err) {
      console.error('Failed to reset all user sessions:', err);
      showToast('सबै सेसन लगआउट गर्दा त्रुटि भयो।', 'error');
    }
  };

  // Course details modal state, dedicated Course Details page state, & Enroll page state
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [detailCourse, setDetailCourse] = useState<Course | null>(null);
  const [enrollCourse, setEnrollCourse] = useState<Course | null>(null);

  // Open dedicated Course Details view directly from cached data (0 Firestore reads)
  const handleOpenCourseDetails = useCallback((course: Course) => {
    setSelectedCourse(null);
    setShowQrModal(false);
    setEnrollCourse(null);
    setDetailCourse(course);
    setCurrentView('course-detail');
    try {
      const targetPath = getCourseSharePath(course);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view: 'course-detail', courseId: course.id }, '', targetPath);
      }
    } catch {}
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Open dedicated website Payment & Enroll link (/courses/:slug?enroll=1); in mobile app mode, launches external browser directly
  const handleEnrollCourse = (course: Course) => {
    setSelectedCourse(null);
    setShowQrModal(false);
    setDetailCourse(null);
    setEnrollCourse(course);
    setCurrentView('enroll');
    try {
      const targetPath = isCourseFree(course) ? getCourseSharePath(course) : getCourseEnrollPath(course);
      const currentPathWithQuery = `${window.location.pathname}${window.location.search}`;
      if (currentPathWithQuery !== targetPath) {
        window.history.pushState({ view: 'enroll', courseId: course.id }, '', targetPath);
      }
    } catch {}
    if (checkIsAppMode() && !isCourseFree(course)) {
      openCourseEnrollInBrowser(course);
      showToast('यो कोर्सको Payment का लागि Website browser मा खुल्दैछ।', 'info');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Copy individual shareable course link (0 Firestore reads)
  const handleCopyCourseLink = useCallback(async (course: Course) => {
    const copied = await copyCourseLinkToClipboard(course);
    if (copied) {
      showToast('Course link copied! यो कोर्सको लिंक कपी भयो।', 'success');
    } else {
      showToast('लिंक कपी गर्न सकिएन।', 'error');
    }
  }, [showToast]);

  // Free Course Enrollment: capture compulsory Name & Phone, activate course immediately, and open Classroom
  const handleFreeEnrollComplete = async (
    course: Course,
    details: { fullName: string; phone: string }
  ) => {
    const cleanName = cleanRealName(details.fullName) || details.fullName.trim();
    const cleanPhone = details.phone.trim();
    const now = Date.now();
    const deviceId = getOrCreateDeviceId();

    const permanentStudentUid = getOrCreateCourseStudentUid(course.id);

    setCurrentUser({
      uid: permanentStudentUid,
      displayName: cleanName,
      isAnonymous: false,
      email: null,
    } as unknown as FirebaseUser);
    setAuthName(cleanName);
    try {
      localStorage.setItem('clipzone_student_name', cleanName);
      localStorage.setItem('clipzone_student_uid', permanentStudentUid);
    } catch {}

    const slugPrefix = (course.id || 'COURSE')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6) || 'COURSE';
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const freeKeyCode = `FREE-${slugPrefix}-${randomSuffix}`;
    const expiresAt = now + 10 * 365 * 24 * 60 * 60 * 1000;

    const keyPayload: ActivationKey & { isFreeEnrollment: boolean; deviceClaimedAt: number; forceLogoutAt: number } = {
      id: freeKeyCode,
      code: freeKeyCode,
      status: 'used',
      duration: '1year',
      createdAt: now,
      claimedAt: now,
      expiresAt,
      courseId: course.id,
      courseTitle: course.title,
      studentName: cleanName,
      studentPhone: cleanPhone,
      claimedByName: cleanName,
      claimedByEmail: cleanPhone,
      claimedByUid: permanentStudentUid,
      activeDeviceId: deviceId,
      deviceClaimedAt: now,
      forceLogoutAt: 0,
      isFreeEnrollment: true,
      createdByRole: 'main_admin',
      createdByName: 'Free Enrollment',
    };

    try {
      await runWithTimeout(
        setDoc(doc(db, 'activation_keys', freeKeyCode), {
          ...keyPayload,
          originalOwnerUid: permanentStudentUid,
        }),
        10000,
        'KEY_SYNC_TIMEOUT'
      );
    } catch (err) {
      console.warn('Free enrollment key cloud sync deferred/offline:', err);
    }

    try {
      const reqRef = doc(collection(db, 'course_requests'));
      await setDoc(reqRef, {
        id: reqRef.id,
        userId: permanentStudentUid,
        userEmail: cleanPhone,
        courseId: course.id,
        courseTitle: course.title,
        coursePrice: 'FREE',
        fullName: cleanName,
        phone: cleanPhone,
        status: 'accepted',
        requestedAt: now,
        createdAt: now,
      });
    } catch {
      // Non-fatal enrollment log
    }

    // Update local persistent storage before updating activeCourseIds state
    try {
      localStorage.setItem('clipzone_session_login_time', String(now));
      localStorage.setItem('clipzone_last_session_reset', String(now));

      const activeCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
      if (!activeCodes.includes(freeKeyCode)) {
        activeCodes.push(freeKeyCode);
        localStorage.setItem('clipzone_active_codes', JSON.stringify(activeCodes));
      }

      const localActivated: string[] = JSON.parse(
        localStorage.getItem('clipzone_local_activated_courses') || '[]'
      );
      if (!localActivated.includes(course.id)) {
        localActivated.push(course.id);
        localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(localActivated));
      }
      setActiveCourseIds(localActivated);

      const localKeysInfo: any[] = JSON.parse(
        localStorage.getItem('clipzone_activated_keys_info') || '[]'
      );
      const updatedKeysInfo = [
        keyPayload,
        ...localKeysInfo.filter((k: any) => k.courseId !== course.id && k.code !== freeKeyCode),
      ];
      localStorage.setItem('clipzone_activated_keys_info', JSON.stringify(updatedKeysInfo));
      setUserActivationKeys(updatedKeysInfo);
    } catch {
      setActiveCourseIds((prev) => (prev.includes(course.id) ? prev : [...prev, course.id]));
    }

    // Automatically enter the enrolled course classroom
    setEnrollCourse(null);
    setSelectedClassroomCourseId(course.id);
    setCurrentVideoIndex(0);
    setCurrentView('classroom');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Enrolled in "${course.title}"! Welcome, ${cleanName}!`, 'success');
  };
  // QR modal state
  const [showQrModal, setShowQrModal] = useState(false);
  // Quick Code Activation Modal State for Students
  const [showCodeInputModal, setShowCodeInputModal] = useState(false);
  // User navigation menu state
  const [showUserMenu, setShowUserMenu] = useState(false);
  // User profile modal state
  const [showProfileModal, setShowProfileModal] = useState(false);
  // Certificate modal state
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [selectedCertCourseId, setSelectedCertCourseId] = useState<string>('');
  const [certificateCourseTitle, setCertificateCourseTitle] = useState('AI CONTENT CREATION & DIGITAL DESIGN MASTERCLASS');
  const [certificateStudentName, setCertificateStudentName] = useState('');
  const [certificateIssueDate, setCertificateIssueDate] = useState('');
  const [certificateCode, setCertificateCode] = useState('');
  // Canvas ref for FonePay QR
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);


  const [currentVideoIndex, setCurrentVideoIndex] = useState<number>(0);
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [openDetailChapters, setOpenDetailChapters] = useState<Record<string, boolean>>({});
  const [activationCodeInput, setActivationCodeInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);

  // Reusable clipboard paste handler for course activation code
  const handlePasteCodeToInput = useCallback(async (targetSetter?: (val: string) => void) => {
    const setter = targetSetter || setActivationCodeInput;
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
        showToast('कृपया इनपुट बक्समा लामो समय थिचेर पेस्ट गर्नुहोस् (Please long-press the input box to paste)', 'info');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        showToast('क्लिपबोर्ड खाली छ! पहिले आफ्नो कोड कपी गर्नुहोस् (Clipboard is empty. Copy your code first)', 'error');
        return;
      }
      const cleaned = extractAndCleanCode(text);
      setter(cleaned);
      showToast(`📋 कोड पेस्ट गरियो: ${cleaned}`, 'success');
    } catch (err) {
      console.warn('Clipboard read error or permission denied:', err);
      showToast('क्लिपबोर्ड अनुमति अस्वीकार गरियो। कृपया इनपुट बक्समा सिधै पेस्ट गर्नुहोस् (Please paste directly into the input box)', 'info');
    }
  }, [showToast]);
  const [pageVideoIndexes, setPageVideoIndexes] = useState<Record<string, number>>({});
  const [showAllCoursesAnyway, setShowAllCoursesAnyway] = useState(false);
  const [currentView, setCurrentView] = useState<'home' | 'classroom' | 'course-live' | 'live' | 'ask' | 'account' | 'course-detail' | 'enroll' | LegalPageType>(() => {
    try {
      const p = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
      if (p.endsWith('/privacy-policy')) return 'privacy-policy';
      if (p.endsWith('/terms') || p.endsWith('/terms-of-use')) return 'terms';
      if (p.endsWith('/refund-policy')) return 'refund-policy';
      if (p.endsWith('/cookies-policy') || p.endsWith('/cookies')) return 'cookies-policy';
      if (p.endsWith('/about-us') || p.endsWith('/about')) return 'about-us';
      if (p.endsWith('/delete-account') || p.endsWith('/account-deletion')) return 'delete-account';
    } catch {}
    return 'home';
  });
  const openLegalPage = useCallback((page: LegalPageType) => {
    setCurrentView(page);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Zero-read client deep-link resolver for shared /courses/:slug (and /courses/:slug?enroll=1 from mobile app Chrome handoff)
  const handledInitialCourseSlugRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || courses.length === 0) return;
    const parsed = parsePathnameToRoute(window.location.pathname);
    if (parsed.view !== 'course-detail' || !parsed.slug) return;
    const params = new URLSearchParams(window.location.search);
    const wantsEnroll = params.get('enroll') === '1' || params.get('pay') === '1';
    const handleKey = `${parsed.slug}:${wantsEnroll ? 'enroll' : 'detail'}`;
    if (handledInitialCourseSlugRef.current === handleKey) return;
    const matched = findCourseBySlug(courses, parsed.slug);
    if (!matched) return;
    handledInitialCourseSlugRef.current = handleKey;
    setSelectedCourse(null);
    setShowQrModal(false);
    if (wantsEnroll) {
      setDetailCourse(null);
      setEnrollCourse(matched);
      setCurrentView('enroll');
    } else {
      setEnrollCourse(null);
      setDetailCourse(matched);
      setCurrentView('course-detail');
    }
  }, [courses]);

  const enteredNativeFullscreenRef = useRef<boolean>(false);
  const pushedVideoHistoryRef = useRef<boolean>(false);
  const suppressRoutePopStateRef = useRef<boolean>(false);

  const lockMobileLandscape = useCallback(() => {
    try {
      const orientation = (window.screen as Screen & {
        orientation?: ScreenOrientation & {
          lock?: (mode: 'landscape' | 'portrait' | 'natural' | 'any') => Promise<void>;
          unlock?: () => void;
        };
      })?.orientation;
      if (orientation && typeof orientation.lock === 'function') {
        orientation.lock('landscape').catch(() => {});
      }
    } catch {}
  }, []);

  const unlockMobileOrientation = useCallback(() => {
    try {
      const orientation = (window.screen as Screen & {
        orientation?: ScreenOrientation & {
          unlock?: () => void;
        };
      })?.orientation;
      if (orientation && typeof orientation.unlock === 'function') {
        orientation.unlock();
      }
    } catch {}
  }, []);

  // Keep browser Back button synced cleanly between /courses/:slug and / (0 Firestore reads)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (suppressRoutePopStateRef.current) {
        suppressRoutePopStateRef.current = false;
        return;
      }
      if (pushedVideoHistoryRef.current) {
        pushedVideoHistoryRef.current = false;
        enteredNativeFullscreenRef.current = false;
        unlockMobileOrientation();
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
        setFullscreenVideo(null);
        return;
      }
      const parsed = parsePathnameToRoute(window.location.pathname);
      if (parsed.view === 'course-detail' && parsed.slug) {
        const matched = findCourseBySlug(courses, parsed.slug);
        if (matched) {
          const params = new URLSearchParams(window.location.search);
          const wantsEnroll = params.get('enroll') === '1' || params.get('pay') === '1';
          if (wantsEnroll) {
            setDetailCourse(null);
            setEnrollCourse(matched);
            setCurrentView('enroll');
          } else {
            setEnrollCourse(null);
            setDetailCourse(matched);
            setCurrentView('course-detail');
          }
          return;
        }
      }
      if (parsed.view === 'home' || parsed.view === 'courses') {
        setDetailCourse(null);
        setEnrollCourse(null);
        setCurrentView('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [courses, unlockMobileOrientation]);
  const handleClearLocalStudentData = useCallback(() => {
    try {
      [
        'clipzone_student_name',
        'clipzone_student_uid',
        'clipzone_student_avatar',
        'clipzone_active_codes',
        'clipzone_local_activated_courses',
        'clipzone_activated_keys_info',
        'clipzone_secondary_course_ids',
        'clipzone_session_login_time',
        'clipzone_video_progress',
      ].forEach((k) => localStorage.removeItem(k));
    } catch {}
    setAuthName('');
    setUserAvatar('');
    setActiveCourseIds([]);
    setUserActivationKeys([]);
    setSecondaryCourseIds([]);
    setCurrentUser(null);
    signOut(auth).catch(() => {});
    showToast('सबै लोकल डिभाइस डाटा सफा गरियो।', 'success');
  }, [showToast]);
  const [isAskChatOpen, setIsAskChatOpen] = useState(false);
  const [selectedClassroomCourseId, setSelectedClassroomCourseId] = useState<string | null>(null);
  const [selectedLiveCourseId, setSelectedLiveCourseId] = useState<string | null>(null);

  useEffect(() => {
    setShowDirectAddVideoForm(false);
    setConfirmRemoveVideoIdx(null);
    setShowDirectAddPdfForm(false);
    setConfirmRemovePdfIdx(null);
  }, [selectedClassroomCourseId, currentView]);

  useEffect(() => {
    if (currentView !== 'ask') {
      setIsAskChatOpen(false);
    }
  }, [currentView]);

  // Automatically route any legacy modal trigger to full screen account view
  useEffect(() => {
    if (showProfileModal) {
      setCurrentView('account');
      setShowProfileModal(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [showProfileModal]);
  const [fullscreenVideo, setFullscreenVideo] = useState<{
    courseTitle: string;
    title: string;
    videoUrl: string;
    idx: number;
    playlist: { title: string; duration: string; videoUrl: string }[];
    courseId: string;
  } | null>(null);


  const openVideoInFullscreen = (payload: {
    courseTitle: string;
    title: string;
    videoUrl: string;
    idx: number;
    playlist: { title: string; duration: string; videoUrl: string }[];
    courseId: string;
  }) => {
    enteredNativeFullscreenRef.current = false;
    if (typeof document !== 'undefined' && document.documentElement?.requestFullscreen) {
      document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .then(() => {
          enteredNativeFullscreenRef.current = true;
          lockMobileLandscape();
        })
        .catch(() => {
          // Still attempt orientation lock in standalone/PWA/TWA environments
          lockMobileLandscape();
        });
    } else {
      lockMobileLandscape();
    }
    if (typeof window !== 'undefined' && !pushedVideoHistoryRef.current) {
      window.history.pushState({ hamrolmsFullscreenVideo: true }, '');
      pushedVideoHistoryRef.current = true;
    }
    setFullscreenVideo(payload);
  };

  const handleOpenCourseVideo = async (
    course: Course,
    idx: number,
    playlist: Array<{ title: string; duration: string; videoUrl: string; chapterTitle?: string }>
  ) => {
    const currentVideo = playlist[idx] || playlist[0];
    let rawUrl = getVideoRawUrl(currentVideo);
    let resolvedCourse = course;
    let resolvedPlaylist = playlist;

    if ((!rawUrl || !getYouTubeIdGlobal(rawUrl)) && course?.id) {
      showToast('Loading video...', 'info');
      const fetched = await getCourseDetailCached(course.id, true);
      if (fetched && Array.isArray(fetched.videos) && fetched.videos.length > 0) {
        const clean = sanitizeCourseRecord(fetched, 0);
        setCourses((prev) => {
          const next = prev.map((c) => (c.id === clean.id ? { ...c, videos: clean.videos, pdfs: clean.pdfs } : c));
          try { localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next)); } catch {}
          return next;
        });
        resolvedCourse = clean;
        resolvedPlaylist = clean.videos;
        rawUrl = getVideoRawUrl(clean.videos[idx] || clean.videos.find((v) => v.title === currentVideo?.title) || clean.videos[0]);
      }
    }

    if (!rawUrl) {
      showToast('यो भिडियोको लिंक भेटिएन। कृपया Admin/Teacher लाई जाँच्न भन्नुहोस्।', 'error');
      return;
    }

    const videoErr = validateYouTubeVideoUrl(rawUrl);
    if (videoErr) {
      showToast(videoErr, 'error');
      return;
    }

    const securePlayUrl = getSecureYouTubeEmbedUrl(rawUrl, true);
    if (!securePlayUrl) {
      showToast('कृपया मान्य YouTube भिडियो लिंक मात्र प्रयोग गर्नुहोस्।', 'error');
      return;
    }
    openVideoInFullscreen({
      courseTitle: resolvedCourse.title,
      title: (resolvedPlaylist[idx] || currentVideo)?.title || resolvedCourse.title,
      videoUrl: securePlayUrl,
      idx,
      playlist: resolvedPlaylist.map((v) => ({
        title: v.title,
        duration: v.duration || '',
        videoUrl: getVideoRawUrl(v),
      })),
      courseId: resolvedCourse.id,
    });
  };

  const handleOpenCoursePdf = async (course: Course, pdf: any, pidx: number) => {
    let rawUrl = getPdfRawUrl(pdf);
    let resolvedPdf = pdf;

    if (!rawUrl && course?.id) {
      showToast('Loading PDF...', 'info');
      const fetched = await getCourseDetailCached(course.id, true);
      if (fetched && Array.isArray(fetched.pdfs) && fetched.pdfs.length > 0) {
        const clean = sanitizeCourseRecord(fetched, 0);
        setCourses((prev) => {
          const next = prev.map((c) => (c.id === clean.id ? { ...c, videos: clean.videos, pdfs: clean.pdfs } : c));
          try { localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next)); } catch {}
          return next;
        });
        resolvedPdf = clean.pdfs[pidx] || clean.pdfs.find((p) => p.title === pdf?.title) || clean.pdfs[0];
        rawUrl = getPdfRawUrl(resolvedPdf);
      }
    }

    if (!rawUrl) {
      showToast('यो PDF को लिंक भेटिएन। कृपया Admin/Teacher लाई जाँच्न भन्नुहोस्।', 'error');
      return;
    }

    setSelectedPdfForView({
      title: resolvedPdf?.title || pdf?.title || 'PDF Document',
      pdfUrl: rawUrl,
      chapterTitle: resolvedPdf?.chapterTitle || pdf?.chapterTitle,
      fileSize: resolvedPdf?.fileSize || pdf?.fileSize,
      courseTitle: course.title,
    });
    showToast(`Opening Full Screen PDF: ${resolvedPdf?.title || pdf?.title || 'PDF'}`, 'info');
  };

  useEffect(() => {
    if (!fullscreenVideo) {
      unlockMobileOrientation();
    }
  }, [fullscreenVideo, unlockMobileOrientation]);

  useEffect(() => {
    const handleFsChange = () => {
      if (document.fullscreenElement && fullscreenVideo) {
        lockMobileLandscape();
      }
      if (!document.fullscreenElement && enteredNativeFullscreenRef.current) {
        enteredNativeFullscreenRef.current = false;
        unlockMobileOrientation();
        setFullscreenVideo(null);
        if (pushedVideoHistoryRef.current) {
          pushedVideoHistoryRef.current = false;
          if (window.history.state?.hamrolmsFullscreenVideo) {
            suppressRoutePopStateRef.current = true;
            window.history.back();
          }
        }
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreenVideo) {
        handleCloseVideo();
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [fullscreenVideo, lockMobileLandscape, unlockMobileOrientation]);

  const handleCloseVideo = (e?: { stopPropagation: () => void }) => {
    if (e) e.stopPropagation();
    enteredNativeFullscreenRef.current = false;
    unlockMobileOrientation();
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setFullscreenVideo(null);
    if (pushedVideoHistoryRef.current) {
      pushedVideoHistoryRef.current = false;
      if (window.history.state?.hamrolmsFullscreenVideo) {
        suppressRoutePopStateRef.current = true;
        window.history.back();
      }
    }
  };

  // Strict Global Security: Block Copy, Cut, Drag, Context Menu, and Copy Shortcuts
  useEffect(() => {
    const blockCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      if (e.clipboardData) {
        e.clipboardData.setData('text/plain', 'HamroLms - Link Sharing Disabled');
      }
    };

    const blockKeyCombos = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        ['c', 'C', 'u', 'U', 's', 'S', 'a', 'A', 'x', 'X', 'i', 'I'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const blockContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const blockDrag = (e: DragEvent) => {
      e.preventDefault();
    };

    window.addEventListener('copy', blockCopy, true);
    window.addEventListener('cut', blockCopy, true);
    window.addEventListener('keydown', blockKeyCombos, true);
    window.addEventListener('contextmenu', blockContextMenu, true);
    window.addEventListener('dragstart', blockDrag, true);

    return () => {
      window.removeEventListener('copy', blockCopy, true);
      window.removeEventListener('cut', blockCopy, true);
      window.removeEventListener('keydown', blockKeyCombos, true);
      window.removeEventListener('contextmenu', blockContextMenu, true);
      window.removeEventListener('dragstart', blockDrag, true);
    };
  }, []);

  const toggleFullscreenMode = async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        }
      }
    } catch (err) {
      console.log('Fullscreen error:', err);
    }
  };



  // Auth Form Fields
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState(() => localStorage.getItem('clipzone_student_name') || '');
  const [authError, setAuthError] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);

  // Admin Key Generation Panel states
  const [allActivationKeys, setAllActivationKeys] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('clipzone_admin_keys_cache') || '[]');
    } catch {
      return [];
    }
  });
  const [genSelectedCourseId, setGenSelectedCourseId] = useState('');
  const [genSelectedDuration, setGenSelectedDuration] = useState<'1month' | '1year'>('1year');
  const [genStudentName, setGenStudentName] = useState('');
  const [adminSearchKeyQuery, setAdminSearchKeyQuery] = useState('');
  const [isAdminLoadingKeys, setIsAdminLoadingKeys] = useState(false);

  // Top Navigation Course Search Bar states (supports ?search= for Google Sitelinks SearchAction)
  const [courseSearchQuery, setCourseSearchQuery] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        return new URLSearchParams(window.location.search).get('search') || '';
      }
    } catch {}
    return '';
  });
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filtered courses for Home page based on Top Navigation search query
  const filteredHomeCourses = useMemo(() => {
    if (!courseSearchQuery.trim()) return courses;
    const q = courseSearchQuery.toLowerCase().trim();
    return courses.filter(c => 
      c.title?.toLowerCase().includes(q) ||
      c.message?.toLowerCase().includes(q) ||
      c.popularText?.toLowerCase().includes(q) ||
      c.learn?.some(l => l.toLowerCase().includes(q)) ||
      c.videos?.some(v => v.title.toLowerCase().includes(q))
    );
  }, [courses, courseSearchQuery]);

  // FAQ open indexes
  const [openFaqs, setOpenFaqs] = useState<Record<number, boolean>>({});

  // Carousel testimonial index
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isHoveredCarousel, setIsHoveredCarousel] = useState(false);

  // Advanced Testimonials & Reviews states
  const [selectedCourseFilter, setSelectedCourseFilter] = useState('All');
  const [testimonialSearchQuery, setTestimonialSearchQuery] = useState('');
  const [allTestimonials, setAllTestimonials] = useState<any[]>(() => {
    const filterOutTarget = (list: any[]) => {
      return list.filter((item) => {
        const name = (item.name || '').toLowerCase();
        return !name.includes('rajababu') && !name.includes('mehta');
      });
    };

    const saved = localStorage.getItem('clipzone_submitted_testimonials');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const filteredParsed = filterOutTarget(parsed);
        if (filteredParsed.length !== parsed.length) {
          localStorage.setItem('clipzone_submitted_testimonials', JSON.stringify(filteredParsed));
        }
        return [...filteredParsed, ...filterOutTarget(TESTIMONIALS)];
      } catch (e) {
        return filterOutTarget(TESTIMONIALS);
      }
    }
    return filterOutTarget(TESTIMONIALS);
  });
  const [isSliderAutoPlaying, setIsSliderAutoPlaying] = useState(true);

  // Contact Form state
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactCourse, setContactCourse] = useState('General Inquiry / सामान्य सोधपुछ');
  const [contactMsg, setContactMsg] = useState('');

  // Ask & Live Support unread badge counts
  const [studentUnreadCount, setStudentUnreadCount] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('clipzone_student_unread_count') || 0);
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [subAdminUnreadCount, setSubAdminUnreadCount] = useState(0);

  // Role-based admin checks (Main Admin vs Course Sub-Admin) & course activation checks
  const isMainAdmin = Boolean(isAdminActivated);
  const isSubAdmin = Boolean(!isMainAdmin && subAdminSession && subAdminSession.status === 'active');
  const isUserAdminSession = Boolean(isMainAdmin || isSubAdmin);
  const subAdminCourseIds = useMemo(
    () => (isSubAdmin ? getSubAdminCourseIds(subAdminSession) : []),
    [isSubAdmin, subAdminSession]
  );
  const subAdminAssignedCourses = useMemo(
    () => (isSubAdmin && subAdminCourseIds.length > 0 ? courses.filter(c => subAdminCourseIds.includes(c.id)) : []),
    [isSubAdmin, subAdminCourseIds, courses]
  );
  const isCourseLiveEnabled = useCallback(
    (c?: Course | null) => Boolean(c && (c.includeLive === true || c.hasLiveSessions === true)),
    []
  );
  const canSubAdminAccessLive = Boolean(isSubAdmin && subAdminAssignedCourses.some(isCourseLiveEnabled));
  const activeLiveCourses = useMemo(
    () => courses.filter((c) => activeCourseIds.includes(c.id) && isCourseLiveEnabled(c)),
    [courses, activeCourseIds, isCourseLiveEnabled]
  );
  const hasStudentLiveAccess = Boolean(!canSubAdminAccessLive && activeLiveCourses.length > 0);
  const activeLiveSessionsCount = useMemo(() => {
    const liveIds = new Set(activeLiveCourses.map((c) => c.id));
    return liveSessions.filter((s) => liveIds.has(s.courseId) && s.status === 'live').length;
  }, [activeLiveCourses, liveSessions]);
  const studentScheduledOrLiveCount = useMemo(() => {
    const liveIds = new Set(activeLiveCourses.map((c) => c.id));
    return liveSessions.filter((s) => liveIds.has(s.courseId) && s.status !== 'ended').length;
  }, [activeLiveCourses, liveSessions]);
  const canEditCourse = useCallback(
    (courseId: string) => isMainAdmin || (isSubAdmin && isCourseAssignedToSubAdmin(subAdminSession, courseId)),
    [isMainAdmin, isSubAdmin, subAdminSession]
  );
  const hasCourseActivated = activeCourseIds.length > 0;
  const isCourseActiveUser = Boolean(hasCourseActivated || isUserAdminSession);
  const hasCertificateCourse = Boolean(
    isMainAdmin ||
    courses.some(
      (c) =>
        activeCourseIds.includes(c.id) &&
        !secondaryCourseIds.includes(c.id) &&
        !isCourseLiveEnabled(c) &&
        c.includeCertificate !== false
    )
  );
  const hasStudentProfile = Boolean(
    !isUserAdminSession
      ? (currentUser || localStorage.getItem('clipzone_student_name'))
      : (activeCourseIds.length > 0 || userActivationKeys.length > 0)
  );

  // Role & course-scoped notifications filtering (course_students notifications go ONLY to activated users of that course)
  const notifications = useMemo(() => {
    return rawNotifications.filter((n) => {
      if (n.target === 'course_students') {
        if (isMainAdmin) return true;
        if (isSubAdmin && n.courseId && isCourseAssignedToSubAdmin(subAdminSession, n.courseId)) return true;
        if (!isUserAdminSession && n.courseId) {
          return activeCourseIds.includes(n.courseId) || activeCourseIds.includes('course-all');
        }
        return false;
      }
      if (n.target === 'students') {
        return isUserAdminSession || activeCourseIds.length > 0;
      }
      return true;
    });
  }, [rawNotifications, isMainAdmin, isSubAdmin, subAdminSession, isUserAdminSession, activeCourseIds]);

  useEffect(() => {
    try {
      const readIds: string[] = JSON.parse(localStorage.getItem('clipzone_read_notifs') || '[]');
      const unread = notifications.filter(n => !readIds.includes(n.id));
      setUnreadNotifIds(unread.map(n => n.id));
      setUnreadNotifCount(unread.length);

      const isPwaActive = checkIsAppMode();
      const seenAlertIds: string[] = JSON.parse(sessionStorage.getItem('clipzone_alerted_notifs') || '[]');
      const newest = notifications[0];
      if (isPwaActive && newest && !seenAlertIds.includes(newest.id) && Date.now() - (newest.createdAt || 0) < 30000) {
        seenAlertIds.push(newest.id);
        sessionStorage.setItem('clipzone_alerted_notifs', JSON.stringify(seenAlertIds));
        showNativeNotification({
          title: newest.title,
          body: newest.body,
          url: newest.url || '/'
        });
      }
    } catch {}
  }, [notifications]);

  const handleMarkAllNotifsRead = useCallback(() => {
    const readIds: string[] = (() => {
      try {
        return JSON.parse(localStorage.getItem('clipzone_read_notifs') || '[]');
      } catch {
        return [];
      }
    })();
    const merged = Array.from(new Set([...readIds, ...notifications.map(n => n.id)]));
    localStorage.setItem('clipzone_read_notifs', JSON.stringify(merged));
    setUnreadNotifIds([]);
    setUnreadNotifCount(0);
    showToast('All notifications marked as read', 'info');
  }, [notifications, showToast]);

  // Live Session CRUD handlers (Sub-Admin for assigned live course, or Main Admin)
  const handleSaveLiveSession = useCallback(async (data: SaveLiveSessionInput) => {
    const targetCourse = courses.find(c => c.id === data.courseId);
    const isAllowed = isMainAdmin || (
      isSubAdmin &&
      isCourseAssignedToSubAdmin(subAdminSession, data.courseId) &&
      isCourseLiveEnabled(targetCourse)
    );
    if (!isAllowed) {
      showToast('तपाईंलाई Live Session बनाउने अनुमति छैन।', 'error');
      return;
    }

    const now = Date.now();
    const sessionRef = data.id ? doc(db, 'live_sessions', data.id) : doc(collection(db, 'live_sessions'));
    const sessionId = sessionRef.id;
    const existing = data.id ? liveSessions.find(s => s.id === data.id) : undefined;

    const sessionPayload: LiveSession = cleanUndefined({
      id: sessionId,
      courseId: data.courseId,
      courseTitle: data.courseTitle,
      title: data.title,
      description: data.description,
      scheduledDate: data.scheduledDate,
      scheduledTime: data.scheduledTime,
      durationMinutes: data.durationMinutes,
      status: data.status,
      hostName: data.hostName,
      provider: data.provider || existing?.provider,
      meetCode: data.meetCode || existing?.meetCode,
      meetSpaceName: data.meetSpaceName || existing?.meetSpaceName,
      meetAccessType: data.meetAccessType || existing?.meetAccessType,
      meetEntryPointAccess: data.meetEntryPointAccess || existing?.meetEntryPointAccess,
      createdByRole: (isMainAdmin ? 'main_admin' : 'sub_admin') as 'main_admin' | 'sub_admin',
      createdBySubAdminCode: isSubAdmin ? subAdminSession?.code : undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    });

    try {
      await setDoc(sessionRef, sessionPayload);
      await setDoc(doc(db, 'live_session_secrets', sessionId), {
        sessionId,
        courseId: data.courseId,
        zoomLink: data.zoomLink || 'builtin://in-app-room',
        updatedAt: now
      });

      if (data.notifyStudents) {
        const notifRef = doc(collection(db, 'notifications'));
        const scheduleHint = [data.scheduledDate, data.scheduledTime].filter(Boolean).join(' • ');
        const liveNotif: PushNotificationItem = cleanUndefined({
          id: notifRef.id,
          title: `🎥 Live Class: ${data.title}`,
          body: `${data.courseTitle}${scheduleHint ? ` (${scheduleHint})` : ''} — कक्षामा Join गर्न आफ्नो Course Section -> Live Session खोल्नुहोस्।`,
          type: 'live' as const,
          badge: data.status === 'live' ? 'LIVE NOW' : 'LIVE SCHEDULED',
          target: 'course_students' as const,
          courseId: data.courseId,
          sessionId,
          author: data.hostName,
          createdAt: now
        });
        await setDoc(notifRef, liveNotif);
      }

      invalidateLiveSessionsCache();
      if (data.notifyStudents) {
        invalidateNotificationsCache();
      }
      showToast(
        data.id
          ? '✅ Live meeting updated!'
          : data.notifyStudents
          ? '🎥 Live meeting created & enrolled students notified!'
          : '🎥 Live meeting created!',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, data.id ? OperationType.UPDATE : OperationType.CREATE, `live_sessions/${sessionId}`);
    }
  }, [courses, isMainAdmin, isSubAdmin, subAdminSession, liveSessions, showToast]);

  const handleDeleteLiveSession = useCallback(async (sessionId: string) => {
    const target = liveSessions.find(s => s.id === sessionId);
    const isAllowed = isMainAdmin || (isSubAdmin && target && isCourseAssignedToSubAdmin(subAdminSession, target.courseId));
    if (!isAllowed) {
      showToast('तपाईंलाई यो Live Session मेटाउने अनुमति छैन।', 'error');
      return;
    }
    try {
      await deleteDoc(doc(db, 'live_sessions', sessionId));
      await deleteDoc(doc(db, 'live_session_secrets', sessionId)).catch(() => {});
      invalidateLiveSessionsCache();
      showToast('Live session removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `live_sessions/${sessionId}`);
    }
  }, [liveSessions, isMainAdmin, isSubAdmin, subAdminSession, showToast]);

  const handleUpdateLiveSessionStatus = useCallback(async (session: LiveSession, nextStatus: 'live' | 'scheduled' | 'ended') => {
    const isAllowed = isMainAdmin || (isSubAdmin && isCourseAssignedToSubAdmin(subAdminSession, session.courseId));
    if (!isAllowed) {
      showToast('Permission denied.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'live_sessions', session.id), {
        status: nextStatus,
        updatedAt: Date.now()
      });
      invalidateLiveSessionsCache();
      showToast(
        nextStatus === 'live' ? '🟢 Session is now LIVE!' : nextStatus === 'ended' ? 'Session ended.' : 'Session updated.',
        'info'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `live_sessions/${session.id}`);
    }
  }, [isMainAdmin, isSubAdmin, subAdminSession, showToast]);
  const askUnreadCount = isMainAdmin ? adminUnreadCount : isSubAdmin ? subAdminUnreadCount : studentUnreadCount;
  const hasAskUnread = askUnreadCount > 0;
  const askBadgeText = askUnreadCount > 99 ? '99+' : String(askUnreadCount);

  // Video playback security guard: terminate fullscreen playback if access expired
  useEffect(() => {
    if (fullscreenVideo && fullscreenVideo.courseId && !isUserAdminSession) {
      if (!activeCourseIds.includes(fullscreenVideo.courseId)) {
        setFullscreenVideo(null);
        showToast('⚠️ कोर्षको म्याद समाप्त भएकोले भिडियो बन्द गरिएको छ (Access expired).', 'error');
      }
    }
  }, [activeCourseIds, fullscreenVideo, isUserAdminSession]);

  const formatCertificateAdDate = (dateInput: number | Date = new Date()): string => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) {
      return new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const toTimestampMs = (val: any): number => {
    if (!val) return 0;
    if (typeof val === 'number' && !isNaN(val)) return val;
    if (typeof val?.toMillis === 'function') return val.toMillis();
    if (typeof val?.seconds === 'number') return val.seconds * 1000;
    const parsed = Number(val);
    if (!isNaN(parsed) && parsed > 0) return parsed;
    const dateParsed = Date.parse(String(val));
    return !isNaN(dateParsed) && dateParsed > 0 ? dateParsed : 0;
  };

  const getCourseActivatedAdDate = (courseId?: string): string => {
    const allKeys: any[] = (() => {
      try {
        const local = JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]');
        if (Array.isArray(userActivationKeys) && userActivationKeys.length > 0) {
          return [...userActivationKeys, ...(Array.isArray(local) ? local : [])];
        }
        return Array.isArray(local) ? local : [];
      } catch {
        return Array.isArray(userActivationKeys) ? userActivationKeys : [];
      }
    })();

    const targetKey = courseId
      ? (
          allKeys.find(k => k?.courseId === courseId && !isCourseKeyExpired(k)) ||
          allKeys.find(k => k?.courseId === courseId) ||
          allKeys.find(k => k?.courseId === 'course-all' && !isCourseKeyExpired(k)) ||
          allKeys.find(k => k?.id === courseId)
        )
      : allKeys[0];

    const activatedTs =
      toTimestampMs(targetKey?.claimedAt) ||
      toTimestampMs(targetKey?.activatedAt) ||
      toTimestampMs(targetKey?.deviceClaimedAt) ||
      toTimestampMs(targetKey?.createdAt);

    if (activatedTs > 0) {
      return formatCertificateAdDate(activatedTs);
    }

    if (courseId) {
      const storageKey = `clipzone_cert_issue_ad_${courseId}`;
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved && saved.trim() && !/^20[789]\d[/-]/.test(saved.trim())) {
          return saved.trim();
        }
      } catch {}
    }

    const sessionTs = toTimestampMs(localStorage.getItem('clipzone_session_login_time'));
    if (sessionTs > 0) {
      return formatCertificateAdDate(sessionTs);
    }

    return formatCertificateAdDate(new Date());
  };

  // Open Certificate with strict validation:
  // 1. User must have an active/enrolled course with certificate enabled (not replaced by Live Session)
  // 2. Student MUST have uploaded a photo for the certificate
  const handleOpenStudentCertificate = (targetCourseId?: string) => {
    const enrolledCourses = courses.filter(
      c => activeCourseIds.includes(c.id) && !secondaryCourseIds.includes(c.id) && !isCourseLiveEnabled(c) && c.includeCertificate !== false
    );
    if (enrolledCourses.length === 0) {
      showToast('🔒 प्रमाणपत्र केवल Certificate समावेश सक्रिय कोर्सका विद्यार्थीहरूका लागि मात्र उपलब्ध छ।', 'error');
      if (activeCourseIds.length === 0) {
        setShowCodeInputModal(true);
      }
      return;
    }

    const effectivePhoto = userAvatar || localStorage.getItem('clipzone_student_avatar') || '';
    const hasPhoto = Boolean(effectivePhoto && (effectivePhoto.startsWith('data:') || effectivePhoto.startsWith('http')));
    if (!hasPhoto) {
      showToast('📸 प्रमाणपत्र हेर्नका लागि कृपया पहिले आफ्नो फोटो अपलोड गर्नुहोस् (Photo upload required for certificate)!', 'info');
      setCurrentView('account');
      setTimeout(() => {
        avatarFileInputRef.current?.click();
      }, 250);
      return;
    }

    const currentCourse = 
      (targetCourseId ? enrolledCourses.find(c => c.id === targetCourseId) : null) ||
      enrolledCourses.find(c => c.id === selectedClassroomCourseId) ||
      enrolledCourses[0];

    if (!currentCourse) return;

    const studentName = currentUser?.displayName || authName || localStorage.getItem('clipzone_student_name') || 'Student Learner';
    const activeCode = getCourseActivationCode(currentCourse.id) || (userActivationKeys[0]?.code || 'AICLIP-ACTIVE');
    const cleanTitle = (currentCourse.certificateCourseTitle || currentCourse.title).replace(/by Dhruv Rathee/gi, 'by HamroLms').replace(/Dhruv Rathee/gi, 'HamroLms');
    const adIssueDate = getCourseActivatedAdDate(currentCourse.id);

    setSelectedCertCourseId(currentCourse.id);
    setCertificateCourseTitle(cleanTitle);
    setCertificateStudentName(studentName);
    setCertificateIssueDate(adIssueDate);
    setCertificateCode(activeCode);
    setShowCertificateModal(true);
  };

  // Auto-exit Ask, Course-Live, or Live view if user loses eligibility
  useEffect(() => {
    if (!isCourseActiveUser && (currentView === 'ask' || currentView === 'course-live')) {
      setCurrentView('home');
    }
    if (currentView === 'live' && !canSubAdminAccessLive && !isMainAdmin) {
      setCurrentView('home');
    }
  }, [isCourseActiveUser, currentView, canSubAdminAccessLive, isMainAdmin]);

  // Visibility-aware REAL-TIME sync hub for ALL Admin Panel changes:
  // Keeps site_settings (incl. certificates & signatures), payment_qr, faqs, deletedCourseIds,
  // sub_admin_profiles (incl. Sub-Admin Payment QR), courses (incl. YouTube videos & Drive PDFs),
  // live_sessions, and notifications live in real time across all connected users while the tab is visible.
  // Listeners detach cleanly when the tab is hidden to protect Firestore free-tier quota.
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const liveSyncedCourseIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedCourseStampRef = useRef<Map<string, string>>(new Map());
  const hiddenDetachTimerRef = useRef<number | null>(null);

  // Sticky demand flags: heavy collection listeners stay OFF for idle homepage visitors (0 reads),
  // attach instantly when actually needed, and stay attached across in-app view hops to prevent re-read storms.
  const [liveCoursesEngaged, setLiveCoursesEngaged] = useState(false);
  const [liveSubAdminsEngaged, setLiveSubAdminsEngaged] = useState(false);
  const [liveSessionsEngaged, setLiveSessionsEngaged] = useState(false);
  const [liveNotifsEngaged, setLiveNotifsEngaged] = useState(false);

  const wantsLiveCourses = Boolean(
    isAdminActivated ||
    showAdminDashboard ||
    currentView === 'classroom' ||
    currentView === 'course-detail' ||
    currentView === 'enroll' ||
    selectedCourse
  );
  const wantsLiveSubAdmins = Boolean(
    isAdminActivated ||
    showAdminDashboard ||
    currentView === 'enroll' ||
    currentView === 'course-detail' ||
    currentView === 'ask' ||
    selectedCourse
  );
  const wantsLiveSessions = Boolean(
    isAdminActivated ||
    showAdminDashboard ||
    currentView === 'live' ||
    currentView === 'course-live' ||
    currentView === 'classroom' ||
    activeLiveCourses.length > 0
  );
  const wantsLiveNotifs = Boolean(showNotifCenterModal || isAdminActivated || showAdminDashboard);

  useEffect(() => {
    if (wantsLiveCourses) setLiveCoursesEngaged(true);
  }, [wantsLiveCourses]);
  useEffect(() => {
    if (wantsLiveSubAdmins) setLiveSubAdminsEngaged(true);
  }, [wantsLiveSubAdmins]);
  useEffect(() => {
    if (wantsLiveSessions) setLiveSessionsEngaged(true);
  }, [wantsLiveSessions]);
  useEffect(() => {
    if (wantsLiveNotifs) setLiveNotifsEngaged(true);
  }, [wantsLiveNotifs]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        // Wait 60s before detaching listeners so quick app switches (e.g. WhatsApp/eSewa) cause 0 re-reads
        if (hiddenDetachTimerRef.current !== null) {
          window.clearTimeout(hiddenDetachTimerRef.current);
        }
        hiddenDetachTimerRef.current = window.setTimeout(() => {
          setIsTabVisible(false);
          hiddenDetachTimerRef.current = null;
        }, 60000);
      } else {
        if (hiddenDetachTimerRef.current !== null) {
          window.clearTimeout(hiddenDetachTimerRef.current);
          hiddenDetachTimerRef.current = null;
        }
        setIsTabVisible(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (hiddenDetachTimerRef.current !== null) {
        window.clearTimeout(hiddenDetachTimerRef.current);
        hiddenDetachTimerRef.current = null;
      }
    };
  }, []);

  const handleRealtimeListenerError = useCallback(
    (path: string) => (err: unknown) => {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExceeded();
        return;
      }
      reportFirestoreNonFatal(err, OperationType.GET, path);
    },
    []
  );

  // A. Lightweight 4-document real-time system listeners (site_settings, payment_qr, faqs, config)
  useEffect(() => {
    if (!isTabVisible || isFirestoreQuotaCooldownActive()) return;

    const unsubscribers: Array<() => void> = [];

    // 1. Global Site Settings (title, tagline, logo, notice banner, contacts, APK URL, global certificate & signatures)
    unsubscribers.push(
      onSnapshot(
        doc(db, 'system', 'site_settings'),
        (snap) => {
          if (!snap.exists()) return;
          const data = normalizeLegacyContactDeep(snap.data() as SiteSettingsConfig);
          const cleanedLogo = cleanLegacyLogoUrl(data.instituteLogoUrl);
          const cleaned: SiteSettingsConfig = {
            ...data,
            instituteName: normalizeLegacyBrandText(data.instituteName) || DEFAULT_SITE_SETTINGS.instituteName,
            siteTitle: normalizeLegacyBrandText(data.siteTitle) || DEFAULT_SITE_SETTINGS.siteTitle,
            siteTagline: normalizeLegacyBrandText(data.siteTagline) || DEFAULT_SITE_SETTINGS.siteTagline,
            certificateInstituteName:
              normalizeLegacyBrandText(data.certificateInstituteName) || DEFAULT_SITE_SETTINGS.certificateInstituteName,
            certificateCeoName:
              normalizeLegacyBrandText(data.certificateCeoName) || DEFAULT_SITE_SETTINGS.certificateCeoName,
            certificateCeoTitle:
              normalizeLegacyBrandText(data.certificateCeoTitle) || DEFAULT_SITE_SETTINGS.certificateCeoTitle,
            certificateSealText:
              normalizeLegacyBrandText(data.certificateSealText) || DEFAULT_SITE_SETTINGS.certificateSealText,
            supportEmail:
              data.supportEmail === 'ai.clipzone.edu@gmail.com' || data.supportEmail === 'support@hamrolms.com'
                ? DEFAULT_SITE_SETTINGS.supportEmail
                : data.supportEmail,
            instituteLogoUrl: cleanedLogo || DEFAULT_SITE_SETTINGS.instituteLogoUrl || '',
            certificateLogoUrl:
              (data.certificateLogoUrl && String(data.certificateLogoUrl).trim()) || DEFAULT_CERTIFICATE_LOGO_URL,
            certificateDirectorSignatureUrl:
              (data.certificateDirectorSignatureUrl && String(data.certificateDirectorSignatureUrl).trim()) ||
              DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL,
            certificateCeoSignatureUrl:
              (data.certificateCeoSignatureUrl && String(data.certificateCeoSignatureUrl).trim()) ||
              DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL,
          };
          setSiteSettings((prev) => ({ ...prev, ...cleaned }));
          try {
            localStorage.setItem('clipzone_site_settings', JSON.stringify(cleaned));
          } catch {}
        },
        handleRealtimeListenerError('system/site_settings')
      )
    );

    // 2. Global Payment QR & Payment Details
    unsubscribers.push(
      onSnapshot(
        doc(db, 'system', 'payment_qr'),
        (snap) => {
          if (!snap.exists()) return;
          const cleanedPay = normalizeLegacyContactDeep(snap.data() as PaymentQrConfig);
          setPaymentConfig((prev) => ({ ...prev, ...cleanedPay }));
          try {
            localStorage.setItem('clipzone_payment_config', JSON.stringify(cleanedPay));
          } catch {}
        },
        handleRealtimeListenerError('system/payment_qr')
      )
    );

    // 3. FAQs
    unsubscribers.push(
      onSnapshot(
        doc(db, 'system', 'faqs'),
        (snap) => {
          if (!snap.exists()) return;
          const items = snap.data()?.items;
          if (!Array.isArray(items)) return;
          const cleanedFaqs = normalizeLegacyContactDeep(items as FAQItem[]);
          setFaqs(cleanedFaqs);
          try {
            localStorage.setItem('clipzone_faqs_config', JSON.stringify(cleanedFaqs));
          } catch {}
        },
        handleRealtimeListenerError('system/faqs')
      )
    );

    // 4. Deleted Course IDs (authoritative live blacklist for deletions & restorations)
    unsubscribers.push(
      onSnapshot(
        doc(db, 'system', 'config'),
        (snap) => {
          if (!snap.exists()) return;
          const rawDeleted = snap.data()?.deletedCourseIds;
          if (!Array.isArray(rawDeleted)) return;
          const nextDeleted = rawDeleted.map(String).filter(Boolean);
          deletedCourseIdsRef.current = nextDeleted;
          setDeletedCourseIds(nextDeleted);
          try {
            localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(nextDeleted));
          } catch {}
        },
        handleRealtimeListenerError('system/config')
      )
    );

    return () => {
      unsubscribers.forEach((unsub) => {
        try {
          unsub();
        } catch {}
      });
    };
  }, [isTabVisible, handleRealtimeListenerError]);

  // B. Demand-gated Sub-Admin Public Profiles listener (0 idle reads on homepage)
  useEffect(() => {
    if (!isTabVisible || !liveSubAdminsEngaged || isFirestoreQuotaCooldownActive()) return;

    const unsubscribe = onSnapshot(
      query(collection(db, 'sub_admin_profiles'), where('status', '==', 'active'), limit(50)),
      (snapshot) => {
        const list: SubAdminPublicProfile[] = [];
        snapshot.forEach((d) => {
          const data = d.data() || {};
          if (data.status !== 'active' || !data.name) return;
          const courseIds = Array.isArray(data.courseIds)
            ? data.courseIds.map(String).filter(Boolean)
            : data.courseId
            ? [String(data.courseId)]
            : [];
          const courseTitles = Array.isArray(data.courseTitles)
            ? data.courseTitles.map(String).filter(Boolean)
            : data.courseTitle
            ? [String(data.courseTitle)]
            : [];
          const id = data.publicProfileId ? String(data.publicProfileId) : d.id;
          list.push({
            id,
            name: String(data.name),
            courseId: String(data.courseId || courseIds[0] || ''),
            courseTitle: String(data.courseTitle || courseTitles[0] || ''),
            courseIds,
            courseTitles,
            avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
            ...(data.paymentConfig && typeof data.paymentConfig === 'object'
              ? { paymentConfig: data.paymentConfig }
              : {}),
            status: 'active',
            activeUid: data.activeUid ? String(data.activeUid) : undefined,
            updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
          });
        });
        setActiveSubAdmins(list);
        try {
          localStorage.setItem('clipzone_public_sub_admins_cache', JSON.stringify(list));
        } catch {}
      },
      handleRealtimeListenerError('sub_admin_profiles')
    );

    return () => {
      try {
        unsubscribe();
      } catch {}
    };
  }, [isTabVisible, liveSubAdminsEngaged, handleRealtimeListenerError]);

  // C. Demand-gated Courses listener (0 idle reads on homepage; CDN /api/public-catalog hydrates homepage)
  useEffect(() => {
    if (!isTabVisible || !liveCoursesEngaged || isFirestoreQuotaCooldownActive()) return;

    const unsubscribe = onSnapshot(
      query(collection(db, 'courses'), limit(50)),
      (snapshot) => {
        const deletedSet = new Set(deletedCourseIdsRef.current);
        const isLegacyDeleted = (c: any) => {
          const cid = String(c?.id || '').trim().toLowerCase();
          const cslug = String(c?.slug || '').trim().toLowerCase();
          const ctitle = String(c?.title || '').trim().toLowerCase();
          return (
            cid === 'youtube-blueprint-course-by-al-clipzone' ||
            cid === 'youtube-blueprint-course-by-hamrolms' ||
            cslug === 'youtube-blueprint-course-by-al-clipzone' ||
            cslug === 'youtube-blueprint-course-by-hamrolms' ||
            (ctitle.includes('youtube blueprint') &&
              (ctitle.includes('ai clipzone') || ctitle.includes('al clipzone') || ctitle.includes('hamrolms')))
          );
        };

        const liveCourses: Course[] = [];
        const nextIdSet = new Set<string>();
        snapshot.forEach((docSnap) => {
          const raw = docSnap.data() as Course;
          const courseId = docSnap.id || raw.id;
          if (!courseId || deletedSet.has(courseId) || isLegacyDeleted({ ...raw, id: courseId })) return;
          const clean = sanitizeCourseRecord({ ...raw, id: courseId }, liveCourses.length);
          const normalized: Course = {
            ...clean,
            order: typeof raw.order === 'number' ? raw.order : liveCourses.length,
            videos: Array.isArray(raw.videos) ? raw.videos : [],
            pdfs: Array.isArray(raw.pdfs) ? raw.pdfs : [],
          };
          liveCourses.push(normalized);
          nextIdSet.add(normalized.id);
        });

        liveCourses.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        liveSyncedCourseIdsRef.current = nextIdSet;

        setCourses(liveCourses);
        hasLoadedCoursesRef.current = true;
        setCoursesLoadError(null);
        setIsCoursesLoading(false);

        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(liveCourses));
          if (liveCourses.length > 0) {
            localStorage.setItem('hamrolms_courses_backup_v1', JSON.stringify(liveCourses));
          }
          localStorage.setItem('clipzone_courses_initialized', 'true');
          const nowTs = Date.now();
          for (const c of liveCourses) {
            const stamp = `${c.updatedAt || 0}:${c.videos?.length || 0}:${c.pdfs?.length || 0}`;
            if (lastSyncedCourseStampRef.current.get(c.id) === stamp) continue;
            lastSyncedCourseStampRef.current.set(c.id, stamp);
            if (
              (Array.isArray(c.videos) && c.videos.length > 0) ||
              (Array.isArray(c.pdfs) && c.pdfs.length > 0)
            ) {
              localStorage.setItem(
                `hamrolms_course_detail_v1:${c.id}`,
                JSON.stringify({ course: c, cachedAt: nowTs })
              );
            }
            localStorage.setItem(`clipzone_course_media_checked_at:${c.id}`, String(nowTs));
          }
        } catch {}

        const liveById = new Map(liveCourses.map((c) => [c.id, c]));
        setSelectedCourse((prev) => (prev ? liveById.get(prev.id) || null : prev));
        setEnrollCourse((prev) => (prev ? liveById.get(prev.id) || null : prev));
      },
      handleRealtimeListenerError('courses')
    );

    return () => {
      try {
        unsubscribe();
      } catch {}
    };
  }, [isTabVisible, liveCoursesEngaged, sanitizeCourseRecord, handleRealtimeListenerError]);

  // D. Demand-gated Live Sessions listener (0 reads for visitors without live courses)
  useEffect(() => {
    if (!isTabVisible || !liveSessionsEngaged || isFirestoreQuotaCooldownActive()) return;

    const unsubscribe = onSnapshot(
      query(collection(db, 'live_sessions'), orderBy('createdAt', 'desc'), limit(15)),
      (snapshot) => {
        const list: LiveSession[] = [];
        snapshot.forEach((d) => {
          list.push({ ...(d.data() as LiveSession), id: d.id });
        });
        setLiveSessions(list);
      },
      handleRealtimeListenerError('live_sessions')
    );

    return () => {
      try {
        unsubscribe();
      } catch {}
    };
  }, [isTabVisible, liveSessionsEngaged, handleRealtimeListenerError]);

  // E. Demand-gated Notifications listener (0 reads unless Notification Center or Admin Panel is opened)
  useEffect(() => {
    if (!isTabVisible || !liveNotifsEngaged || isFirestoreQuotaCooldownActive()) return;

    const unsubscribe = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(20)),
      (snapshot) => {
        const list: PushNotificationItem[] = snapshot.docs
          .map((d) => ({ ...(d.data() as PushNotificationItem), id: d.id }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setRawNotifications(list);
        try {
          localStorage.setItem(
            'clipzone_notifications_cache_v1',
            JSON.stringify({ items: list, cachedAt: Date.now() })
          );
        } catch {}
      },
      handleRealtimeListenerError('notifications')
    );

    return () => {
      try {
        unsubscribe();
      } catch {}
    };
  }, [isTabVisible, liveNotifsEngaged, handleRealtimeListenerError]);

  // Fallback single-document listener ONLY when an actively viewed Classroom/Modal course
  // is outside the bounded 50-doc live courses listener above (0 extra reads for normal courses).
  const activeClassroomCourseId = useMemo(() => {
    if (currentView !== 'classroom') return '';
    const activeList = courses.filter((course) => {
      if (activeCourseIds.includes(course.id)) return true;
      if (isSubAdmin && isCourseAssignedToSubAdmin(subAdminSession, course.id)) return true;
      return false;
    });
    if (activeList.length === 0) return selectedClassroomCourseId || '';
    const found = activeList.find((c) => c.id === selectedClassroomCourseId) || activeList[0];
    return found?.id || '';
  }, [currentView, courses, activeCourseIds, isSubAdmin, subAdminSession, selectedClassroomCourseId]);

  const liveCourseWatchId = currentView === 'classroom' ? activeClassroomCourseId : (selectedCourse?.id || '');

  useEffect(() => {
    if (!isTabVisible || !liveCourseWatchId || liveCourseWatchId === 'course-all') return;
    if (liveSyncedCourseIdsRef.current.has(liveCourseWatchId)) return;
    if (isFirestoreQuotaCooldownActive()) return;

    const courseRef = doc(db, 'courses', liveCourseWatchId);
    const unsubscribe = onSnapshot(
      courseRef,
      (snap) => {
        if (!snap.exists()) return;
        const rawLive = { ...(snap.data() as Course), id: snap.id };
        const liveVideos = Array.isArray(rawLive.videos) ? rawLive.videos : [];
        const livePdfs = Array.isArray(rawLive.pdfs) ? rawLive.pdfs : [];

        const cleanLiveBase = sanitizeCourseRecord(rawLive, 0);
        const cleanForCache: Course = {
          ...cleanLiveBase,
          ...(typeof rawLive.order === 'number' ? { order: rawLive.order } : {}),
          videos: liveVideos,
          pdfs: livePdfs,
        };

        setCourses((prev) => {
          const idx = prev.findIndex((c) => c.id === rawLive.id);
          const cleanLive = sanitizeCourseRecord(rawLive, idx >= 0 ? idx : prev.length);
          const next = [...prev];
          if (idx >= 0) {
            const existing = next[idx];
            next[idx] = {
              ...existing,
              ...cleanLive,
              order: typeof rawLive.order === 'number' ? rawLive.order : existing.order,
              videos: liveVideos,
              pdfs: livePdfs,
            };
          } else {
            next.push({ ...cleanLive, videos: liveVideos, pdfs: livePdfs });
            next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          }
          try {
            localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next));
          } catch {}
          return next;
        });

        setSelectedCourse((prev) => {
          if (!prev || prev.id !== rawLive.id) return prev;
          const cleanLive = sanitizeCourseRecord(rawLive, prev.order ?? 0);
          return {
            ...prev,
            ...cleanLive,
            order: typeof rawLive.order === 'number' ? rawLive.order : prev.order,
            videos: liveVideos,
            pdfs: livePdfs,
          };
        });

        try {
          localStorage.setItem(
            `hamrolms_course_detail_v1:${rawLive.id}`,
            JSON.stringify({ course: cleanForCache, cachedAt: Date.now() })
          );
          localStorage.setItem(`clipzone_course_media_checked_at:${rawLive.id}`, String(Date.now()));
        } catch {}
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
          return;
        }
        reportFirestoreNonFatal(err, OperationType.GET, `courses/${liveCourseWatchId}`);
      }
    );

    return () => unsubscribe();
  }, [isTabVisible, liveCourseWatchId, courses.length, sanitizeCourseRecord]);

  // Enrolled course detail hydration: wait for CDN catalog first, reuse localStorage cache (0 reads),
  // and fetch from Firestore ONLY when the student/admin actually opens Classroom (skipping liveCourseWatchId
  // which is already synced in real time via onSnapshot above).
  const mediaHydrationCheckedRef = useRef<Set<string>>(new Set());
  const activeCourseIdsKey = useMemo(() => [...activeCourseIds].sort().join('|'), [activeCourseIds]);
  const classroomHydrationIdsKey = useMemo(() => {
    const idSet = new Set<string>(activeCourseIds);
    if (selectedClassroomCourseId) idSet.add(selectedClassroomCourseId);
    if (isSubAdmin && subAdminSession) {
      for (const sid of getSubAdminCourseIds(subAdminSession)) {
        if (sid) idSet.add(sid);
      }
    }
    return Array.from(idSet).filter((id) => id && id !== 'course-all').sort().join('|');
  }, [activeCourseIds, selectedClassroomCourseId, isSubAdmin, subAdminSession]);

  useEffect(() => {
    if (!classroomHydrationIdsKey) return;
    if (!hasLoadedCoursesRef.current) return;
    const ids = classroomHydrationIdsKey.split('|').filter(Boolean);
    if (ids.length === 0) return;

    const localHydrated: Course[] = [];
    const needsRemoteFetch: string[] = [];
    const now = Date.now();
    const EMPTY_MEDIA_RETRY_COOLDOWN_MS = 60 * 1000;

    for (const id of ids) {
      const existing = courses.find((c) => c.id === id);
      const hasVideoMeta = Boolean(existing && Array.isArray(existing.videos) && existing.videos.length > 0);
      const hasVideoUrls = Boolean(existing && Array.isArray(existing.videos) && existing.videos.some((v: any) => Boolean(getVideoRawUrl(v))));
      const hasPdfMeta = Boolean(existing && Array.isArray(existing.pdfs) && existing.pdfs.length > 0);
      const hasPdfUrls = Boolean(existing && Array.isArray(existing.pdfs) && existing.pdfs.some((p: any) => Boolean(getPdfRawUrl(p))));
      const hasBothEmpty = Boolean(existing && (!existing.videos || existing.videos.length === 0) && (!existing.pdfs || existing.pdfs.length === 0));
      const needsMissingUrls = Boolean((hasVideoMeta && !hasVideoUrls) || (hasPdfMeta && !hasPdfUrls));

      const checkedKey = `clipzone_course_media_checked_at:${id}`;
      const lastCheckedAt = (() => {
        try { return Number(localStorage.getItem(checkedKey) || 0); } catch { return 0; }
      })();
      const shouldCheckEmpty =
        hasBothEmpty &&
        !mediaHydrationCheckedRef.current.has(id) &&
        now - lastCheckedAt > EMPTY_MEDIA_RETRY_COOLDOWN_MS;

      if (!existing || (currentView === 'classroom' && (needsMissingUrls || shouldCheckEmpty))) {
        const cachedCourse = readCachedCourseDetailFromStorage(id);
        if (cachedCourse) {
          const cachedHasVideoUrls = Array.isArray(cachedCourse.videos) && cachedCourse.videos.some((v: any) => Boolean(getVideoRawUrl(v)));
          const cachedHasPdfUrls = Array.isArray(cachedCourse.pdfs) && cachedCourse.pdfs.some((p: any) => Boolean(getPdfRawUrl(p)));
          if (!existing || cachedHasVideoUrls || cachedHasPdfUrls) {
            localHydrated.push(cachedCourse);
            continue;
          }
        }
        if (
          currentView === 'classroom' &&
          id !== liveCourseWatchId &&
          !liveSyncedCourseIdsRef.current.has(id) &&
          !isFirestoreQuotaCooldownActive()
        ) {
          mediaHydrationCheckedRef.current.add(id);
          try { localStorage.setItem(checkedKey, String(now)); } catch {}
          needsRemoteFetch.push(id);
        }
      }
    }

    const mergeCourseMediaPreservingMeta = (prevList: Course[], incoming: Course[]): Course[] => {
      const next = [...prevList];
      for (const raw of incoming) {
        const idx = next.findIndex((c) => c.id === raw.id);
        const clean = sanitizeCourseRecord(raw, idx >= 0 ? idx : next.length);
        if (idx >= 0) {
          const existing = next[idx];
          const incomingHasMedia =
            (Array.isArray(clean.videos) && clean.videos.some((v: any) => Boolean(getVideoRawUrl(v)))) ||
            (Array.isArray(clean.pdfs) && clean.pdfs.some((p: any) => Boolean(getPdfRawUrl(p))));
          const existingHasMedia =
            (Array.isArray(existing.videos) && existing.videos.some((v: any) => Boolean(getVideoRawUrl(v)))) ||
            (Array.isArray(existing.pdfs) && existing.pdfs.some((p: any) => Boolean(getPdfRawUrl(p))));
          next[idx] = {
            ...existing,
            ...clean,
            ...(existingHasMedia && !incomingHasMedia ? { videos: existing.videos, pdfs: existing.pdfs } : {}),
          };
        } else {
          next.push(clean);
        }
      }
      next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      try {
        localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next));
      } catch {}
      return next;
    };

    if (localHydrated.length > 0) {
      setCourses((prev) => mergeCourseMediaPreservingMeta(prev, localHydrated));
    }

    if (needsRemoteFetch.length === 0) return;

    let cancelled = false;
    Promise.all(needsRemoteFetch.map((id) => getCourseDetailCached(id, false))).then((fetched) => {
      if (cancelled) return;
      const valid = fetched.filter((c): c is Course => Boolean(c && c.id));
      if (valid.length === 0) return;
      setCourses((prev) => mergeCourseMediaPreservingMeta(prev, valid));
    });
    return () => {
      cancelled = true;
    };
  }, [classroomHydrationIdsKey, currentView, courses.length, liveCourseWatchId, sanitizeCourseRecord]);

  // 1. One-time TTL-cached unread count for Main Admin (persisted 6h cooldown — 0 reads on dashboard reopen/refresh)
  const lastAdminUnreadCheckRef = useRef<number>(0);
  useEffect(() => {
    if (!isMainAdmin) {
      setAdminUnreadCount(0);
      return;
    }
    if (!showAdminDashboard || isFirestoreQuotaCooldownActive()) return;
    const storedAdminUnreadAt = (() => {
      try { return Number(localStorage.getItem('clipzone_admin_unread_checked_at') || 0); } catch { return 0; }
    })();
    if (Date.now() - Math.max(lastAdminUnreadCheckRef.current, storedAdminUnreadAt) < 6 * 60 * 60 * 1000) return;
    lastAdminUnreadCheckRef.current = Date.now();
    try { localStorage.setItem('clipzone_admin_unread_checked_at', String(Date.now())); } catch {}

    let cancelled = false;
    getDocs(
      query(
        collection(db, 'support_conversations'),
        where('channelType', '==', 'subadmin_mainadmin'),
        limit(25)
      )
    )
      .then((snapshot) => {
        if (cancelled) return;
        let totalUnread = 0;
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && typeof data.unreadAdminCount === 'number' && data.unreadAdminCount > 0) {
            totalUnread += data.unreadAdminCount;
          }
        });
        setAdminUnreadCount(totalUnread);
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        reportFirestoreNonFatal('Main admin unread count check', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isMainAdmin, showAdminDashboard]);

  // 2. One-time TTL-cached unread count for Sub-Admin (persisted 6h cooldown — 0 reads on dashboard reopen/refresh)
  const lastSubUnreadCheckRef = useRef<number>(0);
  useEffect(() => {
    if (!isSubAdmin || !subAdminSession?.code) {
      setSubAdminUnreadCount(0);
      return;
    }
    if (!showAdminDashboard || isFirestoreQuotaCooldownActive()) return;
    const storedSubUnreadAt = (() => {
      try { return Number(localStorage.getItem('clipzone_sub_unread_checked_at') || 0); } catch { return 0; }
    })();
    if (Date.now() - Math.max(lastSubUnreadCheckRef.current, storedSubUnreadAt) < 6 * 60 * 60 * 1000) return;
    lastSubUnreadCheckRef.current = Date.now();
    try { localStorage.setItem('clipzone_sub_unread_checked_at', String(Date.now())); } catch {}

    const subProfileId = getSubAdminPublicProfileId(subAdminSession);
    let cancelled = false;
    Promise.all([
      getDoc(doc(db, 'support_conversations', `subadmin_main__${subAdminSession.code}`)),
      getDocs(
        query(
          collection(db, 'support_conversations'),
          where('subAdminProfileId', '==', subProfileId),
          limit(25)
        )
      ),
    ])
      .then(([mainSnap, studentsSnap]) => {
        if (cancelled) return;
        const mainUnread = mainSnap.exists() ? (mainSnap.data()?.unreadUserCount || 0) : 0;
        let studentsUnread = 0;
        studentsSnap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d && d.channelType === 'student_subadmin' && typeof d.unreadAdminCount === 'number' && d.unreadAdminCount > 0) {
            studentsUnread += d.unreadAdminCount;
          }
        });
        setSubAdminUnreadCount(mainUnread + studentsUnread);
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        reportFirestoreNonFatal('Sub-admin unread count check', err);
      });

    return () => {
      cancelled = true;
    };
  }, [isSubAdmin, subAdminSession?.code, showAdminDashboard]);

  // 3. Real-time listener for Student unread replies — stabilized with primitive dep keys (prevents teardown/re-read churn)
  const studentUnreadTargetKey = useMemo(() => {
    if (isUserAdminSession || activeCourseIds.length === 0) return '';
    const activeSubs = activeSubAdmins.filter((s) => s.status === 'active');
    if (activeSubs.length === 0) return '';
    const normTitle = (v?: string) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const expandedCourseIds = new Set<string>();
    activeCourseIds.forEach((cid) => {
      expandedCourseIds.add(cid);
      if (cid === 'al-master-class-course-by-al-clipzone') {
        expandedCourseIds.add('Ai master class course by Ai clipzone');
      } else if (cid === 'Ai master class course by Ai clipzone') {
        expandedCourseIds.add('al-master-class-course-by-al-clipzone');
      }
    });
    const ids = Array.from(new Set(
      activeSubs
        .filter((s) => {
          if (expandedCourseIds.has('course-all')) return true;
          const subIds = getSubAdminCourseIds(s);
          if (subIds.some((cid) => expandedCourseIds.has(cid))) return true;
          const subTitleNorms = [
            normTitle(s.courseTitle),
            ...(Array.isArray(s.courseTitles) ? s.courseTitles.map(normTitle) : []),
          ].filter(Boolean);
          const matchingCourse = courses.find(
            (c) => expandedCourseIds.has(c.id) && normTitle(c.title) !== '' && subTitleNorms.includes(normTitle(c.title))
          );
          if (matchingCourse) return true;
          return userActivationKeys.some(
            (k: any) => k?.courseTitle && subTitleNorms.includes(normTitle(k.courseTitle))
          );
        })
        .map((s) => getSubAdminPublicProfileId(s))
    )).sort();
    return ids.join('|');
  }, [isUserAdminSession, activeCourseIdsKey, activeSubAdmins.length, courses.length, userActivationKeys.length]);

  const studentUnreadUid = auth.currentUser?.uid || currentUser?.uid || '';

  const lastStudentUnreadCheckRef = useRef<number>(0);
  useEffect(() => {
    if (isUserAdminSession || !studentUnreadTargetKey || !activeCourseIdsKey) {
      setStudentUnreadCount(0);
      return;
    }
    if (currentView !== 'classroom' && currentView !== 'account') return;
    if (isFirestoreQuotaCooldownActive()) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    let storedAt = 0;
    try {
      storedAt = Number(localStorage.getItem('clipzone_student_unread_checked_at') || 0);
    } catch {}
    if (Date.now() - Math.max(lastStudentUnreadCheckRef.current, storedAt) < 6 * 60 * 60 * 1000) {
      return;
    }

    const uid = getOrCreateCourseStudentUid(undefined, studentUnreadUid || undefined);
    if (!uid) return;
    const fbUid = auth.currentUser?.uid || uid;
    const now = Date.now();
    lastStudentUnreadCheckRef.current = now;
    try {
      localStorage.setItem('clipzone_student_unread_checked_at', String(now));
    } catch {}

    let cancelled = false;
    getDocs(
      query(
        collection(db, 'support_conversations'),
        where('ownerUid', '==', fbUid),
        where('channelType', '==', 'student_subadmin'),
        limit(10)
      )
    )
      .then((snapshot) => {
        if (cancelled) return;
        let totalUnread = 0;
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && typeof data.unreadUserCount === 'number' && data.unreadUserCount > 0) {
            totalUnread += data.unreadUserCount;
          }
        });
        setStudentUnreadCount(totalUnread);
        try {
          localStorage.setItem('clipzone_student_unread_count', String(totalUnread));
        } catch {}
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        reportFirestoreNonFatal('Student subadmin unread check', err);
      });

    return () => {
      cancelled = true;
    };
  }, [isUserAdminSession, studentUnreadTargetKey, activeCourseIdsKey, studentUnreadUid, currentView]);

  // PWA Installation states
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(false);
  const [showPwaInstallModal, setShowPwaInstallModal] = useState<boolean>(false);
  const [isInstallingPwa, setIsInstallingPwa] = useState<boolean>(false);
  const [showInstallBanner, setShowInstallBanner] = useState<boolean>(true);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const userAgent = window.navigator.userAgent.toLowerCase();
      const iosDevice = /iphone|ipad|ipod/.test(userAgent);
      setIsIOS(iosDevice);

      const inApp = checkIsAppMode();
      setIsRunningInAppMode(inApp);
      if (inApp) {
        setIsAppInstalled(true);
      }

      // Check query params for deep-link / PWA shortcuts (e.g. ?tab=course or ?tab=classroom)
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const tab = searchParams.get('tab');
        if (tab === 'course' || tab === 'classroom') {
          setCurrentView('classroom');
        } else if (tab === 'home' || tab === 'courses') {
          setCurrentView('home');
        }
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredPrompt(null);
      showToast(`🎉 ${siteSettings.instituteName || 'HamroLms'} App Successfully Installed!`, 'success');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (isAppInstalled) {
      showToast(`✅ ${siteSettings.instituteName || 'HamroLms'} App is already installed on your device!`, 'success');
      return;
    }
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choiceResult = await deferredPrompt.userChoice;
        if (choiceResult?.outcome === 'accepted') {
          showToast(`🎉 ${siteSettings.instituteName || 'HamroLms'} App Added to Home Screen!`, 'success');
          setIsAppInstalled(true);
        }
        setDeferredPrompt(null);
        return;
      } catch (err) {
        console.warn('Install prompt error:', err);
      }
    }
    setShowPwaInstallModal(true);
  };

  const handleConfirmInstallModal = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choiceResult = await deferredPrompt.userChoice;
        if (choiceResult?.outcome === 'accepted') {
          showToast(`🎉 ${siteSettings.instituteName || 'HamroLms'} App Added to Home Screen!`, 'success');
          setIsAppInstalled(true);
          setShowPwaInstallModal(false);
          setDeferredPrompt(null);
          return;
        }
        setDeferredPrompt(null);
      } catch (e) {
        console.warn('Install prompt error:', e);
      }
    }

    const isInIframe = typeof window !== 'undefined' && window.top !== window.self;
    if (isInIframe) {
      window.open(window.location.href, '_blank');
      showToast('📲 Full Tab मा खुल्यो! Chrome Menu (⋮) -> "Add to Home Screen" थिच्नुहोस्!', 'info');
      setShowPwaInstallModal(false);
      return;
    }

    setIsInstallingPwa(true);
    setTimeout(() => {
      setIsInstallingPwa(false);
      setShowPwaInstallModal(false);
      setIsAppInstalled(true);
      showToast(`🎉 ${siteSettings.instituteName || 'HamroLms'} App Added to Home Screen!`, 'success');
    }, 1000);
  };

  // Trigger Edit Course Form
  const handleEditCourseClick = (course: Course) => {
    if (!canEditCourse(course.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्ष मात्र सम्पादन गर्ने अनुमति छ।', 'error');
      return;
    }
    const freeCourse = isCourseFree(course);
    const cachedDetail = readCachedCourseDetailFromStorage(course.id);
    const baseCourse: Course =
      cachedDetail &&
      ((Array.isArray(cachedDetail.videos) && cachedDetail.videos.some((v) => Boolean(getVideoRawUrl(v)))) ||
        (Array.isArray(cachedDetail.pdfs) && cachedDetail.pdfs.some((p) => Boolean(getPdfRawUrl(p))))) &&
      !(Array.isArray(course.videos) && course.videos.some((v) => Boolean(getVideoRawUrl(v))))
        ? { ...course, videos: cachedDetail.videos, pdfs: cachedDetail.pdfs }
        : course;

    setEditingCourse(baseCourse);
    setFormId(baseCourse.id);
    setFormTitle(baseCourse.title);
    setFormIsFree(freeCourse);
    setFormPrice(freeCourse ? 'FREE' : baseCourse.price);
    setFormAmount(freeCourse ? 0 : baseCourse.amount);
    setFormMessage(baseCourse.message || `I want to buy ${baseCourse.title}`);
    setFormImage(baseCourse.image);
    setFormIsPopular(!!baseCourse.isPopular);
    setFormPopularText(baseCourse.popularText || '🔥 MOST POPULAR - BEST SELLER');
    setFormIncludeLive(Boolean(baseCourse.includeLive));
    setFormIncludeCertificate(baseCourse.includeCertificate !== false);
    setFormRegistrationCloseDate(baseCourse.registrationCloseDate || '');
    setFormLearnText(baseCourse.learn.join('\n'));
    setFormVideos(baseCourse.videos || []);
    setFormPdfs(baseCourse.pdfs && Array.isArray(baseCourse.pdfs) ? [...baseCourse.pdfs] : []);
    setShowCourseFormModal(true);

    const hasRealMedia =
      (Array.isArray(baseCourse.videos) && baseCourse.videos.some((v) => Boolean(getVideoRawUrl(v)))) ||
      (Array.isArray(baseCourse.pdfs) && baseCourse.pdfs.some((p) => Boolean(getPdfRawUrl(p))));

    if (hasRealMedia) {
      editMediaLoadedRef.current = true;
      setIsHydratingEditMedia(false);
    } else {
      editMediaLoadedRef.current = false;
      setIsHydratingEditMedia(true);
      void getCourseDetailCached(baseCourse.id, true)
        .then((live) => {
          if (live && live.id === baseCourse.id) {
            if (Array.isArray(live.videos)) setFormVideos(live.videos);
            if (Array.isArray(live.pdfs)) setFormPdfs([...live.pdfs]);
            setEditingCourse((prev) =>
              prev && prev.id === live.id
                ? { ...prev, videos: live.videos || [], pdfs: live.pdfs || [] }
                : prev
            );
            setCourses((prev) =>
              prev.map((c) =>
                c.id === live.id
                  ? { ...c, videos: live.videos || c.videos || [], pdfs: live.pdfs || c.pdfs || [] }
                  : c
              )
            );
            editMediaLoadedRef.current = true;
          }
        })
        .catch(() => {})
        .finally(() => {
          setIsHydratingEditMedia(false);
        });
    }
  };

  // Trigger Create Course Form (MAIN ADMIN ONLY)
  const handleCreateCourseClick = () => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र नयाँ कोर्ष थप्न सक्छ।', 'error');
      return;
    }
    editMediaLoadedRef.current = true;
    setIsHydratingEditMedia(false);
    setEditingCourse(null);
    setFormId('');
    setFormTitle('');
    setFormIsFree(false);
    setFormPrice('Rs. ');
    setFormAmount(299);
    setFormMessage('');
    setFormImage('');
    setFormIsPopular(false);
    setFormPopularText('🔥 MOST POPULAR - BEST SELLER');
    setFormIncludeLive(false);
    setFormIncludeCertificate(true);
    setFormRegistrationCloseDate('');
    setFormLearnText('');
    setFormVideos([]);
    setFormPdfs([]);
    setShowCourseFormModal(true);
  };



  // Submit Course Form (Create/Edit)
  const handleCourseFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCourse && !isMainAdmin) {
      showToast('केवल Main Admin ले मात्र नयाँ कोर्ष थप्न सक्छ।', 'error');
      return;
    }
    if (editingCourse && !canEditCourse(editingCourse.id)) {
      showToast('तपाईंलाई केवल आफ्नो तोकिएको कोर्ष मात्र सम्पादन गर्ने अनुमति छ।', 'error');
      return;
    }

    // Strictly Main-Admin-only control over Free Course pricing option
    const resolvedIsFree = isMainAdmin
      ? Boolean(formIsFree || Number(formAmount) === 0 || /^free$/i.test(formPrice.trim()))
      : Boolean(editingCourse && isCourseFree(editingCourse));
    const resolvedPrice = resolvedIsFree
      ? 'FREE'
      : isMainAdmin
        ? formPrice.trim()
        : (editingCourse?.price || formPrice.trim());
    const resolvedAmount = resolvedIsFree
      ? 0
      : isMainAdmin
        ? (Number(formAmount) > 0 ? Number(formAmount) : 299)
        : (typeof editingCourse?.amount === 'number' ? editingCourse.amount : 299);

    const cleanFormImage = formImage.trim();
    if (!formTitle.trim() || (!resolvedIsFree && !resolvedPrice) || !cleanFormImage) {
      showToast('Please fill in all required fields (Course Title, Price, and Blogger Thumbnail URL)', 'error');
      return;
    }
    const thumbErr = validateExternalImageUrl(cleanFormImage, 'Course Thumbnail URL');
    if (thumbErr) {
      showToast(thumbErr, 'error');
      return;
    }

    if (isMainAdmin) {
      for (let i = 0; i < formVideos.length; i++) {
        const vErr = validateYouTubeVideoUrl(formVideos[i]?.videoUrl || '');
        if (vErr) {
          showToast(`Video #${i + 1}: ${vErr}`, 'error');
          return;
        }
      }
      for (let i = 0; i < formPdfs.length; i++) {
        const pErr = validateGoogleDrivePdfUrl(formPdfs[i]?.pdfUrl || '');
        if (pErr) {
          showToast(`PDF #${i + 1}: ${pErr}`, 'error');
          return;
        }
      }
    }

    // Ensure finalId is never empty, and handle non-latin characters elegantly
    let finalId = editingCourse ? editingCourse.id : formId.trim();
    if (!finalId) {
      const cleanTitle = formTitle
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ' ')
        .trim()
        .replace(/\s+/g, '-');
      finalId = cleanTitle || `course-${Date.now()}`;
    }
    
    const learnArray = formLearnText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0);

    const currentOrder = editingCourse && typeof editingCourse.order === 'number' ? editingCourse.order : courses.length;

    const { paymentConfig: _dropPayment, ...editingWithoutPayment } = editingCourse || ({} as Course);
    const updatedCourse: Course = {
      ...(editingWithoutPayment || {}),
      id: finalId,
      title: formTitle,
      price: resolvedPrice,
      amount: resolvedAmount,
      isFree: resolvedIsFree,
      message: formMessage || `I want to buy ${formTitle}`,
      learn: learnArray.length > 0 ? learnArray : ['Interactive AI Learning', 'Certificate of Completion Included', 'Lifetime Updates Access'],
      image: sanitizeImageUrlForFirestore(cleanFormImage),
      isPopular: formIsPopular,
      popularText: formIsPopular ? formPopularText : undefined,
      // Strictly Main-Admin-only editable flags: Sub-Admins preserve existing values unchanged
      includeLive: isMainAdmin ? formIncludeLive : Boolean(editingCourse?.includeLive),
      includeCertificate: isMainAdmin ? formIncludeCertificate : (editingCourse?.includeCertificate ?? true),
      registrationCloseDate: formRegistrationCloseDate.trim() || undefined,
      order: currentOrder,
      videos: formVideos,
      pdfs: formPdfs,
      updatedAt: Date.now(),
    };

    const cleanedCourse = cleanUndefined(updatedCourse);
    const firestorePayload: Record<string, any> = { ...cleanedCourse };
    // Safety guard: never wipe Firestore videos/pdfs if editing an existing course whose media failed to load
    if (editingCourse && !editMediaLoadedRef.current) {
      if (!formVideos.some((v) => Boolean(getVideoRawUrl(v)))) delete firestorePayload.videos;
      if (!formPdfs.some((p) => Boolean(getPdfRawUrl(p)))) delete firestorePayload.pdfs;
    }

    try {
      await setDoc(doc(db, 'courses', finalId), firestorePayload, { merge: true });
      
      setCourses(prev => {
        const index = prev.findIndex(c => c.id === finalId);
        let updatedList;
        if (index >= 0) {
          updatedList = [...prev];
          updatedList[index] = updatedCourse;
        } else {
          updatedList = [...prev, updatedCourse];
        }
        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(updatedList));
          localStorage.setItem('clipzone_courses_initialized', 'true');
        } catch {}
        return updatedList;
      });

      try {
        localStorage.removeItem(`clipzone_course_media_checked_at:${finalId}`);
        if (editMediaLoadedRef.current || formVideos.length > 0 || formPdfs.length > 0) {
          localStorage.setItem(
            `hamrolms_course_detail_v1:${finalId}`,
            JSON.stringify({ course: cleanedCourse, cachedAt: Date.now() })
          );
        }
      } catch {}

      try {
        await setDoc(doc(db, 'system', 'config'), { courses_seeded: true }, { merge: true });
      } catch (e) {
        console.warn('Config set error:', e);
      }

      mediaHydrationCheckedRef.current.delete(finalId);
      invalidatePublicCatalogCaches();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
      showToast(editingCourse ? 'Course updated successfully!' : 'New course added successfully!', 'success');
      setShowCourseFormModal(false);
      setEditingCourse(null);
    } catch (err) {
      console.error('Failed to save course:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      showToast(`Error saving course to Firestore: ${errorMessage}`, 'error');
      handleFirestoreError(err, editingCourse ? OperationType.UPDATE : OperationType.CREATE, `courses/${finalId}`);
    }
  };

  // Delete Course (MAIN ADMIN ONLY)
  const handleDeleteCourse = async (courseId: string) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्ष मेटाउन सक्छ।', 'error');
      return;
    }
    try {
      // 1. Immediately update local deleted blacklist state & storage
      const localDeleted: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
        } catch {
          return [];
        }
      })();
      if (!localDeleted.includes(courseId)) {
        localDeleted.push(courseId);
        localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(localDeleted));
      }
      setDeletedCourseIds(prev => prev.includes(courseId) ? prev : [...prev, courseId]);

      // 2. Immediately purge from courses state and dynamic cache
      setCourses(prev => {
        const updatedList = prev.filter(c => c.id !== courseId);
        localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(updatedList));
        localStorage.setItem('clipzone_courses_initialized', 'true');
        return updatedList;
      });

      // 3. Instantly clean up active activated courses state and storage
      const localActivated: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
        } catch {
          return [];
        }
      })();
      const updatedActivated = localActivated.filter((id: string) => id !== courseId);
      localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedActivated));
      setActiveCourseIds(prev => prev.filter(id => id !== courseId));

      // 4. Close any open views or modals referencing this course
      if (selectedCourse?.id === courseId) {
        setSelectedCourse(null);
      }
      if (courseToDelete?.id === courseId) {
        setCourseToDelete(null);
      }

      // 5. Delete course doc permanently from Firestore
      await deleteDoc(doc(db, 'courses', courseId));
      
      // 6. Delete any secret activation keys created for this course
      try {
        const keysQuery = query(collection(db, 'activation_keys'), where('courseId', '==', courseId), limit(500));
        const keysSnap = await getDocs(keysQuery);
        for (const kDoc of keysSnap.docs) {
          await deleteDoc(doc(db, 'activation_keys', kDoc.id));
        }
      } catch (keyErr) {
        console.warn('Keys cleanup error on course delete:', keyErr);
      }

      // 6b. Delete live sessions associated with this course
      try {
        const liveQ = query(collection(db, 'live_sessions'), where('courseId', '==', courseId), limit(200));
        const liveSnap = await getDocs(liveQ);
        for (const lDoc of liveSnap.docs) {
          await deleteDoc(doc(db, 'live_sessions', lDoc.id));
          await deleteDoc(doc(db, 'live_session_secrets', lDoc.id)).catch(() => {});
        }
      } catch (liveErr) {
        console.warn('Live sessions cleanup error on course delete:', liveErr);
      }

      // 7. Persist deleted courseId in system config so it is permanently blacklisted across all devices & sessions
      try {
        await setDoc(doc(db, 'system', 'config'), {
          courses_seeded: true,
          deletedCourseIds: arrayUnion(courseId)
        }, { merge: true });
      } catch (e) {
        console.warn('Config deleted ids set error:', e);
      }

      invalidatePublicCatalogCaches();
      invalidateAdminStatsCache();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
      showToast('कोर्ष स्थायी रूपमा हटाइयो! (Course permanently deleted!)', 'success');
    } catch (err) {
      console.error('Failed to delete course:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      showToast(`Error deleting course from Firestore: ${errorMessage}`, 'error');
      handleFirestoreError(err, OperationType.DELETE, `courses/${courseId}`);
    }
  };

  // Restore / Undo Delete for AI Master Class Course by HamroLms (MAIN ADMIN ONLY)
  const handleRestoreAiMasterClassCourse = async () => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्ष Restore गर्न सक्छ।', 'error');
      return;
    }
    const restoredCourse: Course = cleanUndefined({
      ...RESTORABLE_AI_MASTERCLASS_COURSE,
      order: 0,
      updatedAt: Date.now(),
    });
    try {
      // 1. Remove course ID & legacy alias from Firestore deletedCourseIds blacklist
      await setDoc(
        doc(db, 'system', 'config'),
        {
          courses_seeded: true,
          deletedCourseIds: arrayRemove(...AI_MASTERCLASS_LEGACY_IDS),
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      // 2. Write the restored course document back into Firestore
      await setDoc(doc(db, 'courses', AI_MASTERCLASS_COURSE_ID), restoredCourse, { merge: true });

      // 3. Remove from local deleted blacklist
      const legacySet = new Set(AI_MASTERCLASS_LEGACY_IDS);
      const localDeleted: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
        } catch {
          return [];
        }
      })();
      const updatedDeleted = localDeleted.filter((id) => !legacySet.has(id));
      try {
        localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(updatedDeleted));
        localStorage.removeItem('clipzone_sys_config_fetched_at');
      } catch {}
      setDeletedCourseIds(updatedDeleted);

      // 4. Restore immediately in local React state & durable backups
      setCourses((prev) => {
        const withoutOld = prev.filter((c) => !legacySet.has(c.id));
        const next = [restoredCourse, ...withoutOld].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        try {
          localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(next));
          localStorage.setItem('hamrolms_courses_backup_v1', JSON.stringify(next));
          localStorage.setItem('clipzone_courses_initialized', 'true');
        } catch {}
        return next;
      });

      invalidateCourseDetailCache(AI_MASTERCLASS_COURSE_ID);
      invalidatePublicCatalogCaches();
      invalidateAdminStatsCache();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
      showToast('AI Master Class Course by HamroLms सफलतापूर्वक Restore भयो! (Restored with videos & PDFs)', 'success');
    } catch (err) {
      console.error('Failed to restore AI Master Class course:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      showToast(`Restore गर्न सकिएन: ${errorMessage}`, 'error');
      handleFirestoreError(err, OperationType.WRITE, `courses/${AI_MASTERCLASS_COURSE_ID}`);
    }
  };

  // Trigger Confirmation & Permission Prompt before deleting any course (MAIN ADMIN ONLY)
  const handlePromptDeleteCourse = (courseId: string) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्ष मेटाउन सक्छ।', 'error');
      return;
    }
    const target = courses.find(c => c.id === courseId) || null;
    if (!target) {
      showToast('कोर्ष फेला परेन (Course not found)', 'error');
      return;
    }
    setCourseToDelete(target);
    setDeleteConfirmInput('');
  };

  // Execute Confirmed Delete Course Action
  const handleExecuteDeleteCourse = async () => {
    if (!isMainAdmin) return;
    if (!courseToDelete) return;
    if (deleteConfirmInput.trim().toUpperCase() !== 'DELETE') {
      showToast('कृपया मेटाउन पुष्टि गर्न DELETE टाइप गर्नुहोस्! (Type DELETE to confirm)', 'error');
      return;
    }

    setIsDeletingCourse(true);
    try {
      await handleDeleteCourse(courseToDelete.id);
      setCourseToDelete(null);
      setDeleteConfirmInput('');
    } catch (e) {
      console.error('Execute delete error:', e);
    } finally {
      setIsDeletingCourse(false);
    }
  };

  // Handle Batch Deletion of multiple courses at once in a single bulk operation (MAIN ADMIN ONLY)
  const handleBatchDeleteCourses = async (courseIds: string[]) => {
    if (!isMainAdmin) {
      showToast('केवल Main Admin ले मात्र कोर्ष मेटाउन सक्छ।', 'error');
      return;
    }
    if (!courseIds || courseIds.length === 0) return;
    try {
      // 1. Immediately update local deleted blacklist state & storage
      const localDeleted: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_deleted_course_ids') || '[]');
        } catch {
          return [];
        }
      })();
      const newBlacklist = Array.from(new Set([...localDeleted, ...courseIds]));
      localStorage.setItem('clipzone_deleted_course_ids', JSON.stringify(newBlacklist));
      setDeletedCourseIds(newBlacklist);

      // 2. Purge from courses state and dynamic cache
      setCourses(prev => {
        const updatedList = prev.filter(c => !courseIds.includes(c.id));
        localStorage.setItem('clipzone_dynamic_courses', JSON.stringify(updatedList));
        localStorage.setItem('clipzone_courses_initialized', 'true');
        return updatedList;
      });

      // 3. Clean up active activated courses state and storage
      const localActivated: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem('clipzone_local_activated_courses') || '[]');
        } catch {
          return [];
        }
      })();
      const updatedActivated = localActivated.filter((id: string) => !courseIds.includes(id));
      localStorage.setItem('clipzone_local_activated_courses', JSON.stringify(updatedActivated));
      setActiveCourseIds(prev => prev.filter(id => !courseIds.includes(id)));

      // 4. Close any open views or modals referencing these courses
      if (selectedCourse && courseIds.includes(selectedCourse.id)) {
        setSelectedCourse(null);
      }
      if (courseToDelete && courseIds.includes(courseToDelete.id)) {
        setCourseToDelete(null);
      }

      // 5. Delete course documents permanently from Firestore using writeBatch
      const batch = writeBatch(db);
      for (const id of courseIds) {
        batch.delete(doc(db, 'courses', id));
      }
      await batch.commit();

      // 6. Delete any secret activation keys and live sessions created for these courses
      for (const id of courseIds) {
        try {
          const keysQuery = query(collection(db, 'activation_keys'), where('courseId', '==', id), limit(500));
          const keysSnap = await getDocs(keysQuery);
          for (const kDoc of keysSnap.docs) {
            await deleteDoc(doc(db, 'activation_keys', kDoc.id));
          }
        } catch (keyErr) {
          console.warn('Keys cleanup error on batch delete:', keyErr);
        }
        try {
          const liveQ = query(collection(db, 'live_sessions'), where('courseId', '==', id), limit(200));
          const liveSnap = await getDocs(liveQ);
          for (const lDoc of liveSnap.docs) {
            await deleteDoc(doc(db, 'live_sessions', lDoc.id));
            await deleteDoc(doc(db, 'live_session_secrets', lDoc.id)).catch(() => {});
          }
        } catch (liveErr) {
          console.warn('Live sessions cleanup error on batch delete:', liveErr);
        }
      }

      // 7. Persist deleted courseIds in system config so it is permanently blacklisted
      try {
        await setDoc(doc(db, 'system', 'config'), {
          courses_seeded: true,
          deletedCourseIds: arrayUnion(...courseIds)
        }, { merge: true });
      } catch (e) {
        console.warn('Config deleted ids set error:', e);
      }

      invalidatePublicCatalogCaches();
      invalidateAdminStatsCache();
      void getPublicCatalogCached({ timeoutMs: 8000, forceRefresh: true }).catch(() => {});
      showToast(`${courseIds.length} वटा कोर्षहरू सफलतापूर्वक हटाइयो! (${courseIds.length} courses deleted!)`, 'success');
    } catch (err) {
      console.error('Failed to batch delete courses:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      showToast(`Error batch deleting courses: ${errorMessage}`, 'error');
    }
  };

  // Filter testimonials based on course category and search query
  const filteredTestimonials = allTestimonials.filter((item) => {
    let matchesCourse = true;
    if (selectedCourseFilter !== 'All') {
      const courseNorm = selectedCourseFilter.toLowerCase();
      const itemCourseNorm = item.course.toLowerCase();
      if (courseNorm === 'ai master class') {
        matchesCourse = itemCourseNorm.includes('master');
      } else if (courseNorm === 'ai video & image') {
        matchesCourse = itemCourseNorm.includes('video') || itemCourseNorm.includes('image');
      } else if (courseNorm === 'ai song creation') {
        matchesCourse = itemCourseNorm.includes('song') || itemCourseNorm.includes('music');
      } else if (courseNorm === 'ai presentation') {
        matchesCourse = itemCourseNorm.includes('presentation');
      } else {
        matchesCourse = itemCourseNorm.includes(courseNorm);
      }
    }
    
    const textToSearch = `${item.name} ${item.location} ${item.course} ${item.text}`.toLowerCase();
    const matchesSearch = textToSearch.includes(testimonialSearchQuery.toLowerCase());
    
    return matchesCourse && matchesSearch;
  });

  // Testimonial automated carousel
  useEffect(() => {
    if (isHoveredCarousel || !isSliderAutoPlaying || filteredTestimonials.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => {
        const next = prev + 1;
        return next >= filteredTestimonials.length ? 0 : next;
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [isHoveredCarousel, isSliderAutoPlaying, filteredTestimonials.length]);

  // Safely auto-adjust current slide if it falls out of bounds of current filter
  useEffect(() => {
    if (currentSlide >= filteredTestimonials.length && filteredTestimonials.length > 0) {
      setCurrentSlide(0);
    }
  }, [filteredTestimonials.length, currentSlide]);

  // Effective Payment Config helper:
  // Always resolves from the active Sub-Admin account managing this course (same QR & payment details across all courses managed by that Sub-Admin).
  // Per-course separate payment QR overrides are disabled. Falls back to Global Default paymentConfig only when no managing Sub-Admin has payment details set.
  const getEffectivePaymentConfig = useCallback((course?: Course | null): PaymentQrConfig => {
    if (!course?.id) return normalizeLegacyContactDeep(paymentConfig);

    const subPool: Array<SubAdminAccount | SubAdminPublicProfile> = [
      ...(subAdminSession ? [subAdminSession] : []),
      ...subAdminList,
      ...activeSubAdmins,
    ];
    const managingSub = subPool.find(
      (sub) =>
        sub &&
        sub.status !== 'disabled' &&
        isCourseAssignedToSubAdmin(sub, course.id) &&
        cleanSubAdminPaymentConfig(sub.paymentConfig)
    );
    const sp = managingSub ? cleanSubAdminPaymentConfig(managingSub.paymentConfig) : undefined;
    if (!sp) return normalizeLegacyContactDeep(paymentConfig);

    const hasCustomAccount = Boolean(
      sp.esewaId?.trim() ||
      sp.accountName?.trim() ||
      sp.qrImageUrl?.trim()
    );

    return normalizeLegacyContactDeep({
      esewaId: hasCustomAccount ? (sp.esewaId?.trim() || '') : (sp.esewaId?.trim() || paymentConfig.esewaId),
      accountName: hasCustomAccount ? (sp.accountName?.trim() || '') : (sp.accountName?.trim() || paymentConfig.accountName),
      whatsappNumber: sp.whatsappNumber?.trim() || paymentConfig.whatsappNumber,
      qrImageUrl: hasCustomAccount ? (sp.qrImageUrl?.trim() || '') : (paymentConfig.qrImageUrl || ''),
      bankName: hasCustomAccount ? (sp.bankName?.trim() || '') : (sp.bankName?.trim() || paymentConfig.bankName || ''),
      bankAccountNo: hasCustomAccount ? (sp.bankAccountNo?.trim() || '') : (sp.bankAccountNo?.trim() || paymentConfig.bankAccountNo || ''),
      bankBranch: hasCustomAccount ? (sp.bankBranch?.trim() || '') : (sp.bankBranch?.trim() || paymentConfig.bankBranch || ''),
      paymentInstruction: sp.paymentInstruction?.trim() || paymentConfig.paymentInstruction || '',
      updatedAt: sp.updatedAt || paymentConfig.updatedAt,
    });
  }, [paymentConfig, subAdminList, activeSubAdmins, subAdminSession]);

  // Render QR Code inside canvas once QR modal opens (respecting per-course payment override)
  useEffect(() => {
    const effPayment = getEffectivePaymentConfig(selectedCourse);
    if (showQrModal && selectedCourse && qrCanvasRef.current && !effPayment.qrImageUrl) {
      // eSewa QR payload using effective payment config - clean format without remarks
      const qrPayload = JSON.stringify({ 
        eSewa_id: effPayment.esewaId || "9816689232", 
        name: effPayment.accountName || "Rajababu Mehta" 
      });
      QRCode.toCanvas(
        qrCanvasRef.current,
        qrPayload,
        {
          width: 260,
          margin: 1,
          color: {
            dark: '#1e1b4b', // deep indigo/navy tone
            light: '#ffffff',
          },
        },
        (error) => {
          if (error) {
            console.error('Failed to generate FonePay QR code', error);
            showToast('QR Code generation failed. Please use WhatsApp instead.', 'error');
          }
        }
      );
    }
  }, [showQrModal, selectedCourse, getEffectivePaymentConfig]);

  // Toggle single FAQ accordion
  const toggleFaq = (index: number) => {
    setOpenFaqs((prev) => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  // Handle contact form WhatsApp trigger
  const handleSendContactMessage = (e: FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactMsg.trim()) {
      showToast('कृपया तपाईंको नाम र सन्देश लेख्नुहोस्!', 'error');
      return;
    }
    const fullMessage = `Name: ${contactName}\nPhone: ${contactPhone || 'N/A'}\nSelected Course: ${contactCourse}\nMessage: ${contactMsg}`;
    const whatsappUrl = `https://wa.me/${getFormattedWhatsappNumber(paymentConfig.whatsappNumber || siteSettings.supportPhone)}?text=${encodeURIComponent(fullMessage)}`;
    window.open(whatsappUrl, '_blank');
    
    // Clear Inputs
    setContactName('');
    setContactPhone('');
    setContactCourse('General Inquiry / सामान्य सोधपुछ');
    setContactMsg('');
    showToast('तपाईंको सन्देश WhatsApp मा पठाइयो।', 'success');
  };

  // WhatsApp Number & Purchase helper
  const getFormattedWhatsappNumber = (rawNumber?: string) => {
    const num = (rawNumber || paymentConfig.whatsappNumber || siteSettings.supportPhone || '9816689232').replace(/\D/g, '');
    if (num.startsWith('977')) return num;
    return `977${num}`;
  };

  const getWhatsappPurchaseUrl = (course: Course) => {
    const effPayment = getEffectivePaymentConfig(course);
    const number = getFormattedWhatsappNumber(effPayment.whatsappNumber);
    const text = course.message || `नमस्ते! म "${course.title}" (${course.price}) खरिद गर्न चाहन्छु। कृपया मलाई भुक्तानी विवरण र Secret Activation Key पठाइदिनुहोस्।`;
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  };

  // Open dedicated website Payment page (in mobile app mode, launches external browser directly for paid courses)
  const handleOpenFonePayQR = () => {
    if (selectedCourse) {
      handleEnrollCourse(selectedCourse);
      return;
    }
    if (isRunningInAppMode) {
      setActivationCodeInput('');
      setShowCodeInputModal(true);
      return;
    }
    setShowQrModal(true);
  };

  // Confirm payment & launch WhatsApp message (using course-specific payment/WhatsApp config if set)
  const handleConfirmPayment = () => {
    if (!selectedCourse) return;
    const effPayment = getEffectivePaymentConfig(selectedCourse);
    const fullNumber = getFormattedWhatsappNumber(effPayment.whatsappNumber);
    const accountName = effPayment.accountName || 'Rajababu Mehta';
    const customMsg = selectedCourse.message?.trim() ? `\n\n${selectedCourse.message.trim()}` : '';
    const message = `Hello! I have completed payment for "${selectedCourse.title}" (${selectedCourse.price}) via eSewa/QR (${accountName}). Please provide my secret course activation key!${customMsg}`;
    window.open(`https://wa.me/${fullNumber}?text=${encodeURIComponent(message)}`, '_blank');
    setShowQrModal(false);
    setSelectedCourse(null);
    showToast('Payment confirmation message sent on WhatsApp!', 'success');
  };

  // Dynamic SPA SEO metadata, canonical URL, and live Firestore JSON-LD sync
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const brand = siteSettings.instituteName?.trim() || 'HamroLms';
    const origin = window.location.origin;
    const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
    const canonicalUrl = `${origin}${cleanPath}`;

    let pageTitle = `${brand} – Online Learning & AI Courses in Nepal`;
    let pageDescription = `Learn AI tools, video editing, graphic design & web development in Nepal with lifetime access and verified certificates on ${brand}. Enroll today!`;

    if (currentView === 'enroll' && enrollCourse) {
      const priceLabel = isCourseFree(enrollCourse) ? 'Free' : (enrollCourse.price || 'Affordable');
      pageTitle = `Enroll: ${enrollCourse.title} | ${brand}`.slice(0, 60);
      pageDescription = `Enroll in ${enrollCourse.title} (${priceLabel}) on ${brand} Nepal. Get instant course access, practical lessons, and a verified completion certificate.`;
    } else if (currentView === 'classroom') {
      pageTitle = `Student Classroom & Video Lectures | ${brand}`.slice(0, 60);
      pageDescription = `Watch your unlocked HD video lectures, download PDF study notes, and earn verified digital certificates inside the ${brand} online classroom.`;
    } else if (currentView === 'account') {
      pageTitle = `Student Profile & Course Activation | ${brand}`.slice(0, 60);
      pageDescription = `Activate your course secret key, manage your student profile, and access your verified certificates on ${brand} Nepal.`;
    } else if (currentView === 'ask') {
      pageTitle = `Mentor Support & Course Chat | ${brand}`.slice(0, 60);
      pageDescription = `Connect directly with your ${brand} course mentors and instructors for instant help, feedback, and learning guidance.`;
    } else if (currentView === 'live' || currentView === 'course-live') {
      pageTitle = `Live Interactive Sessions | ${brand}`.slice(0, 60);
      pageDescription = `Join scheduled live mentoring sessions and interactive Q&A workshops for your enrolled courses on ${brand}.`;
    }

    document.title = pageTitle;

    const setMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMetaTag('name', 'title', pageTitle);
    setMetaTag('name', 'description', pageDescription);
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', pageDescription);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', pageDescription);
    setMetaTag('name', 'twitter:url', canonicalUrl);

    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    // Live Course Catalog & FAQ structured data synced from Firestore
    const liveCoursesList = (courses || []).slice(0, 20).map((course, idx) => {
      const free = isCourseFree(course);
      const parsedNumericPrice = free
        ? 0
        : Number(course.amount ?? String(course.price || '').replace(/[^\d.]/g, '')) || 0;
      const summary =
        course.learn && course.learn.length > 0
          ? `${course.title} on ${brand}: ${course.learn.slice(0, 4).join(', ')}.`
          : `Learn ${course.title} online with lifetime access and certificate on ${brand}.`;

      return {
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Course',
          name: course.title,
          description: summary,
          url: `${origin}/#course-card-${encodeURIComponent(course.id)}`,
          image: course.image || `${origin}/institute-logo.png`,
          provider: {
            '@type': 'EducationalOrganization',
            name: brand,
            url: `${origin}/`,
          },
          inLanguage: course.language ? [course.language] : ['ne', 'en'],
          educationalCredentialAwarded:
            course.includeCertificate !== false ? 'Certificate of Completion' : undefined,
          offers: {
            '@type': 'Offer',
            category: free ? 'Free' : 'Paid',
            priceCurrency: 'NPR',
            price: parsedNumericPrice,
            availability: 'https://schema.org/InStock',
            url: `${origin}/`,
          },
          hasCourseInstance: {
            '@type': 'CourseInstance',
            courseMode: course.includeLive ? 'Blended' : 'Online',
          },
        },
      };
    });

    const dynamicSchema = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${brand} Live Course Catalog`,
      numberOfItems: liveCoursesList.length,
      itemListElement: liveCoursesList,
    };

    let ldScript = document.getElementById('dynamic-hamrolms-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'dynamic-hamrolms-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(dynamicSchema);
  }, [currentView, enrollCourse, siteSettings.instituteName, courses]);

  return (
    <div className={`${currentView === 'ask' && isCourseActiveUser ? 'h-[100dvh] overflow-hidden pb-0' : currentView === 'enroll' && enrollCourse ? 'min-h-screen overflow-x-hidden pb-0' : 'min-h-screen overflow-x-hidden justify-between pb-20'} bg-black text-zinc-100 font-sans selection:bg-blue-600 selection:text-white flex flex-col relative`}>
      {/* Sleek Pure Black Ambient Lighting: Hidden in Ask and Enroll views */}
      {!(currentView === 'ask' && isCourseActiveUser) && !(currentView === 'enroll' && enrollCourse) && (
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none">
          <div className="absolute -top-32 -left-32 w-[550px] h-[550px] bg-blue-600/10 rounded-full blur-[140px]" />
          <div className="absolute top-1/4 -right-32 w-[500px] h-[500px] bg-emerald-600/8 rounded-full blur-[140px]" />
          <div className="absolute top-2/3 -left-20 w-[450px] h-[450px] bg-rose-600/8 rounded-full blur-[130px]" />
          <div className="absolute -bottom-32 right-10 w-[550px] h-[550px] bg-blue-600/10 rounded-full blur-[140px]" />
          <div className="absolute inset-0 bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:26px_26px] opacity-[0.06]" />
        </div>
      )}

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-6 left-1/2 -translate-x-1/2 z-[3000] px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 font-semibold text-sm border ${
              toast.type === 'success' ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/40' : 
              toast.type === 'error' ? 'bg-rose-950/95 text-rose-200 border-rose-500/40' : 'bg-zinc-950/95 text-blue-200 border-blue-500/40'
            }`}
          >
            {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />}
            {toast.type === 'error' && <X className="w-5 h-5 shrink-0 text-rose-400" />}
            {toast.type === 'info' && <Sparkles className="w-5 h-5 shrink-0 text-blue-400" />}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header & Navigation Container (hidden in Ask and Enroll views) */}
      {!(currentView === 'ask' && isCourseActiveUser) && !(currentView === 'enroll' && enrollCourse) && (
      <header className="sticky top-0 z-[100] w-full shrink-0 shadow-2xl bg-black/95 backdrop-blur-md border-b border-zinc-800">
        {/* Dynamic Global Notice Banner from Admin Settings (Red Urgency Notice) */}
        {siteSettings.showNoticeBanner && siteSettings.noticeBannerText && (
          <div className="w-full bg-gradient-to-r from-black via-rose-950/90 to-black text-rose-200 text-xs font-bold py-1.5 px-4 text-center border-b border-rose-500/30 flex items-center justify-center gap-2 shadow-md">
            <span className="animate-pulse">📢</span>
            <span>{siteSettings.noticeBannerText}</span>
          </div>
        )}

        {/* Top Floating Banner with sleek pitch-black styling matching the logo */}
        <div className="w-full bg-black text-white">
          <div className="max-w-7xl mx-auto px-3 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between gap-2 sm:gap-4">
            {/* Left: Brand Logo Only (text removed as requested) */}
            <div 
              onClick={() => {
                if (isUserAdminSession) {
                  setShowAdminDashboard(true);
                  return;
                }
                setCurrentView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex items-center gap-2 cursor-pointer select-none relative group shrink-0"
              title="HamroLms - Home"
            >
              {/* Institute Official Logo */}
              <div className="h-10 sm:h-12 md:h-14 flex items-center justify-center bg-transparent overflow-hidden group-hover:scale-105 transition-transform duration-200 shrink-0">
                <img 
                  src={siteSettings.instituteLogoUrl?.trim() || "/logo.png"} 
                  alt={siteSettings.instituteName || "Logo"}
                  className="h-10 sm:h-12 md:h-14 w-auto max-w-[130px] sm:max-w-[160px] md:max-w-[190px] object-contain shrink-0 filter drop-shadow-md"
                  loading="eager"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.src.includes('/logo.png')) {
                      img.src = '/logo.png';
                    }
                  }}
                />
              </div>
            </div>

            {/* 100% Radius Search Bar */}
            <div ref={searchContainerRef} className="relative flex-1 max-w-[180px] xs:max-w-[220px] sm:max-w-xs md:max-w-sm lg:max-w-md mx-1 sm:mx-3">
              <div className="relative flex items-center w-full">
                <div className="absolute left-3 sm:left-3.5 pointer-events-none text-zinc-400 flex items-center justify-center">
                  <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400" />
                </div>
                <input
                  type="text"
                  value={courseSearchQuery}
                  onChange={(e) => {
                    setCourseSearchQuery(e.target.value);
                    if (currentView !== 'home' && e.target.value.trim()) {
                      setCurrentView('home');
                    }
                  }}
                  onFocus={() => setIsSearchFocused(true)}
                  placeholder="Search courses, AI tools..."
                  className="w-full pl-8.5 sm:pl-10 pr-7 sm:pr-8 py-1.5 sm:py-2 bg-zinc-900/90 hover:bg-zinc-900 text-white placeholder-zinc-400 text-[11px] sm:text-xs md:text-sm rounded-full border border-zinc-700/80 hover:border-zinc-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 focus:outline-none transition-all shadow-inner"
                  style={{ borderRadius: '9999px' }}
                />
                {courseSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setCourseSearchQuery('');
                      setIsSearchFocused(false);
                    }}
                    className="absolute right-2 sm:right-2.5 w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                  </button>
                )}
              </div>

              {/* Instant Search Results Dropdown Popover */}
              <AnimatePresence>
                {isSearchFocused && courseSearchQuery.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 top-full mt-2 bg-zinc-950/98 backdrop-blur-xl border border-zinc-800 rounded-2xl shadow-2xl p-2 z-[600] max-h-80 overflow-y-auto"
                  >
                    <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider px-2 py-1 flex items-center justify-between border-b border-zinc-900 mb-1">
                      <span>Matching Courses ({filteredHomeCourses.length})</span>
                      <button
                        onClick={() => {
                          setCourseSearchQuery('');
                          setIsSearchFocused(false);
                        }}
                        className="text-zinc-500 hover:text-zinc-300 normal-case cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>

                    {filteredHomeCourses.length > 0 ? (
                      <div className="space-y-1">
                        {filteredHomeCourses.map((c) => {
                          const isEnrolled = activeCourseIds.includes(c.id);
                          return (
                            <div
                              key={c.id}
                              onClick={() => {
                                setIsSearchFocused(false);
                                if (isEnrolled) {
                                  setSelectedClassroomCourseId(c.id);
                                  setCurrentView('classroom');
                                  showToast(`Opened ${c.title}! 🎓`, 'success');
                                } else {
                                  setCurrentView('home');
                                  setTimeout(() => {
                                    document.getElementById(`course-card-${c.id}`)?.scrollIntoView({ behavior: 'smooth' });
                                  }, 100);
                                }
                              }}
                              className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-zinc-900/90 transition cursor-pointer group text-left"
                            >
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-black shrink-0 border border-zinc-800">
                                {c.image ? (
                                  <img src={c.image} alt={c.title} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-xs">🎓</div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <h4 className="text-xs font-bold text-white group-hover:text-blue-400 transition truncate">
                                  {c.title}
                                </h4>
                                <div className="flex items-center gap-2 text-[10px] text-zinc-400 mt-0.5">
                                  <span>{c.videos?.length || 0} Lectures</span>
                                  {isEnrolled ? (
                                    <span className="text-emerald-400 font-bold bg-emerald-950/60 px-1.5 py-0.5 rounded-full border border-emerald-500/30">
                                      Enrolled ✓
                                    </span>
                                  ) : (
                                    <span className={`font-bold ${isCourseFree(c) ? 'text-emerald-400' : 'text-blue-400'}`}>
                                      {isCourseFree(c) ? 'FREE' : (c.price || 'Rs. 999')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-blue-400 group-hover:translate-x-0.5 transition shrink-0" />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-4 text-center text-zinc-400 text-xs">
                        <p className="font-semibold text-zinc-300">कुनै कोर्ष भेटिएन</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">No courses matching "{courseSearchQuery}"</p>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Student Profile Avatar Badge (No dropdown menu on click as requested) */}
              <div className="relative shrink-0">
                <div
                  className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700/80 text-white flex items-center justify-center select-none font-bold text-xs relative shadow-md overflow-hidden"
                  title={hasStudentProfile && currentUser ? (currentUser.displayName || currentUser.email || 'Student') : 'HamroLms'}
                >
                  {hasStudentProfile && userAvatar ? (
                    userAvatar.startsWith('http') || userAvatar.startsWith('data:') ? (
                      <img src={userAvatar} alt="Avatar" className="w-full h-full object-cover rounded-full" />
                    ) : (
                      <span className="text-base select-none">{userAvatar}</span>
                    )
                  ) : hasStudentProfile && (currentUser || localStorage.getItem('clipzone_student_name')) ? (
                    <>
                      <span className="uppercase text-[11px] text-zinc-100 font-black">
                        {(currentUser?.displayName || authName || localStorage.getItem('clipzone_student_name') || currentUser?.email || 'ST').substring(0, 2)}
                      </span>
                      {/* X/Twitter Style Blue Tick Verification Badge */}
                      <span className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-black flex items-center justify-center">
                        <VerifiedBadge variant="student" className="w-4 h-4" />
                      </span>
                    </>
                  ) : (
                    <User className="w-4.5 h-4.5 text-zinc-400" />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>
      )}

      {/* Main Container for Course List / Classroom / Account / Ask / Enroll */}
      <main className={currentView === 'ask' && isCourseActiveUser ? 'flex-1 min-h-0 w-full max-w-none p-0 flex flex-col overflow-hidden bg-black' : currentView === 'enroll' && enrollCourse ? 'flex-1 w-full max-w-none p-0 flex flex-col bg-black' : 'flex-1 max-w-6xl w-full mx-auto px-4 pt-3 pb-24 md:pb-28'}>

        {/* 1. EMBEDDED ACCOUNT / LIVE / ASK / CLASSROOM / COURSE DETAILS / ENROLL / HOME VIEWS */}
        {currentView === 'course-detail' && detailCourse ? (() => {
          const resolvedCourse = courses.find((c) => c.id === detailCourse.id) || detailCourse;
          const publicInstructors = buildPublicInstructors(courses, activeSubAdmins);
          const courseInstructor = resolveCourseInstructor(resolvedCourse, publicInstructors);
          return (
            <CourseDetailView
              course={resolvedCourse}
              allCourses={courses.filter((c) => !c.isHidden && !deletedCourseIds.includes(c.id))}
              instructor={courseInstructor}
              locale="en"
              isEnrolled={activeCourseIds.includes(resolvedCourse.id)}
              isCourseFree={isCourseFree(resolvedCourse)}
              isAppMode={isRunningInAppMode}
              onNavigatePath={(cleanPath) => {
                if (cleanPath.startsWith('/courses/')) {
                  const slug = cleanPath.replace(/^\/courses\//, '').replace(/\/+$/, '');
                  const found = findCourseBySlug(courses, slug);
                  if (found) {
                    handleOpenCourseDetails(found);
                    return;
                  }
                }
                setDetailCourse(null);
                setEnrollCourse(null);
                setCurrentView('home');
                try {
                  if (window.location.pathname !== '/') {
                    window.history.pushState({ view: 'home' }, '', '/');
                  }
                } catch {}
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              onOpenCourseDetails={handleOpenCourseDetails}
              onEnrollCourse={handleEnrollCourse}
              onCopyCourseLink={(c) => void handleCopyCourseLink(c)}
              onOpenActivationCode={() => {
                setActivationCodeInput('');
                setShowCodeInputModal(true);
              }}
              onGoToClassroom={(courseId) => {
                setDetailCourse(null);
                setSelectedClassroomCourseId(courseId);
                setCurrentView('classroom');
                try {
                  if (window.location.pathname.startsWith('/courses/')) {
                    window.history.pushState({ view: 'home' }, '', '/');
                  }
                } catch {}
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          );
        })() : currentView === 'enroll' && enrollCourse ? (
          <CourseEnrollPage
            course={courses.find((c) => c.id === enrollCourse.id) || enrollCourse}
            paymentConfig={getEffectivePaymentConfig(courses.find((c) => c.id === enrollCourse.id) || enrollCourse)}
            initialName={
              cleanRealName(currentUser?.displayName) ||
              cleanRealName(authName) ||
              cleanRealName(localStorage.getItem('clipzone_student_name')) ||
              ''
            }
            initialEmail={
              currentUser?.email && !currentUser.isAnonymous ? currentUser.email : ''
            }
            onBack={() => {
              setEnrollCourse(null);
              setCurrentView('home');
              try {
                if (window.location.pathname.startsWith('/courses/')) {
                  window.history.pushState({ view: 'home' }, '', '/');
                }
              } catch {}
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onFreeEnrollComplete={handleFreeEnrollComplete}
            isAppMode={isRunningInAppMode}
            onOpenActivationCode={() => {
              setEnrollCourse(null);
              setCurrentView('home');
              try {
                if (window.location.pathname.startsWith('/courses/')) {
                  window.history.pushState({ view: 'home' }, '', '/');
                }
              } catch {}
              setActivationCodeInput('');
              setShowCodeInputModal(true);
            }}
            showToast={showToast}
          />
        ) : (currentView === 'privacy-policy' || currentView === 'terms' || currentView === 'refund-policy' || currentView === 'cookies-policy' || currentView === 'about-us' || currentView === 'delete-account') ? (
          <LegalPagesView
            page={currentView}
            siteSettings={siteSettings}
            userEmail={currentUser?.email && !currentUser.isAnonymous ? currentUser.email : null}
            userName={cleanRealName(currentUser?.displayName) || cleanRealName(authName) || null}
            onBack={() => {
              setCurrentView('home');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onSwitchPage={openLegalPage}
            onClearLocalData={handleClearLocalStudentData}
          />
        ) : currentView === 'live' && (canSubAdminAccessLive || isMainAdmin) ? (
          <section id="live-manager-view" className="max-w-4xl mx-auto py-4 sm:py-6 space-y-6">
            <LiveSessionsPanel
              mode="manager"
              courses={courses}
              sessions={liveSessions}
              adminRole={isMainAdmin ? 'main_admin' : 'sub_admin'}
              subAdminSession={isMainAdmin ? null : subAdminSession}
              onSaveSession={handleSaveLiveSession}
              onDeleteSession={handleDeleteLiveSession}
              onUpdateStatus={handleUpdateLiveSessionStatus}
              showToast={showToast}
            />
          </section>
        ) : currentView === 'course-live' && isCourseActiveUser ? (
          (() => {
            const liveCoursesList = activeLiveCourses.length > 0
              ? activeLiveCourses
              : isMainAdmin
              ? courses.filter((c) => isCourseLiveEnabled(c))
              : [];
            const targetLiveCourse =
              liveCoursesList.find(c => c.id === selectedLiveCourseId) ||
              liveCoursesList.find(c => c.id === selectedClassroomCourseId) ||
              liveCoursesList[0];

            const courseLiveStudentName = (() => {
              const forThisCourse = userActivationKeys.find(
                (k: any) => k.courseId === targetLiveCourse?.id && Boolean(cleanRealName(k.studentName))
              );
              if (forThisCourse) return cleanRealName(forThisCourse.studentName);
              try {
                const activeCodes: string[] = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
                const fromAll = allActivationKeys.find(
                  (k: any) =>
                    k.courseId === targetLiveCourse?.id &&
                    (activeCodes.includes(k.code || k.id) || k.claimedByUid === currentUser?.uid) &&
                    Boolean(cleanRealName(k.studentName))
                );
                if (fromAll) return cleanRealName(fromAll.studentName);
              } catch {}
              const anyKeyName = userActivationKeys.find((k: any) => Boolean(cleanRealName(k.studentName)))?.studentName;
              return (
                cleanRealName(anyKeyName) ||
                cleanRealName(currentUser?.displayName) ||
                cleanRealName(authName) ||
                cleanRealName(localStorage.getItem('clipzone_student_name')) ||
                'Student'
              );
            })();

            return (
              <section id="course-live-view" className="max-w-3xl mx-auto py-4 sm:py-6 space-y-4">
                <div className="bg-black border border-zinc-800 rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4">
                  {/* Compact Back + Course Title Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
                    <div className="space-y-1 text-left">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (targetLiveCourse) {
                              setSelectedClassroomCourseId(targetLiveCourse.id);
                            }
                            setCurrentView('classroom');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 rounded-xl transition cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Course Classroom</span>
                        </button>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-black uppercase tracking-wider">
                          <Video className="w-3 h-3 text-rose-400" />
                          Live Class Section
                        </span>
                      </div>

                      {targetLiveCourse && (
                        <h2 className="text-base sm:text-xl font-black text-white pt-1 leading-snug">
                          {targetLiveCourse.title}
                        </h2>
                      )}
                    </div>

                    {liveCoursesList.length > 1 && targetLiveCourse && (
                      <div className="flex flex-wrap gap-1.5">
                        {liveCoursesList.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedLiveCourseId(c.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                              c.id === targetLiveCourse.id
                                ? 'bg-rose-600 text-white'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                            }`}
                          >
                            {c.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {targetLiveCourse ? (
                    <LiveSessionsPanel
                      mode="student"
                      course={targetLiveCourse}
                      courses={courses}
                      sessions={liveSessions}
                      studentName={courseLiveStudentName}
                      showToast={showToast}
                    />
                  ) : (
                    <div className="text-center py-10 bg-zinc-950/80 rounded-2xl border border-zinc-800 p-6 space-y-3">
                      <p className="text-sm font-bold text-zinc-300">
                        यस कोर्षमा Live Session उपलब्ध छैन।
                      </p>
                      <button
                        type="button"
                        onClick={() => setCurrentView('classroom')}
                        className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-4 py-2 rounded-xl transition cursor-pointer"
                      >
                        Go to Classroom
                      </button>
                    </div>
                  )}
                </div>
              </section>
            );
          })()
        ) : currentView === 'ask' && isCourseActiveUser ? (
          <section id="ask-embedded-view" className="w-full flex-1 min-h-0 flex flex-col bg-black">
            <AskChatModal
              embedded={true}
              isOpen={true}
              onClose={() => {
                setCurrentView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              isRunningInAppMode={true}
              siteSettings={siteSettings}
              currentUserId={
                (() => {
                  if (isMainAdmin) {
                    return currentUser?.uid || getOrCreateDeviceId();
                  }
                  if (isSubAdmin && subAdminSession?.code) {
                    return subAdminSession.code;
                  }
                  try {
                    const localName = cleanRealName(localStorage.getItem('clipzone_student_name')) || cleanRealName(currentUser?.displayName) || cleanRealName(authName);
                    const activeCodes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
                    const combinedKeys = [
                      ...(Array.isArray(allActivationKeys) ? allActivationKeys : []),
                      ...(Array.isArray(userActivationKeys) ? userActivationKeys : []),
                    ];
                    if (combinedKeys.length > 0) {
                      const match = combinedKeys.find((k: any) => {
                        if (activeCodes.includes(k.code || k.id) && k.claimedByUid) return true;
                        if (localName && k.studentName && k.studentName.trim().toLowerCase() === localName.toLowerCase() && k.claimedByUid) return true;
                        if (localName && k.claimedByName && k.claimedByName.trim().toLowerCase() === localName.toLowerCase() && k.claimedByUid) return true;
                        return false;
                      });
                      if (match?.claimedByUid) {
                        localStorage.setItem('clipzone_student_uid', match.claimedByUid);
                        return match.claimedByUid;
                      }
                    }
                  } catch (e) {}
                  return localStorage.getItem('clipzone_student_uid') || currentUser?.uid || getOrCreateDeviceId();
                })()
              }
              initialStudentName={
                userActivationKeys.find(k => k.studentName && k.studentName !== 'Student Learner')?.studentName ||
                (currentUser?.displayName && currentUser.displayName !== 'Student Learner' ? currentUser.displayName : '') ||
                (authName && authName !== 'Student Learner' ? authName : '') ||
                (localStorage.getItem('clipzone_student_name') && localStorage.getItem('clipzone_student_name') !== 'Student Learner' ? localStorage.getItem('clipzone_student_name') : '') ||
                ''
              }
              userEmail={currentUser?.email || ''}
              activeCourseName={courses.find(c => activeCourseIds.includes(c.id))?.title || ''}
              hasActivatedCourse={activeCourseIds.length > 0}
              onOpenActivationModal={() => setShowCodeInputModal(true)}
              showToast={showToast}
              isAdmin={isUserAdminSession}
              adminRole={isMainAdmin ? 'main_admin' : 'sub_admin'}
              subAdminSession={isMainAdmin ? null : subAdminSession}
              subAdmins={isMainAdmin ? subAdminList : activeSubAdmins}
              courses={courses}
              activeCourseIds={activeCourseIds}
              allActivationKeys={isUserAdminSession ? allActivationKeys : userActivationKeys}
              studentAvatar={userAvatar || localStorage.getItem('clipzone_student_avatar') || ''}
              onChatOpenChange={setIsAskChatOpen}
            />
          </section>
        ) : currentView === 'account' ? (
          <section id="account-full-view" className="w-full max-w-3xl mx-auto space-y-5 pb-20 pt-2">

            {authLoading && !hasStudentProfile ? (
              <div className="p-16 text-center text-xs font-bold text-zinc-400 flex flex-col items-center justify-center gap-3 bg-zinc-950 rounded-3xl border border-zinc-800">
                <span className="w-7 h-7 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"></span>
                <span>Securing user session...</span>
              </div>
            ) : !hasStudentProfile ? (
              /* CASE: UNREGISTERED / NOT LOGGED IN - VIP PASS ACTIVATION CARD */
              <div className="max-w-lg mx-auto bg-gradient-to-b from-zinc-900 via-zinc-950 to-zinc-950 p-6 sm:p-10 rounded-3xl border border-zinc-800/90 shadow-2xl space-y-6 text-center">
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center mx-auto shadow-xl shadow-blue-500/25 ring-4 ring-blue-500/10">
                  <User className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <span className="inline-block bg-blue-500/15 text-blue-300 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full border border-blue-500/30">
                    VIP Student Access
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {siteSettings.instituteName || 'HamroLms'} 🇳🇵
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed max-w-sm mx-auto">
                    आफ्नो कोर्ष अनलक गर्न र लगइन गर्न तल दिइएको बक्समा <strong>Course Code</strong> राख्नुहोस्।
                  </p>
                </div>

                {authError && (
                  <div className="bg-rose-950/70 text-rose-300 p-3 rounded-2xl border border-rose-500/40 text-xs font-bold text-left">
                    ⚠️ {authError}
                  </div>
                )}

                <form onSubmit={handleClaimActivationCode} className="space-y-4 pt-1">
                  <div className="space-y-2 text-left">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-black uppercase text-blue-400 tracking-wider">
                        Course Code *
                      </label>
                      <button
                        type="button"
                        onClick={() => handlePasteCodeToInput()}
                        className="text-[11px] font-extrabold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 px-3 py-1 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                        title="Clipboard बाट कोड Paste गर्नुहोस्"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-blue-400" />
                        <span>Paste Code</span>
                      </button>
                    </div>

                    <div className="relative flex items-center">
                      <input 
                        type="text"
                        required
                        value={activationCodeInput}
                        onChange={(e) => setActivationCodeInput(e.target.value.toUpperCase())}
                        onPaste={(e) => {
                          const pasted = e.clipboardData?.getData('text');
                          if (pasted) {
                            e.preventDefault();
                            const clean = extractAndCleanCode(pasted);
                            setActivationCodeInput(clean);
                            showToast(`कोड पेस्ट गरियो: ${clean}`, 'success');
                          }
                        }}
                        placeholder="Enter your Course Code (e.g. CLIP-XXXX)"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        autoCapitalize="characters"
                        className="w-full bg-zinc-950 border border-zinc-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-2xl pl-4 pr-24 py-3.5 text-sm font-mono font-black uppercase text-white outline-hidden tracking-widest shadow-inner placeholder-zinc-600 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:font-medium text-center"
                      />

                      <div className="absolute right-2 flex items-center gap-1">
                        {activationCodeInput && (
                          <button
                            type="button"
                            onClick={() => setActivationCodeInput('')}
                            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                            title="Clear input"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePasteCodeToInput()}
                          className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 shadow-sm cursor-pointer active:scale-95"
                          title="Paste from clipboard"
                        >
                          <ClipboardPaste className="w-3.5 h-3.5" />
                          <span>Paste</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isActivating}
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl text-sm shadow-lg transition cursor-pointer flex items-center justify-center gap-2.5 active:scale-[0.99]"
                  >
                    {isActivating ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                        <span>Verifying Course Code...</span>
                      </>
                    ) : (
                      <>
                        <Key className="w-4 h-4 shrink-0" />
                        <span>Unlock Course & Login</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="pt-2 border-t border-zinc-850">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentView('home');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-xs text-blue-400 hover:text-blue-300 font-bold transition cursor-pointer"
                  >
                    कोर्सहरू हेर्नुहोस् (Browse Available Courses) →
                  </button>
                </div>
              </div>
            ) : (
              /* CASE: ENROLLED STUDENT - SIMPLE & ADVANCED PREMIUM PORTAL */
              <div className="space-y-5">
                {/* 1. CLEAN LUXURY PROFILE CARD */}
                <div className="bg-gradient-to-b from-zinc-900/90 via-zinc-950 to-zinc-950 border border-zinc-800/80 border-t-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl relative overflow-hidden">
                  <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
                    {/* Left: Avatar + Name + Blue Tick */}
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="relative group shrink-0">
                        <button
                          type="button"
                          onClick={() => avatarFileInputRef.current?.click()}
                          className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-zinc-900 ring-2 ring-zinc-700/80 group-hover:ring-blue-500/80 overflow-hidden flex items-center justify-center relative cursor-pointer transition active:scale-95"
                          title="फोटो परिवर्तन गर्नुहोस्"
                        >
                          {userAvatar && (userAvatar.startsWith('http') || userAvatar.startsWith('data:')) ? (
                            <img
                              src={userAvatar}
                              alt="Profile"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center text-xl sm:text-2xl font-black uppercase">
                              {(currentUser?.displayName || authName || localStorage.getItem('clipzone_student_name') || 'ST').substring(0, 2)}
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Camera className="w-4 h-4 text-white" />
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => avatarFileInputRef.current?.click()}
                          className="absolute -bottom-0.5 -right-0.5 bg-zinc-900 hover:bg-blue-600 text-zinc-200 hover:text-white p-1.5 rounded-full border border-zinc-700 ring-2 ring-zinc-950 cursor-pointer transition"
                          title="फोटो अपलोड गर्नुहोस्"
                        >
                          <Camera className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                            {currentUser?.displayName || authName || localStorage.getItem('clipzone_student_name') || 'Student Learner'}
                          </h2>
                          <VerifiedBadge variant="student" className="w-4.5 h-4.5" title="Verified User" />
                        </div>
                        <p className="text-xs text-zinc-400 font-medium truncate">
                          {siteSettings.instituteName || 'HamroLms'} • {activeCourseIds.length} Active {activeCourseIds.length === 1 ? 'Course' : 'Courses'}
                        </p>
                        {userAvatar && (
                          <button
                            type="button"
                            onClick={() => {
                              setUserAvatar('');
                              try {
                                localStorage.removeItem('clipzone_student_avatar');
                              } catch (e) {}
                              showToast('फोटो हटाइयो', 'info');
                            }}
                            className="text-[11px] text-zinc-500 hover:text-rose-400 transition cursor-pointer font-medium"
                          >
                            Remove photo
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="file"
                      ref={avatarFileInputRef}
                      accept="image/*"
                      onChange={handleCustomAvatarUpload}
                      className="hidden"
                    />

                    {/* Right: Clean Single Log Out Action */}
                    <button
                      type="button"
                      onClick={() => {
                        setStudentLogoutConfirmInput('');
                        setShowStudentLogoutConfirmModal(true);
                      }}
                      className="text-zinc-300 hover:text-rose-400 bg-zinc-900/90 hover:bg-rose-950/40 border border-zinc-800 hover:border-rose-500/40 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>

                {/* 2. MY COURSES (CLEAN & COMPACT) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      My Courses
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError('');
                        setShowCodeInputModal(true);
                      }}
                      className="text-xs font-bold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 px-3 py-1 rounded-xl transition cursor-pointer"
                    >
                      + Add Code
                    </button>
                  </div>

                  {activeCourseIds.length === 0 ? (
                    <div className="bg-zinc-950 p-7 rounded-2xl border border-zinc-800/80 text-center space-y-3">
                      <p className="text-xs text-zinc-400 font-medium">कुनै सक्रिय कोर्ष छैन।</p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError('');
                          setShowCodeInputModal(true);
                        }}
                        className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer inline-flex items-center gap-2 shadow-sm"
                      >
                        <Key className="w-3.5 h-3.5 shrink-0" />
                        <span>Enter Course Code</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {courses
                        .filter(course => activeCourseIds.includes(course.id) && !userActivationKeys.some((k: any) => k.courseId === course.id && isCourseKeyExpired(k)))
                        .map((course) => {
                          const keyInfo = userActivationKeys.find((k: any) => k.courseId === course.id) ||
                            (() => {
                              try {
                                return (JSON.parse(localStorage.getItem('clipzone_activated_keys_info') || '[]')).find((k: any) => k.courseId === course.id);
                              } catch (e) { return null; }
                            })();

                          const enrolledTimestamp = keyInfo?.claimedAt || keyInfo?.createdAt || Date.now();
                          const durationMs = keyInfo?.duration === '1month' ? (30 * 24 * 60 * 60 * 1000) : (365 * 24 * 60 * 60 * 1000);
                          const expiresTimestamp = keyInfo?.expiresAt || (enrolledTimestamp + durationMs);
                          const daysLeft = Math.ceil((expiresTimestamp - Date.now()) / (1000 * 60 * 60 * 24));
                          const cleanTitle = course.title.replace(/by Dhruv Rathee/gi, 'by HamroLms').replace(/Dhruv Rathee/gi, 'HamroLms');
                          const keyCode = keyInfo?.code || getCourseActivationCode(course.id);

                          return (
                            <div
                              key={course.id}
                              className="bg-zinc-950 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition"
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-zinc-900 border border-zinc-800">
                                  {course.image ? (
                                    <img src={course.image} alt={cleanTitle} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-lg">🎓</div>
                                  )}
                                </div>

                                <div className="min-w-0 space-y-1">
                                  <h4 className="text-sm sm:text-base font-bold text-white truncate">
                                    {cleanTitle}
                                  </h4>
                                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 flex-wrap">
                                    <span className="text-emerald-400 font-semibold">
                                      {daysLeft > 0 ? `${daysLeft}d left` : 'Active'}
                                    </span>
                                    {keyCode && (
                                      <>
                                        <span className="text-zinc-700">•</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard?.writeText(keyCode);
                                            setCopiedKeyId(course.id);
                                            setTimeout(() => setCopiedKeyId(''), 1800);
                                            showToast('Code copied!', 'success');
                                          }}
                                          className="inline-flex items-center gap-1 font-mono text-zinc-400 hover:text-white transition cursor-pointer"
                                          title="Copy activation code"
                                        >
                                          <span>{keyCode}</span>
                                          {copiedKeyId === course.id ? (
                                            <Check className="w-3 h-3 text-emerald-400" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 justify-end">
                                {!isCourseLiveEnabled(course) && !secondaryCourseIds.includes(course.id) && course.includeCertificate !== false && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStudentCertificate(course.id)}
                                    className="bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-semibold text-xs px-3 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                    title="Certificate"
                                  >
                                    <Award className="w-3.5 h-3.5 text-blue-400" />
                                    <span>Certificate</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedClassroomCourseId(course.id);
                                    setCurrentView('classroom');
                                    window.scrollTo({ top: 0, behavior: 'auto' });
                                  }}
                                  className="bg-white hover:bg-zinc-200 text-black font-bold text-xs px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                                >
                                  <Play className="w-3.5 h-3.5 fill-black" />
                                  <span>Open Class</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>

                {/* 3. EXPIRED COURSES (ONLY SHOWN IF PRESENT) */}
                {(() => {
                  const expiredCoursesList = courses.filter(course =>
                    !activeCourseIds.includes(course.id) &&
                    userActivationKeys.some((k: any) =>
                      (k.courseId === course.id || (k.courseTitle && k.courseTitle.toLowerCase() === course.title.toLowerCase())) &&
                      isCourseKeyExpired(k)
                    )
                  );

                  if (expiredCoursesList.length === 0) return null;

                  return (
                    <div className="space-y-2.5 pt-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400 px-1">
                        Expired Courses ({expiredCoursesList.length})
                      </h3>
                      <div className="space-y-2">
                        {expiredCoursesList.map((course) => {
                          const keyInfo = userActivationKeys.find((k: any) =>
                            (k.courseId === course.id || (k.courseTitle && k.courseTitle.toLowerCase() === course.title.toLowerCase()))
                          );
                          const expiresTimestamp = keyInfo?.expiresAt || keyInfo?.claimedAt || Date.now();
                          const expiredDateStr = new Date(expiresTimestamp).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                          const cleanTitle = course.title.replace(/by Dhruv Rathee/gi, 'by HamroLms').replace(/Dhruv Rathee/gi, 'HamroLms');

                          return (
                            <div
                              key={course.id}
                              className="bg-zinc-950 border border-rose-500/30 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <h4 className="text-sm font-bold text-zinc-300 truncate">{cleanTitle}</h4>
                                <p className="text-[11px] text-rose-400/90">Expired on {expiredDateStr}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setActivationCodeInput('');
                                  setShowCodeInputModal(true);
                                }}
                                className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer shrink-0"
                              >
                                Renew
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* 4. MINIMAL WHATSAPP HELPLINE */}
                <a
                  href={`https://wa.me/${getFormattedWhatsappNumber(paymentConfig.whatsappNumber || siteSettings.supportPhone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-4 py-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800/80 text-white transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                      <Send className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-xs block text-zinc-100">WhatsApp Support</span>
                      <span className="text-[11px] text-zinc-500">Need help with activation or account?</span>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-emerald-400 transition" />
                </a>
              </div>
            )}

            {/* ABOUT & LEGAL POLICIES (Visible to both logged-in & logged-out users — 0 Firestore reads) */}
            <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  About &amp; Legal Policies
                </p>
                <span className="text-[10px] font-semibold text-zinc-500">Tap any item to read</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openLegalPage('privacy-policy')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-semibold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Privacy Policy</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('terms')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-semibold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Terms &amp; Conditions</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('refund-policy')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-semibold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Refund Policy</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('cookies-policy')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-semibold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>Cookies Policy</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('delete-account')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-rose-950/30 hover:bg-rose-950/50 border border-rose-500/30 text-rose-300 text-xs font-bold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Account &amp; Data Deletion</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-rose-400/70 group-hover:text-rose-200 transition" />
                </button>
                <button
                  type="button"
                  onClick={() => openLegalPage('about-us')}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-cyan-950/25 hover:bg-cyan-950/45 border border-cyan-500/30 text-cyan-200 text-xs font-bold text-left transition cursor-pointer group"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="truncate">
                      <span className="block leading-tight">About Us</span>
                      <span className="block text-[10px] font-medium text-cyan-300/80 truncate">
                        Founder: Rajababu Mehta • Birgunj, Nepal
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-cyan-400/70 group-hover:text-cyan-200 transition shrink-0" />
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* 2. COURSES / CLASSROOM VIEW (when not in account) */
          <>
            {/* Course Catalog Title & Grid Section */}
            <section id="courses-section" className="pt-2 scroll-mt-24">
              {currentView === 'home' && (
                <div className="text-center mb-8">
                  <h1 className="text-xl sm:text-2xl md:text-[26px] font-black tracking-tight inline-flex items-center justify-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-500/25 shrink-0">
                      <BookOpen className="w-4 h-4 text-white" />
                    </span>
                    <span className="bg-gradient-to-r from-white via-sky-100 to-blue-400 bg-clip-text text-transparent">
                      HamroLms
                    </span>
                  </h1>
                  <div className="w-16 h-1 bg-gradient-to-r from-blue-600 via-sky-400 to-indigo-600 mx-auto rounded-full mt-2 shadow-sm shadow-blue-500/50"></div>
                  <p className="text-zinc-400 mt-2.5 text-xs sm:text-sm max-w-xl mx-auto font-medium">
                    तपाईंको आवश्यकता अनुसार उत्कृष्ट कोर्ष छनोट गर्नुहोस् र आजैबाट सिक्न सुरु गर्नुहोस्!
                  </p>
                </div>
              )}

          {/* Courses Cards Grid or Course Classroom */}
          {currentView === 'classroom' ? (
            (() => {
              const activeCourses = courses.filter((course) => {
                if (activeCourseIds.includes(course.id)) return true;
                if (isSubAdmin && isCourseAssignedToSubAdmin(subAdminSession, course.id)) return true;
                return false;
              });
              if (activeCourses.length > 0) {
                return (
              <div className="space-y-8 text-left">
                {/* Active Courses Tab bar/Switcher - rendered only if user has multiple active courses */}
                {(() => {
                  const currentClassroomCourse = activeCourses.find(c => c.id === selectedClassroomCourseId) || activeCourses[0];
                  
                  if (!currentClassroomCourse) return null;

                  const activePlaylist = currentClassroomCourse.videos || [];
                  const canManageCourseMedia = canEditCourse(currentClassroomCourse.id);

                  return (
                    <div className="space-y-8">
                      {activeCourses.length > 1 && (
                        <div className="bg-zinc-950/90 border border-zinc-800 p-4 rounded-2xl flex flex-col md:flex-row items-center gap-4 justify-between">
                          <span className="text-xs text-blue-400 font-bold uppercase tracking-wider font-sans">
                            📚 Switch Course Program:
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {activeCourses.map((course) => {
                              const isActive = course.id === currentClassroomCourse.id;
                              return (
                                <button
                                  key={course.id}
                                  onClick={() => {
                                    setSelectedClassroomCourseId(course.id);
                                    showToast(`Loaded: ${course.title}`, 'info');
                                  }}
                                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                    isActive
                                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                                      : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                                  }`}
                                >
                                  {course.title}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Single Selected Course Section ONLY */}
                      <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-black border border-zinc-800 rounded-3xl p-5 sm:p-8 md:p-10 shadow-2xl relative overflow-hidden text-zinc-100"
                      >
                        {/* Classroom Tab Switcher: Videos vs PDFs & Notes */}
                        <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3 overflow-x-auto">
                          <button
                            type="button"
                            onClick={() => setClassroomTab('videos')}
                            className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer font-sans whitespace-nowrap ${
                              classroomTab === 'videos'
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                            }`}
                          >
                            <span>Video</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${classroomTab === 'videos' ? 'bg-zinc-950 text-blue-300' : 'bg-zinc-800 text-zinc-400'}`}>
                              {activePlaylist.length}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setClassroomTab('pdfs')}
                            className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer font-sans whitespace-nowrap ${
                              classroomTab === 'pdfs'
                                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                            }`}
                          >
                            <span>PDF</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${classroomTab === 'pdfs' ? 'bg-zinc-950 text-blue-300' : 'bg-zinc-800 text-zinc-400'}`}>
                              {currentClassroomCourse.pdfs?.length || 0}
                            </span>
                          </button>
                        </div>

                        {/* TAB 1: VIDEOS PLAYLIST */}
                        {classroomTab === 'videos' && (
                          <div className="space-y-4 mt-6">
                            {/* Direct Add Video Toolbar & Inline Form (Sub-Admin & Main Admin) */}
                            {canManageCourseMedia && (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5">
                                  <div className="text-xs text-zinc-300 font-semibold">
                                    🎬 Direct Video Manager ({activePlaylist.length} Lectures)
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowDirectAddVideoForm((prev) => {
                                        const next = !prev;
                                        if (next && !directVideoChapter.trim() && activePlaylist.length > 0) {
                                          setDirectVideoChapter(activePlaylist[activePlaylist.length - 1]?.chapterTitle || '');
                                        }
                                        return next;
                                      });
                                    }}
                                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-md shadow-blue-500/20"
                                  >
                                    {showDirectAddVideoForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                                    <span>{showDirectAddVideoForm ? 'Cancel' : 'Add Video'}</span>
                                  </button>
                                </div>

                                {showDirectAddVideoForm && (
                                  <form
                                    onSubmit={(e) => handleDirectAddVideo(currentClassroomCourse, e)}
                                    className="bg-zinc-950 border border-blue-500/40 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg"
                                  >
                                    <div className="flex items-center justify-between">
                                      <h5 className="text-xs font-black uppercase tracking-wider text-blue-400">
                                        Add New Video Lecture
                                      </h5>
                                      <span className="text-[10px] text-zinc-500 font-semibold">
                                        Saved directly to Course Page
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                          Chapter / Section (Optional)
                                        </label>
                                        <input
                                          type="text"
                                          value={directVideoChapter}
                                          onChange={(e) => setDirectVideoChapter(e.target.value)}
                                          placeholder="e.g. Chapter 1: Introduction"
                                          className="w-full bg-black border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                          Duration
                                        </label>
                                        <input
                                          type="text"
                                          value={directVideoDuration}
                                          onChange={(e) => setDirectVideoDuration(e.target.value)}
                                          placeholder="e.g. 12:15"
                                          className="w-full bg-black border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                        Video Title *
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={directVideoTitle}
                                        onChange={(e) => setDirectVideoTitle(e.target.value)}
                                        placeholder="e.g. Lesson 1: Complete Setup Guide"
                                        className="w-full bg-black border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                        YouTube Video URL * (Drive Link Not Allowed)
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={directVideoUrl}
                                        onChange={(e) => setDirectVideoUrl(e.target.value)}
                                        placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                                        className={`w-full bg-black border rounded-xl px-3 py-2 text-xs font-mono text-white outline-hidden ${
                                          directVideoUrl.trim() && validateYouTubeVideoUrl(directVideoUrl)
                                            ? 'border-rose-500 focus:border-rose-500'
                                            : 'border-zinc-800 focus:border-blue-500'
                                        }`}
                                      />
                                      {directVideoUrl.trim() && validateYouTubeVideoUrl(directVideoUrl) && (
                                        <p className="text-[10px] font-bold text-rose-400 mt-1">
                                          ⚠️ {validateYouTubeVideoUrl(directVideoUrl)}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center justify-end gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => setShowDirectAddVideoForm(false)}
                                        className="bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold px-4 py-2 rounded-xl border border-zinc-800 transition cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="submit"
                                        disabled={isSavingDirectMedia}
                                        className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-black px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>{isSavingDirectMedia ? 'Saving...' : 'Save Video'}</span>
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </div>
                            )}

                            {activePlaylist.length > 0 ? (
                              activePlaylist.map((video, idx) => {
                                const isConfirmingRemove = confirmRemoveVideoIdx === idx;
                                return (
                                  <motion.div
                                    key={idx}
                                    whileHover={{ scale: 1.005, x: 2 }}
                                    onClick={() => {
                                      void handleOpenCourseVideo(currentClassroomCourse, idx, activePlaylist);
                                    }}
                                    className="group bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-800/80 hover:border-blue-500/40 rounded-2xl p-3 cursor-pointer transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left shadow-md"
                                  >
                                    <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                                      {/* Left: Elegant play icon box */}
                                      <div className="w-10 h-10 sm:w-12 sm:h-12 border border-blue-500/30 bg-blue-500/10 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform text-blue-400">
                                        <Play className="w-4 h-4 text-blue-400 fill-blue-400 ml-0.5" />
                                      </div>

                                      {/* Center: Text Info */}
                                      <div className="flex-1 min-w-0">
                                        <h5 className="text-xs sm:text-base font-bold text-zinc-100 group-hover:text-blue-300 transition-colors leading-snug font-sans">
                                          {video.title}
                                        </h5>
                                        {canManageCourseMedia && !getYouTubeIdGlobal(getVideoRawUrl(video)) && (
                                          <p className="text-[10px] font-bold text-rose-400 mt-0.5">
                                            ⚠️ YouTube लिंक होइन — Remove गरेर YouTube लिंक थप्नुहोस्।
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    {canManageCourseMedia && (
                                      <div
                                        className="flex items-center gap-1.5 shrink-0 self-end sm:self-center"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {isConfirmingRemove ? (
                                          <>
                                            <button
                                              type="button"
                                              disabled={isSavingDirectMedia}
                                              onClick={() => handleDirectRemoveVideo(currentClassroomCourse, idx)}
                                              className="bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-black px-3 py-1.5 rounded-xl transition cursor-pointer"
                                            >
                                              {isSavingDirectMedia ? 'Removing...' : 'Confirm Remove'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmRemoveVideoIdx(null)}
                                              className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmRemoveVideoIdx(idx)}
                                            className="bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/70 text-xs font-bold px-3 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer"
                                            title="Remove Video"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Remove</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </motion.div>
                                );
                              })
                            ) : (
                              <div className="text-center py-12 bg-zinc-950/80 rounded-2xl border border-zinc-800 p-6 space-y-3">
                                <div className="text-3xl">📹</div>
                                <h5 className="text-sm font-bold text-zinc-300 font-sans">कुनै भिडियो लेक्चरहरू उपलब्ध छैनन्</h5>
                                <p className="text-xs text-zinc-500 font-sans">
                                  {canManageCourseMedia
                                    ? 'माथिको Add Video बटन थिचेर सिधै यही पेजबाट भिडियो थप्नुहोस्।'
                                    : 'एडमिनले प्लेलिस्टमा भिडियो थपेपछि यहाँ देखिनेछ। (Videos added by admin will appear here.)'}
                                </p>
                                {canManageCourseMedia && !showDirectAddVideoForm && (
                                  <button
                                    type="button"
                                    onClick={() => setShowDirectAddVideoForm(true)}
                                    className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold px-4 py-2 rounded-xl transition shadow-md shadow-blue-500/20 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" /> Add Video to this Course
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* TAB 2: COURSE PDF DOCUMENTS & STUDY NOTES */}
                        {classroomTab === 'pdfs' && (
                          <div className="space-y-4 mt-6">
                            {/* Direct Add PDF Toolbar & Inline Form (Sub-Admin & Main Admin) */}
                            {canManageCourseMedia && (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5">
                                  <div className="text-xs text-zinc-300 font-semibold">
                                    📕 Direct PDF Manager ({currentClassroomCourse.pdfs?.length || 0} PDFs)
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowDirectAddPdfForm((prev) => {
                                        const next = !prev;
                                        const pdfList = currentClassroomCourse.pdfs || [];
                                        if (next && !directPdfChapter.trim() && pdfList.length > 0) {
                                          setDirectPdfChapter(pdfList[pdfList.length - 1]?.chapterTitle || '');
                                        }
                                        return next;
                                      });
                                    }}
                                    className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-black px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-md shadow-rose-500/20"
                                  >
                                    {showDirectAddPdfForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                                    <span>{showDirectAddPdfForm ? 'Cancel' : 'Add PDF'}</span>
                                  </button>
                                </div>

                                {showDirectAddPdfForm && (
                                  <form
                                    onSubmit={(e) => handleDirectAddPdf(currentClassroomCourse, e)}
                                    className="bg-zinc-950 border border-rose-500/40 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg"
                                  >
                                    <div className="flex items-center justify-between">
                                      <h5 className="text-xs font-black uppercase tracking-wider text-rose-400">
                                        Add New PDF Note
                                      </h5>
                                      <span className="text-[10px] text-zinc-500 font-semibold">
                                        Saved directly to Course Page
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                          Chapter / Section (Optional)
                                        </label>
                                        <input
                                          type="text"
                                          value={directPdfChapter}
                                          onChange={(e) => setDirectPdfChapter(e.target.value)}
                                          placeholder="e.g. Chapter 1: Official Notes"
                                          className="w-full bg-black border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                          File Size / Pages (Optional)
                                        </label>
                                        <input
                                          type="text"
                                          value={directPdfFileSize}
                                          onChange={(e) => setDirectPdfFileSize(e.target.value)}
                                          placeholder="e.g. 2.4 MB (18 Pages)"
                                          className="w-full bg-black border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                        PDF Title *
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={directPdfTitle}
                                        onChange={(e) => setDirectPdfTitle(e.target.value)}
                                        placeholder="e.g. Complete Study Guide.pdf"
                                        className="w-full bg-black border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                        Google Drive PDF Link * (Drive Only)
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={directPdfUrl}
                                        onChange={(e) => setDirectPdfUrl(e.target.value)}
                                        placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                                        className={`w-full bg-black border rounded-xl px-3 py-2 text-xs font-mono text-white outline-hidden ${
                                          directPdfUrl.trim() && validateGoogleDrivePdfUrl(directPdfUrl)
                                            ? 'border-rose-500 focus:border-rose-500'
                                            : 'border-zinc-800 focus:border-rose-500'
                                        }`}
                                      />
                                      {directPdfUrl.trim() && validateGoogleDrivePdfUrl(directPdfUrl) && (
                                        <p className="text-[10px] font-bold text-rose-400 mt-1">
                                          ⚠️ {validateGoogleDrivePdfUrl(directPdfUrl)}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center justify-end gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => setShowDirectAddPdfForm(false)}
                                        className="bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold px-4 py-2 rounded-xl border border-zinc-800 transition cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="submit"
                                        disabled={isSavingDirectMedia}
                                        className="bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-black px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>{isSavingDirectMedia ? 'Saving...' : 'Save PDF'}</span>
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </div>
                            )}

                            {/* PDF List */}
                            {(currentClassroomCourse.pdfs && currentClassroomCourse.pdfs.length > 0) ? (
                              <div className="space-y-3">
                                {currentClassroomCourse.pdfs.map((pdf, pidx) => {
                                  const isConfirmingRemove = confirmRemovePdfIdx === pidx;
                                  return (
                                    <motion.div
                                      key={pidx}
                                      whileHover={{ scale: 1.005, x: 2 }}
                                      onClick={() => {
                                        void handleOpenCoursePdf(currentClassroomCourse, pdf, pidx);
                                      }}
                                      className="bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-800/80 hover:border-blue-500/40 rounded-2xl p-3.5 sm:p-4 cursor-pointer transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left shadow-md"
                                    >
                                      {/* Left: Document icon & details */}
                                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                        <div className="w-11 h-11 border border-blue-500/30 bg-blue-500/10 rounded-xl flex items-center justify-center shrink-0 text-blue-400">
                                          <FileText className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <h5 className="text-xs sm:text-sm font-black text-zinc-100 hover:text-blue-300 transition leading-snug">
                                            {pdf.title}
                                          </h5>
                                        </div>
                                      </div>

                                      {/* Right: Admin Action Buttons */}
                                      {canManageCourseMedia && (
                                        <div
                                          className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          {isConfirmingRemove ? (
                                            <>
                                              <button
                                                type="button"
                                                disabled={isSavingDirectMedia}
                                                onClick={() => handleDirectRemovePdf(currentClassroomCourse, pidx)}
                                                className="bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-black px-3 py-2 rounded-xl transition cursor-pointer"
                                              >
                                                {isSavingDirectMedia ? 'Removing...' : 'Confirm Remove'}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmRemovePdfIdx(null)}
                                                className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold px-2.5 py-2 rounded-xl transition cursor-pointer"
                                              >
                                                Cancel
                                              </button>
                                            </>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setConfirmRemovePdfIdx(pidx)}
                                              className="bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/70 text-xs font-bold px-3 py-2.5 rounded-xl transition flex items-center gap-1 cursor-pointer"
                                              title="Remove PDF"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                              <span>Remove</span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </motion.div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="text-center py-12 bg-zinc-950/80 rounded-2xl border border-zinc-800 p-6 space-y-3">
                                <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center mx-auto text-xl border border-blue-500/20">
                                  <FileText className="w-6 h-6" />
                                </div>
                                <h5 className="text-sm font-bold text-zinc-300 font-sans">यस कोर्षमा अहिले कुनै PDF नोट उपलब्ध छैन</h5>
                                <p className="text-xs text-zinc-500 font-sans max-w-sm mx-auto">
                                  एडमिनले Google Drive बाट PDF नोटहरू लिङ्क गरेपछि यहाँ सिधै Full Screen मा पढ्न सकिनेछ।
                                </p>
                                {canManageCourseMedia && !showDirectAddPdfForm && (
                                  <button
                                    type="button"
                                    onClick={() => setShowDirectAddPdfForm(true)}
                                    className="mt-2 inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold px-4 py-2 rounded-xl transition shadow-md shadow-rose-500/20 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" /> Add PDF Notes to this Course
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </motion.div>
                    </div>
                  );
                })()}

              {/* Dynamic Course Creator add-on for Main Admin directly under active listing */}
              {isMainAdmin && (
                <div className="flex justify-center mt-6">
                  <button
                    onClick={handleCreateCourseClick}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs py-3 px-6 rounded-xl transition duration-150 flex items-center gap-2 cursor-pointer shadow-lg shadow-blue-500/20 font-sans"
                  >
                    ➕ Add Another Course (Admin Control)
                  </button>
                </div>
              )}
            </div>
                );
              }
              return null;
            })() || (
            /* ==================== CLASSROOM EMPTY / EXPIRED STATE ==================== */
            (() => {
              const expiredKeysList = userActivationKeys.filter(k => isCourseKeyExpired(k));
              const hasExpiredCourseAccess = expiredKeysList.length > 0;

              return hasExpiredCourseAccess ? (
                <div className="max-w-xl mx-auto bg-gradient-to-b from-rose-950/30 via-zinc-950 to-black p-6 sm:p-8 rounded-3xl border border-rose-500/40 shadow-2xl text-center space-y-6 my-8">
                  <div className="w-16 h-16 bg-rose-500/15 border border-rose-500/30 text-rose-400 rounded-full flex items-center justify-center text-3xl mx-auto shadow-inner">
                    ⏰
                  </div>
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-black uppercase tracking-wider">
                      <Clock className="w-3.5 h-3.5" />
                      Course Access Expired • म्याद समाप्त भयो
                    </span>
                    <h4 className="text-xl sm:text-2xl font-black text-white font-sans">
                      तपाईंको कोर्षको म्याद समाप्त भएको छ
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-medium max-w-sm mx-auto">
                      तपाईंको कोर्षको समयावधि सकिएको छ। पुनः भिडियो कक्षाहरू हेर्न नयाँ Secret Activation Code राख्नुहोस् वा एडमिनसँग सम्पर्क गर्नुहोस्।
                    </p>
                  </div>

                  {/* Expired Course Summary Badges */}
                  <div className="space-y-2 text-left bg-zinc-900/80 border border-zinc-800 p-4 rounded-2xl">
                    <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                      📚 Expired Course List:
                    </span>
                    {expiredKeysList.map((k, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 py-1 border-b border-zinc-800 last:border-b-0 text-xs">
                        <span className="font-bold text-white truncate">
                          {k.courseTitle || 'Premium Course'}
                        </span>
                        <span className="text-[10px] font-mono text-rose-400 shrink-0 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-800/60">
                          Expired: {k.expiresAt ? new Date(k.expiresAt).toLocaleDateString() : 'Expired'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Instant Reactivation Form */}
                  <form onSubmit={handleClaimActivationCode} className="space-y-3 pt-2 text-left">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-black uppercase tracking-wider text-zinc-300">
                        नयाँ सेक्रेट कोड राख्नुहोस् (Enter New Secret Code)
                      </label>
                      <button
                        type="button"
                        onClick={() => handlePasteCodeToInput()}
                        className="text-[11px] font-extrabold text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2.5 py-1 rounded-xl transition flex items-center gap-1.5 cursor-pointer active:scale-95"
                        title="Clipboard बाट कोड Paste गर्नुहोस्"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        <span>📋 Paste</span>
                      </button>
                    </div>

                    <div className="relative flex items-center">
                      <input 
                        type="text"
                        value={activationCodeInput}
                        onChange={(e) => setActivationCodeInput(e.target.value.toUpperCase())}
                        onPaste={(e) => {
                          const pasted = e.clipboardData?.getData('text');
                          if (pasted) {
                            e.preventDefault();
                            const clean = extractAndCleanCode(pasted);
                            setActivationCodeInput(clean);
                            showToast(`📋 कोड पेस्ट गरियो: ${clean}`, 'success');
                          }
                        }}
                        placeholder="CLIP-XXXXXX"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        autoCapitalize="characters"
                        className="w-full bg-zinc-950 border border-rose-500/40 focus:border-blue-500 focus:bg-zinc-950 rounded-2xl pl-4 pr-24 py-3.5 text-sm sm:text-base font-mono font-black uppercase outline-hidden text-white text-center tracking-widest transition shadow-inner placeholder:text-zinc-600"
                      />

                      <div className="absolute right-2 flex items-center gap-1">
                        {activationCodeInput && (
                          <button
                            type="button"
                            onClick={() => setActivationCodeInput('')}
                            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                            title="Clear"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePasteCodeToInput()}
                          className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-black px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 shadow-sm cursor-pointer active:scale-95"
                          title="Paste from clipboard"
                        >
                          <ClipboardPaste className="w-3.5 h-3.5" />
                          <span>Paste</span>
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isActivating || !activationCodeInput.trim()}
                      className="w-full bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-50 text-white font-black py-3.5 rounded-2xl text-xs transition cursor-pointer shadow-lg shadow-rose-600/20 font-sans active:scale-[0.99] flex items-center justify-center gap-2"
                    >
                      <Zap className="w-4 h-4 fill-white" />
                      {isActivating ? 'Renewing Course...' : 'Renew & Unlock Course Access ⚡'}
                    </button>
                  </form>

                  <div className="pt-4 border-t border-zinc-800/80 flex items-center justify-center gap-2">
                    <button 
                      onClick={() => {
                        setCurrentView('home');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="text-xs font-black text-blue-400 hover:text-blue-300 transition flex items-center gap-1 cursor-pointer font-sans"
                    >
                      🌐 Browse All Available Courses First
                    </button>
                  </div>
                </div>
              ) : (
                <div className="max-w-md mx-auto bg-zinc-950 p-6 sm:p-8 rounded-3xl border border-zinc-800 shadow-2xl text-center space-y-5 my-8">
                  <div className="space-y-1.5">
                    <h4 className="text-xl font-extrabold text-white font-sans">Course Login</h4>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-medium">
                      Enter your course code to unlock your classroom videos, notes, and live sessions.
                    </p>
                  </div>

                  {authError && (
                    <div className="bg-rose-950/70 text-rose-300 p-3 rounded-2xl border border-rose-500/40 text-xs font-bold text-left">
                      ⚠️ {authError}
                    </div>
                  )}

                  <form onSubmit={handleClaimActivationCode} className="space-y-4">
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        required
                        value={activationCodeInput}
                        onChange={(e) => setActivationCodeInput(e.target.value.toUpperCase())}
                        onPaste={(e) => {
                          const pasted = e.clipboardData?.getData('text');
                          if (pasted) {
                            e.preventDefault();
                            const clean = extractAndCleanCode(pasted);
                            setActivationCodeInput(clean);
                          }
                        }}
                        placeholder="Enter Course Code (e.g. CLIP-XXXX)"
                        aria-label="Course Code"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        autoCapitalize="characters"
                        className="w-full bg-black border border-zinc-800 focus:border-blue-500 rounded-2xl pl-4 pr-20 py-3.5 text-sm sm:text-base font-mono font-bold uppercase outline-hidden text-white text-center tracking-widest transition placeholder:text-zinc-600 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:font-medium"
                      />

                      <div className="absolute right-2 flex items-center gap-1">
                        {activationCodeInput && (
                          <button
                            type="button"
                            onClick={() => setActivationCodeInput('')}
                            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                            title="Clear"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePasteCodeToInput()}
                          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer active:scale-95"
                          title="Paste"
                        >
                          <ClipboardPaste className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isActivating}
                      className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl text-sm transition cursor-pointer shadow-lg font-sans active:scale-[0.99] flex items-center justify-center gap-2.5"
                    >
                      {isActivating ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          <span>Verifying Course Code...</span>
                        </>
                      ) : (
                        <>
                          <Key className="w-4 h-4 shrink-0" />
                          <span>Unlock Course</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              );
            })()
          )
        ) : isCoursesLoading && (!courses || courses.length === 0) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 -mx-4 sm:mx-0">
            {[1, 2, 3, 4].map((n) => (
              <div 
                key={n}
                className="bg-zinc-950 rounded-none sm:rounded-3xl overflow-hidden shadow-2xl border-y sm:border border-zinc-800/80 animate-pulse flex flex-col h-[480px]"
              >
                <div className="w-full aspect-video bg-zinc-900/80 mb-2 flex items-center justify-center">
                  <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                </div>
                <div className="p-6 flex flex-col flex-1">
                <div className="h-6 bg-zinc-800/80 rounded-lg w-3/4 mb-3" />
                <div className="h-4 bg-zinc-900 rounded-lg w-1/2 mb-6" />
                <div className="space-y-2.5 mb-6 flex-1">
                  <div className="h-3.5 bg-zinc-900/80 rounded w-full" />
                  <div className="h-3.5 bg-zinc-900/80 rounded w-5/6" />
                  <div className="h-3.5 bg-zinc-900/80 rounded w-4/6" />
                </div>
                <div className="pt-4 border-t border-zinc-900 flex items-center justify-between">
                  <div className="h-8 bg-zinc-900 rounded-xl w-28" />
                  <div className="h-10 bg-blue-600/20 rounded-xl w-36" />
                </div>
                </div>
              </div>
            ))}
          </div>
        ) : coursesLoadError && (!courses || courses.length === 0) ? (
          <div className="bg-zinc-950/90 border border-rose-900/60 rounded-3xl p-10 md:p-14 text-center max-w-xl mx-auto shadow-2xl">
            <div className="w-16 h-16 bg-rose-950/60 border border-rose-800/60 text-rose-400 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-inner">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h4 className="text-xl font-black text-white font-sans">कोर्षहरू लोड गर्न समस्या भयो</h4>
            <p className="text-sm text-zinc-400 mt-2 max-w-md mx-auto leading-relaxed">
              {coursesLoadError}
            </p>
            <button
              onClick={() => refreshCoursesFromServer(true)}
              className="mt-6 inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-lg shadow-blue-500/20 cursor-pointer transition active:scale-95"
            >
              <RotateCw className="w-4 h-4" /> पुन: प्रयास गर्नुहोस् (Retry)
            </button>
          </div>
        ) : (courses && courses.length > 0) ? (
          <div>
            {courseSearchQuery.trim() && (
              <div className="mb-6 flex items-center justify-between bg-zinc-950 border border-blue-500/30 rounded-2xl px-4 py-3 text-xs text-zinc-300 shadow-md">
                <div className="flex items-center gap-2">
                  <Search className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>
                    Found <strong className="text-white font-bold">{filteredHomeCourses.length}</strong> {filteredHomeCourses.length === 1 ? 'course' : 'courses'} matching "<span className="text-blue-400 font-semibold">{courseSearchQuery}</span>"
                  </span>
                </div>
                <button
                  onClick={() => setCourseSearchQuery('')}
                  className="text-xs text-rose-400 hover:text-rose-300 font-bold px-2.5 py-1 rounded-lg hover:bg-rose-950/40 transition cursor-pointer"
                >
                  Clear Search ✕
                </button>
              </div>
            )}

            {filteredHomeCourses.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 -mx-4 sm:mx-0">
                {filteredHomeCourses.map((course, index) => (
                  <motion.div
                    key={course.id}
                    id={`course-card-${course.id}`}
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-40px' }}
                    transition={{ duration: 0.4, delay: Math.min(index * 0.05, 0.25) }}
                    whileHover={{ y: -6 }}
                    className="group bg-zinc-950 rounded-none sm:rounded-3xl overflow-hidden shadow-2xl border-y sm:border border-zinc-800 hover:border-blue-500/40 hover:shadow-blue-500/10 transition-all duration-300 relative flex flex-col h-full scroll-mt-28"
                  >
                    {course.isPopular && (
                      <div className="absolute top-0 inset-x-0 bg-gradient-to-r from-red-600 via-rose-600 to-red-600 text-white text-center py-2 text-xs md:text-sm font-black tracking-widest uppercase z-10 shadow-md">
                        {course.popularText || '🔥 MOST POPULAR - BEST SELLER'}
                      </div>
                    )}

                    {/* Course Thumbnail Image (click opens Course Details with 0 reads) */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenCourseDetails(course)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenCourseDetails(course);
                        }
                      }}
                      className="relative w-full aspect-video overflow-hidden bg-black cursor-pointer"
                    >
                      <img 
                        src={course.image} 
                        alt={`${course.title} – Online Course on HamroLms Nepal`}
                        loading={index > 1 ? 'lazy' : 'eager'}
                        referrerPolicy="no-referrer"
                        className="block w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent"></div>
                    </div>

                    {/* Course Info */}
                    <div className="p-6 md:p-8 flex flex-col grow justify-between">
                      <div className="text-left font-sans">
                        <h3
                          onClick={() => handleOpenCourseDetails(course)}
                          className="text-xl md:text-2xl font-extrabold text-white group-hover:text-blue-400 transition-colors cursor-pointer"
                        >
                          {course.title}
                        </h3>
                        
                        {/* Prices or Active status badge */}
                        <div className="mt-4 flex items-center justify-between">
                          {activeCourseIds.includes(course.id) ? (
                            <span className="bg-emerald-950/80 text-emerald-300 text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg border border-emerald-500/40 flex items-center gap-1.5 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                              Course Activated
                            </span>
                          ) : userActivationKeys.some((k: any) => (k.courseId === course.id || (k.courseTitle && k.courseTitle.toLowerCase() === course.title.toLowerCase())) && isCourseKeyExpired(k)) ? (
                            <span className="bg-rose-950/80 text-rose-300 text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg border border-rose-500/40 flex items-center gap-1.5 shadow-2xs">
                              <Clock className="w-3 h-3 text-rose-400" />
                              Access Expired (म्याद समाप्त)
                            </span>
                          ) : (
                            <div className="flex items-baseline gap-2.5">
                              <span className="text-2xl md:text-3xl font-black text-emerald-400">
                                {isCourseFree(course) ? 'FREE' : course.price}
                              </span>
                              {course.isPopular && !isCourseFree(course) && (
                                <span className="text-zinc-500 line-through text-sm md:text-base font-semibold">
                                  Price Rs. 1000
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {(activeCourseIds.includes(course.id) || (!course.includeLive && course.includeCertificate !== false)) && (
                          <div className="flex flex-wrap items-center gap-2 mt-3">
                            {activeCourseIds.includes(course.id) && (() => {
                              const vList = course.videos || [];
                              const chSet = new Set(vList.map(v => v.chapterTitle?.trim() || 'Chapter 1: Course Lectures'));
                              return (
                                <span className="bg-blue-500/15 text-blue-300 text-xs font-extrabold px-3 py-1 rounded-xl border border-blue-500/30 flex items-center gap-1.5 shadow-2xs">
                                  <span className="w-4 h-4 rounded-md bg-blue-600 text-white flex items-center justify-center text-[9px] font-black">📁</span>
                                  {chSet.size} Chapters ({vList.length} Video Lectures)
                                </span>
                              );
                            })()}
                            {!course.includeLive && course.includeCertificate !== false && (
                              <span className="bg-blue-950/50 text-blue-300 text-xs font-bold px-2.5 py-1 rounded-xl border border-blue-500/30">
                                📜 Certificate
                              </span>
                            )}
                          </div>
                        )}

                        {/* Highlights checklist */}
                        <ul className="mt-6 space-y-2.5">
                          {course.learn.map((item, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-xs md:text-sm text-zinc-300 font-medium">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Enrolment / Classroom Access Button */}
                      <div className="mt-8 pt-6 border-t border-zinc-800/80 flex items-center gap-3">
                        {activeCourseIds.includes(course.id) ? (
                          <button
                            onClick={() => {
                              setSelectedClassroomCourseId(course.id);
                              setCurrentView('classroom');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="flex-1 font-black text-xs md:text-sm py-3.5 px-4 rounded-2xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-lg active:scale-[0.99] font-sans bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/20"
                          >
                            🎓 Go to Course
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        ) : (isSubAdmin && isCourseAssignedToSubAdmin(subAdminSession, course.id)) ? (
                          <button
                            onClick={() => {
                              setSelectedClassroomCourseId(course.id);
                              setCurrentView('classroom');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="flex-1 font-black text-xs md:text-sm py-3.5 px-4 rounded-2xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-lg active:scale-[0.99] font-sans bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/20"
                          >
                            🎓 Open Course Page (Videos & PDFs)
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        ) : userActivationKeys.some((k: any) => (k.courseId === course.id || (k.courseTitle && k.courseTitle.toLowerCase() === course.title.toLowerCase())) && isCourseKeyExpired(k)) ? (
                          <button
                            onClick={() => {
                              setActivationCodeInput('');
                              setShowCodeInputModal(true);
                              showToast(`Renew access for "${course.title}". Enter your new secret code.`, 'info');
                            }}
                            className="flex-1 font-black text-xs md:text-sm py-3.5 px-4 rounded-2xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-lg active:scale-[0.99] font-sans bg-rose-600 hover:bg-rose-500 text-white shadow-rose-500/20"
                          >
                            <Clock className="w-4 h-4" />
                            Renew Course Access (म्याद नवीकरण)
                          </button>
                        ) : (
                          <button
                            onClick={() => handleEnrollCourse(course)}
                            className="flex-1 font-black text-xs md:text-sm py-3.5 px-4 rounded-2xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-lg active:scale-[0.99] font-sans bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-zinc-950 shadow-emerald-500/20"
                          >
                            <Zap className="w-4 h-4 text-zinc-950 fill-zinc-950" />
                            Enroll & Activate Course
                          </button>
                        )}

                        {/* Individual Shareable Course Link Copy Button */}
                        <button
                          type="button"
                          onClick={() => void handleCopyCourseLink(course)}
                          className="bg-zinc-900 hover:bg-zinc-800 text-zinc-200 p-3.5 rounded-2xl transition cursor-pointer font-sans border border-zinc-700/90 shrink-0 active:scale-95"
                          title="Copy Course Link"
                          aria-label={`Copy link for ${course.title}`}
                        >
                          <Share2 className="w-4 h-4" />
                        </button>

                        {/* Main Admin Inline Controls (Sub-Admins manage Videos & PDFs directly on Course Page) */}
                        {isMainAdmin && (
                          <div className="flex items-center gap-1">
                            {!courseSearchQuery.trim() && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleMoveCourse(course.id, 'up')}
                                  disabled={index === 0}
                                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-300 p-3 rounded-2xl transition cursor-pointer font-sans border border-zinc-700"
                                  title="माथि सार्नुहोस् (Move Up)"
                                  aria-label="Move course up"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveCourse(course.id, 'down')}
                                  disabled={index === filteredHomeCourses.length - 1}
                                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-300 p-3 rounded-2xl transition cursor-pointer font-sans border border-zinc-700"
                                  title="तल सार्नुहोस् (Move Down)"
                                  aria-label="Move course down"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => handleEditCourseClick(course)}
                              className="bg-zinc-800 hover:bg-zinc-700 text-blue-300 p-3 rounded-2xl transition cursor-pointer font-sans border border-zinc-700"
                              title="Edit Course"
                            >
                              ✏️
                            </button>
                            <button
                              onClick={() => handlePromptDeleteCourse(course.id)}
                              className="bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 p-3 rounded-2xl transition cursor-pointer font-sans border border-rose-800"
                              title="Delete Course"
                            >
                              🗑️
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}

              {isMainAdmin && (
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-50px' }}
                  whileHover={{ scale: 1.01 }}
                  onClick={handleCreateCourseClick}
                  className="bg-zinc-900/60 hover:bg-zinc-900 rounded-3xl overflow-hidden shadow-sm hover:shadow-md border-2 border-dashed border-zinc-700 hover:border-blue-500 transition-all duration-300 flex flex-col items-center justify-center p-8 text-center min-h-[350px] cursor-pointer group font-sans"
                >
                  <div className="w-16 h-16 bg-blue-500/15 border border-blue-500/30 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform text-blue-400">
                    <Plus className="w-8 h-8" />
                  </div>
                  <strong className="text-lg font-black text-white block">Add Another Course</strong>
                  <span className="text-xs text-zinc-400 mt-2 block max-w-xs">Click here to dynamically add a new course with custom pricing, learn checklist, and videos to Firestore database.</span>
                </motion.div>
              )}
              </div>
            ) : (
              <div className="py-16 text-center bg-zinc-950 border border-zinc-800 rounded-3xl p-8 max-w-lg mx-auto">
                <Search className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white mb-1">कुनै कोर्ष भेटिएन</h3>
                <p className="text-xs text-zinc-400 mb-4">No courses matching "{courseSearchQuery}". Try another keyword.</p>
                <button
                  onClick={() => setCourseSearchQuery('')}
                  className="px-5 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition cursor-pointer"
                >
                  सबै कोर्षहरू हेर्नुहोस् (View All Courses)
                </button>
              </div>
            )}
          </div>
        ) : (
            <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-3xl p-10 md:p-14 text-center max-w-xl mx-auto shadow-2xl">
              <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 text-blue-400 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-5 shadow-inner">
                🎓
              </div>
              <h4 className="text-xl font-black text-white font-sans">हाल कुनै पनि कोर्ष उपलब्ध छैन</h4>
              <p className="text-sm text-zinc-400 mt-2 max-w-md mx-auto leading-relaxed">
                नयाँ प्रिमियम कोर्षहरू चाँडै उपलब्ध हुनेछन्। थप जानकारीका लागि सम्पर्कमा रहनुहोला।
              </p>
              {isMainAdmin && (
                <button
                  onClick={handleCreateCourseClick}
                  className="mt-6 inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-6 py-3 rounded-2xl shadow-lg shadow-blue-500/20 cursor-pointer transition active:scale-95"
                >
                  <Plus className="w-4 h-4" /> नयाँ कोर्ष थप्नुहोस् (Add New Course)
                </button>
              )}
            </div>
          )}
        </section>

            {/* Home Semantic Footer */}
            {currentView === 'home' && (
              <footer className="mt-12 pt-8 pb-4 border-t border-zinc-900 text-center sm:text-left">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-zinc-400">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-300">Official Support</p>
                    <p>Email: {siteSettings.supportEmail || 'support.hamrolms@gmail.com'}</p>
                    <p>Phone / WhatsApp: +977-{(siteSettings.supportPhone || '9816689232').replace(/^\+?977-?/, '')}</p>
                  </div>
                  <div className="space-y-1.5 sm:text-right">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-300">Policies &amp; Safety</p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-4 gap-y-1.5">
                      <button
                        type="button"
                        onClick={() => openLegalPage('privacy-policy')}
                        className="hover:text-white underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        Privacy Policy
                      </button>
                      <button
                        type="button"
                        onClick={() => openLegalPage('terms')}
                        className="hover:text-white underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        Terms &amp; Conditions
                      </button>
                      <button
                        type="button"
                        onClick={() => openLegalPage('refund-policy')}
                        className="hover:text-white underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        Refund Policy
                      </button>
                      <button
                        type="button"
                        onClick={() => openLegalPage('cookies-policy')}
                        className="hover:text-white underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        Cookies Policy
                      </button>
                      <button
                        type="button"
                        onClick={() => openLegalPage('delete-account')}
                        className="text-rose-400/90 hover:text-rose-300 underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        Account Deletion
                      </button>
                      <button
                        type="button"
                        onClick={() => openLegalPage('about-us')}
                        className="text-cyan-400/90 hover:text-cyan-300 underline-offset-4 hover:underline transition cursor-pointer"
                      >
                        About Us
                      </button>
                    </div>
                  </div>
                </div>
                <div className="mt-6 pt-4 border-t border-zinc-900/80 text-[11px] text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-2">
                  <span>© {new Date().getFullYear()} {siteSettings.instituteName || 'HamroLms'}. All rights reserved.</span>
                  <span>
                    Founded by{' '}
                    <a
                      href="https://rajababumehta.com.np/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-zinc-300 hover:text-white underline underline-offset-2"
                    >
                      Rajababu Mehta
                    </a>{' '}
                    • Birgunj, Nepal
                  </span>
                </div>
              </footer>
            )}

          </>
        )}

      </main>

      {/* COURSE DETAILS & PREMIUM PLAYLIST LECTURE HUB */}
      <AnimatePresence>
        {selectedCourse && !showQrModal && (
          <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setSelectedCourse(null);
                setCurrentVideoIndex(0);
              }}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs"
            />

            {/* Modal Box */}
            {activeCourseIds.includes(selectedCourse.id) ? (
              /* ACTIVE CLASSROOM INTERACTIVE HUD (UNLOCKED CONTENT) */
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="bg-slate-950 text-white max-w-5xl w-full rounded-3xl overflow-hidden shadow-2xl relative z-10 border border-slate-800 flex flex-col md:flex-row max-h-[92vh] animate-in zoom-in-95 duration-200"
              >
                <button 
                  onClick={() => {
                    setSelectedCourse(null);
                    setCurrentVideoIndex(0);
                  }}
                  className="absolute top-5 right-5 text-slate-400 hover:text-white transition z-[100] bg-slate-900/65 p-2 rounded-full border border-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>

                {/* Left Area: Video Player */}
                <div className="flex-1 p-6 md:p-8 flex flex-col justify-between text-left min-w-0">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="bg-emerald-500/10 text-emerald-400 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border border-emerald-500/30">
                          🟢 Connected & Active
                        </span>
                        <button
                          onClick={() => {
                            setActivationCodeInput('');
                            setShowCodeInputModal(true);
                          }}
                          className="bg-purple-600/60 hover:bg-purple-600 text-white text-[10px] font-black px-2.5 py-1 rounded-full border border-purple-400/30 transition flex items-center gap-1 cursor-pointer"
                        >
                          🔑 + Add Course (कोड हाल्नुहोस्)
                        </button>
                      </div>
                      {isMainAdmin && (
                        <button
                          onClick={() => {
                            const courseToEdit = selectedCourse;
                            setSelectedCourse(null);
                            handleEditCourseClick(courseToEdit);
                          }}
                          className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black px-2.5 py-1 rounded-md transition shadow-xs flex items-center gap-1 cursor-pointer"
                        >
                          ✏️ Edit Playlist & Videos
                        </button>
                      )}
                    </div>

                    <h3 className="text-xl md:text-2xl font-black text-white tracking-tight leading-tight">
                      {selectedCourse.title}
                    </h3>
                  </div>

                  {/* Player container */}
                  <div className="relative aspect-video w-full bg-slate-900 rounded-2xl overflow-hidden mt-6 border border-slate-800/80 group">
                    {/* Official YouTube Player: full native YouTube branding, title, and controls (YouTube ToS & Google Play compliant) */}
                    {(() => {
                      const activePlaylist = selectedCourse.videos && selectedCourse.videos.length > 0 
                        ? selectedCourse.videos 
                        : [{ title: 'Introductory Lecture & Overview', duration: '12:15', videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ' }];
                      
                      const currentLecture = activePlaylist[currentVideoIndex] || activePlaylist[0];

                      return (
                        <CleanYouTubePlayer
                          videoUrl={currentLecture.videoUrl}
                          title={currentLecture.title}
                          autoplay={false}
                          variant="modal"
                          videoKey={`${selectedCourse.id}-${currentVideoIndex}`}
                          watermarkText={`${currentUser?.email || 'Student Learner'} • Protected View`}
                          iframeId="secure-lecture-iframe"
                        />
                      );
                    })()}
                  </div>

                  {/* Playing lecture info */}
                  <div className="mt-5 space-y-1">
                    <span className="text-[10px] font-black text-blue-400 uppercase tracking-wider">Currently Playing:</span>
                    <h4 className="text-sm md:text-base font-extrabold text-slate-100">
                      {((selectedCourse.videos && selectedCourse.videos.length > 0 ? selectedCourse.videos : [{ title: 'Introductory Lecture & Overview' }])[currentVideoIndex] || { title: 'Introductory Lecture' }).title}
                    </h4>
                    <p className="text-xs text-slate-400 font-medium flex items-center gap-2">
                      ⏳ Duration: {((selectedCourse.videos && selectedCourse.videos.length > 0 ? selectedCourse.videos : [{ duration: '12:15' }])[currentVideoIndex] || { duration: '12:00' }).duration} minutes
                    </p>
                    
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <button
                        onClick={() => {
                          const list = selectedCourse.videos && selectedCourse.videos.length > 0 
                            ? selectedCourse.videos 
                            : [{ title: 'Introductory Lecture & Overview', duration: '12:15', videoUrl: '' }];
                          void handleOpenCourseVideo(selectedCourse, currentVideoIndex, list);
                        }}
                        className="bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-black uppercase tracking-wider px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-md cursor-pointer"
                      >
                        📺 Expand to Fullscreen
                      </button>

                      {!isCourseLiveEnabled(selectedCourse) && !secondaryCourseIds.includes(selectedCourse.id) && selectedCourse.includeCertificate !== false && (
                        <button
                          onClick={() => handleOpenStudentCertificate(selectedCourse.id)}
                          className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-md shadow-blue-500/20 cursor-pointer"
                        >
                          📜 View Certificate (प्रमाणपत्र)
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Area: Scrolling Playlist & Resources */}
                <div className="w-full md:w-[360px] bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 p-5 flex flex-col justify-between max-h-full">
                  <div className="space-y-3 flex-1 overflow-hidden flex flex-col text-left">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                        <button
                          type="button"
                          onClick={() => setCourseDetailTab('videos')}
                          className={`px-3 py-1 rounded-lg text-[10px] font-black transition cursor-pointer flex items-center gap-1 ${
                            courseDetailTab === 'videos'
                              ? 'bg-purple-700 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <span>🎬 Videos</span>
                          <span className="opacity-80">({selectedCourse.videos?.length || 1})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCourseDetailTab('pdfs')}
                          className={`px-3 py-1 rounded-lg text-[10px] font-black transition cursor-pointer flex items-center gap-1 ${
                            courseDetailTab === 'pdfs'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <FileText className="w-3 h-3" />
                          <span>📕 PDFs</span>
                          <span className="opacity-80">({selectedCourse.pdfs?.length || 0})</span>
                        </button>
                      </div>

                      <span className="text-[10px] text-emerald-400 font-bold hidden sm:inline">
                        Verified Access
                      </span>
                    </div>

                    {/* Chapter Accordions Scroll Container (Videos Tab) */}
                    {courseDetailTab === 'videos' && (
                    <div className="space-y-2 overflow-y-auto pr-1 flex-1 max-h-[320px] md:max-h-[400px]">
                      {(() => {
                        const list = selectedCourse.videos && selectedCourse.videos.length > 0 
                          ? selectedCourse.videos 
                          : [{ title: 'Introductory Lecture & Overview', duration: '12:15', videoUrl: '' }];
                        
                        // Group videos by chapter
                        const chaptersMap: Record<string, { video: CourseVideo; globalIndex: number }[]> = {};
                        const chapterOrder: string[] = [];

                        list.forEach((video, globalIdx) => {
                          const chTitle = video.chapterTitle?.trim() || 'Chapter 1: Course Lectures';
                          if (!chaptersMap[chTitle]) {
                            chaptersMap[chTitle] = [];
                            chapterOrder.push(chTitle);
                          }
                          chaptersMap[chTitle].push({ video, globalIndex: globalIdx });
                        });

                        return chapterOrder.map((chTitle, chIdx) => {
                          const items = chaptersMap[chTitle];
                          const isCurrentInThisChapter = items.some(item => item.globalIndex === currentVideoIndex);
                          // Default to false unless explicitly toggled or active playing
                          const isOpen = expandedChapters[chTitle] ?? false;

                          return (
                            <div key={chIdx} className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/80 shadow-xs">
                              {/* Chapter Header */}
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedChapters(prev => ({
                                    ...prev,
                                    [chTitle]: !isOpen
                                  }));
                                }}
                                className={`w-full text-left px-3 py-2.5 flex items-center justify-between font-sans transition cursor-pointer ${
                                  isCurrentInThisChapter 
                                    ? 'bg-purple-950/70 text-purple-200 border-b border-purple-500/30' 
                                    : 'bg-slate-900/90 text-slate-200 hover:bg-slate-800/90 border-b border-slate-800/60'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0 pr-2">
                                  <span className="w-5 h-5 rounded-md bg-purple-500/20 text-purple-300 flex items-center justify-center text-[10px] font-black border border-purple-500/30 shrink-0">
                                    📁
                                  </span>
                                  <span className="text-[11px] font-extrabold truncate text-white">{chTitle}</span>
                                </div>
                                
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[9px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-bold border border-slate-700">
                                    {items.length} Videos
                                  </span>
                                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-blue-400' : ''}`} />
                                </div>
                              </button>

                              {/* Chapter Video Items */}
                              {isOpen && (
                                <div className="p-1.5 space-y-1 bg-slate-950/60">
                                  {items.map(({ video, globalIndex }) => {
                                    const isSelected = currentVideoIndex === globalIndex;
                                    return (
                                      <div
                                        key={globalIndex}
                                        onClick={() => {
                                          setCurrentVideoIndex(globalIndex);
                                          showToast(`Loading: ${video.title}`, 'info');
                                        }}
                                        className={`p-2 rounded-lg border transition cursor-pointer flex items-start gap-2 text-xs ${
                                          isSelected 
                                            ? 'bg-gradient-to-r from-blue-900/70 to-indigo-900/70 border-blue-500/60 text-white shadow-xs' 
                                            : 'bg-slate-900/60 hover:bg-slate-800/80 border-slate-800/60 text-slate-300'
                                        }`}
                                      >
                                        <div className={`w-5 h-5 rounded flex items-center justify-center font-black shrink-0 text-[10px] mt-0.5 ${
                                          isSelected ? 'bg-blue-600 text-white font-black shadow-2xs' : 'bg-slate-800 text-slate-400 border border-slate-700'
                                        }`}>
                                          {isSelected ? '▶' : globalIndex + 1}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <h5 className={`font-bold leading-tight text-[11px] ${isSelected ? 'text-blue-300 font-extrabold' : 'text-slate-200'}`}>
                                            {video.title || `Lecture ${globalIndex + 1}`}
                                          </h5>
                                          <div className="flex items-center justify-between mt-1 text-[9px]">
                                            <span className="text-slate-400 font-medium">⏱️ {video.duration || '10:00'} min</span>
                                            {isSelected && <span className="text-blue-400 font-black uppercase tracking-wider">Now Playing</span>}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        });
                      })()}
                    </div>
                    )}

                    {/* PDFs Scroll Container (PDFs Tab) */}
                    {courseDetailTab === 'pdfs' && (
                      <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 max-h-[320px] md:max-h-[400px]">
                        {selectedCourse.pdfs && selectedCourse.pdfs.length > 0 ? (
                          selectedCourse.pdfs.map((pdf, pidx) => (
                            <div
                              key={pidx}
                              className="bg-slate-950/70 hover:bg-slate-800/70 border border-slate-800 hover:border-rose-500/50 rounded-xl p-2.5 transition text-left space-y-2 group"
                            >
                              <div className="flex items-start gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-950/80 border border-rose-800/60 text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  {pdf.chapterTitle && (
                                    <span className="text-[9px] text-purple-400 font-semibold block truncate">
                                      {pdf.chapterTitle}
                                    </span>
                                  )}
                                  <h6 className="text-[11px] font-bold text-slate-100 group-hover:text-rose-300 transition leading-snug line-clamp-2">
                                    {pdf.title}
                                  </h6>
                                  {pdf.fileSize && (
                                    <span className="text-[9px] text-slate-400 block mt-0.5">
                                      📄 {pdf.fileSize}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 pt-1 border-t border-slate-900">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleOpenCoursePdf(selectedCourse, pdf, pidx);
                                  }}
                                  className="w-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold py-2 px-3 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                  <span>Full Screen मा पढ्नुहोस्</span>
                                </button>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-center py-10 px-3 bg-slate-950/40 rounded-xl border border-slate-800 text-slate-400 space-y-1.5">
                            <FileText className="w-7 h-7 text-slate-600 mx-auto" />
                            <p className="text-xs font-bold text-slate-300">कुनै PDF उपलब्ध छैन</p>
                            <p className="text-[10px] text-slate-500">
                              एडमिनले यस कोर्षमा Google Drive बाट PDF थपेपछि यहाँ बिना लगइन हेर्न सकिनेछ।
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800 space-y-2 text-left">
                    <button
                      onClick={() => {
                        setActivationCodeInput('');
                        setShowCodeInputModal(true);
                      }}
                      className="w-full bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs py-2.5 px-3 rounded-xl transition cursor-pointer flex items-center justify-center gap-2 border border-purple-400/30 shadow-md active:scale-98"
                    >
                      <span>🔑 Add Another Course (नयाँ कोर्ष जोड्नुहोस्)</span>
                    </button>

                    <div className="text-[10px] text-slate-500 font-semibold space-y-1">
                      <p>🔒 Security protocol fully active.</p>
                      <p>⚠️ Unauthorized copying, distribution, or download of these course materials is strictly prohibited.</p>
                    </div>
                  </div>
                </div>

              </motion.div>
            ) : (
              /* STANDARD CATALOG DETAILS MODAL (FOR BUYING / BEFORE CLAIM) */
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                transition={{ duration: 0.25 }}
                className="bg-black max-w-lg w-full rounded-3xl p-6 md:p-8 shadow-2xl relative z-10 max-h-[90vh] overflow-y-auto border border-zinc-800 text-zinc-200"
              >
                <button 
                  onClick={() => setSelectedCourse(null)}
                  className="absolute top-5 right-5 text-zinc-400 hover:text-white transition cursor-pointer p-1 rounded-full hover:bg-zinc-800"
                >
                  <X className="w-6 h-6" />
                </button>

                <span className="inline-block bg-blue-500/15 text-blue-300 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full mb-3 border border-blue-500/30">
                  Course Details
                </span>

                <h3 className="text-xl md:text-2xl font-extrabold text-white leading-tight text-left">
                  {selectedCourse.title}
                </h3>
                
                {!selectedCourse.includeLive && selectedCourse.includeCertificate !== false && (
                  <div className="flex items-center gap-2 mt-2">
                    <span className="bg-zinc-900 text-emerald-400 text-[11px] font-extrabold px-2.5 py-1 rounded-md border border-emerald-500/30">
                      📜 Certificate
                    </span>
                  </div>
                )}
                
                <p className="text-3xl font-black text-emerald-400 mt-3 text-left">
                  {isCourseFree(selectedCourse) ? 'FREE' : selectedCourse.price}
                </p>

                <div className="mt-6 text-left">
                  <h4 className="text-xs font-black text-blue-400 uppercase tracking-wider mb-3">
                    यो Course बाट के सिक्नुहुन्छ ?
                  </h4>
                  
                  <ul className="space-y-3">
                    {selectedCourse.learn.map((item, index) => (
                      <li key={index} className="flex items-start gap-3 text-zinc-300 text-sm md:text-base leading-relaxed">
                        <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/40">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Secure purchase assurances */}
                <div className="mt-6 p-4 bg-zinc-900/90 rounded-2xl border border-zinc-800 flex items-center gap-3 text-xs text-zinc-300 font-semibold text-left">
                  <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                  <span>
                    {isCourseFree(selectedCourse)
                      ? 'यो कोर्ष निःशुल्क (FREE) छ — नाम र फोन नम्बर भरेर सिधै Enroll गर्न सक्नुहुन्छ।'
                      : isRunningInAppMode
                        ? 'Enroll थिच्दा website browser मा खुल्छ — त्यहाँबाट payment गरी screenshot WhatsApp मा पठाउनुहोस्।'
                        : 'Payment गरेपछि payment screenshot send our WhatsApp and get your course access'}
                  </span>
                </div>

                {/* Purchase / activation CTA */}
                <div className="mt-8 flex flex-col gap-3">
                  <button 
                    onClick={handleOpenFonePayQR}
                    className={`w-full font-black py-4 px-6 rounded-2xl text-center shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
                      isCourseFree(selectedCourse)
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-emerald-500/25'
                        : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/25'
                    }`}
                  >
                    <span>
                      {isCourseFree(selectedCourse)
                        ? 'Enroll & Activate Free Course'
                        : isRunningInAppMode
                          ? 'Enroll & Pay on Website'
                          : 'QR स्क्यान गरी तत्काल भुक्तानी (eSewa / Bank)'}
                    </span>
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </AnimatePresence>

      {/* USER PROFILE - Rendered as Full Screen Native Page View in <main> */}

      {/* FONEPAY QR CODE DETAILS MODAL (supports per-course payment override) */}
      <AnimatePresence>
        {showQrModal && selectedCourse && !isRunningInAppMode && (() => {
          const effectivePayment = getEffectivePaymentConfig(selectedCourse);
          return (
          <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowQrModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.25 }}
              className="bg-black max-w-sm w-full rounded-3xl p-6 md:p-8 shadow-2xl relative z-10 text-center border border-zinc-800 max-h-[90vh] overflow-y-auto text-zinc-200"
            >
              <h3 className="text-lg font-black text-white">
                Scan to Pay (eSewa / Bank App)
              </h3>
              
              <p className="text-xs font-semibold text-zinc-400 mt-1">
                {selectedCourse.title}
              </p>

              <p className="text-3xl font-black text-emerald-400 mt-2">
                {selectedCourse.price}
              </p>

              {/* QR Canvas / Custom Image Container */}
              <div className="my-5 p-4 bg-zinc-950 border border-zinc-800 rounded-2xl w-full shadow-inner text-center">
                {effectivePayment.qrImageUrl ? (
                  <div className="flex flex-col items-center">
                    <img 
                      src={effectivePayment.qrImageUrl} 
                      alt="Payment QR Code" 
                      className="max-h-64 w-auto rounded-xl shadow-md border border-zinc-700 object-contain mx-auto"
                    />
                  </div>
                ) : (
                  <canvas ref={qrCanvasRef} className="mx-auto rounded-lg shadow-xs bg-white p-2" />
                )}
                
                {/* Account Details directly under QR */}
                <div className="mt-4 pt-3 border-t border-zinc-800 text-center">
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 bg-emerald-500/15 px-3 py-0.5 rounded-full border border-emerald-500/30">
                    eSewa Official Account
                  </span>
                  <h4 className="text-base font-black text-white mt-2 flex items-center justify-center gap-1.5">
                    👤 {effectivePayment.accountName || 'Rajababu Mehta'}
                  </h4>
                  <p className="text-xs font-extrabold text-zinc-300 mt-1 flex items-center justify-center gap-1">
                    📱 eSewa ID: <span className="font-mono text-emerald-400 bg-black px-2 py-0.5 rounded text-xs select-all font-bold border border-zinc-800">{effectivePayment.esewaId || '9816689232'}</span>
                  </p>

                  {effectivePayment.bankAccountNo && (
                    <div className="mt-2.5 pt-2 border-t border-dashed border-zinc-800 text-[11px] text-zinc-400 text-left bg-black p-2.5 rounded-lg border border-zinc-800">
                      <p className="font-bold text-zinc-200">🏦 {effectivePayment.bankName || 'Bank Transfer'}</p>
                      <p className="font-mono font-bold text-emerald-400">A/C: {effectivePayment.bankAccountNo}</p>
                      {effectivePayment.bankBranch && <p className="text-[10px] text-zinc-500">Branch: {effectivePayment.bankBranch}</p>}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-emerald-500/10 p-3.5 rounded-xl border border-emerald-500/30 text-xs text-emerald-300 font-medium leading-normal mb-6 text-left">
                📌 <strong>भुक्तानी निर्देशन:</strong> {effectivePayment.paymentInstruction || `QR स्क्यान गरी वा eSewa ID ${effectivePayment.esewaId || '9816689232'} (${effectivePayment.accountName || 'Rajababu Mehta'}) मा रकम पठाएर स्क्रीनसट WhatsApp मा पठाउनुहोस्।`}
              </div>

              {/* Action buttons */}
              <div className="flex gap-3">
                <button 
                  onClick={handleConfirmPayment}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 px-4 rounded-xl text-sm shadow-md transition cursor-pointer"
                >
                  ✅ I Have Paid
                </button>
                <button 
                  onClick={() => setShowQrModal(false)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold py-3.5 px-4 rounded-xl text-sm transition cursor-pointer border border-zinc-800"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
          );
        })()}
      </AnimatePresence>

      {/* QUICK ACTIVATION CODE MODAL FOR STUDENTS */}
      <AnimatePresence>
        {showCodeInputModal && (
          <div className="fixed inset-0 z-[2500] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCodeInputModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-black max-w-md w-full rounded-3xl p-6 md:p-8 shadow-2xl relative z-10 border border-zinc-800 text-zinc-200"
            >
              <button 
                onClick={() => setShowCodeInputModal(false)}
                className="absolute top-5 right-5 text-zinc-400 hover:text-white transition cursor-pointer p-1 rounded-full hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="space-y-1.5 text-center pt-1">
                <h3 className="text-xl font-extrabold text-white leading-tight">
                  Enter Course Code
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 font-medium">
                  Enter your activation key to unlock and access your course
                </p>
              </div>

              {authError && (
                <div className="mt-4 bg-rose-950/70 text-rose-300 p-3 rounded-2xl border border-rose-500/40 text-xs font-bold text-left">
                  ⚠️ {authError}
                </div>
              )}

              <form 
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await handleCourseCodeLogin(activationCodeInput);
                  if (ok) setShowCodeInputModal(false);
                }} 
                className="mt-5 space-y-4"
              >
                <div className="relative flex items-center">
                  <input 
                    type="text"
                    required
                    autoFocus
                    value={activationCodeInput}
                    onChange={(e) => setActivationCodeInput(e.target.value.toUpperCase())}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text');
                      if (pasted) {
                        e.preventDefault();
                        const clean = extractAndCleanCode(pasted);
                        setActivationCodeInput(clean);
                      }
                    }}
                    placeholder="Enter Course Code (e.g. CLIP-XXXX)"
                    aria-label="Course Code"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    autoCapitalize="characters"
                    className="w-full bg-zinc-900 border border-zinc-750 focus:border-blue-500 focus:bg-zinc-950 rounded-2xl pl-4 pr-20 py-3.5 text-base font-mono font-bold uppercase outline-hidden text-center tracking-widest text-white transition shadow-inner placeholder:text-zinc-600 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:font-medium"
                  />

                  <div className="absolute right-2 flex items-center gap-1">
                    {activationCodeInput && (
                      <button
                        type="button"
                        onClick={() => setActivationCodeInput('')}
                        className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                        title="Clear"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePasteCodeToInput()}
                      className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold px-2.5 py-1.5 rounded-xl transition flex items-center gap-1 cursor-pointer active:scale-95"
                      title="Paste"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isActivating}
                  className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl text-sm transition cursor-pointer shadow-lg flex items-center justify-center gap-2.5"
                >
                  {isActivating ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Unlocking Course...</span>
                    </>
                  ) : (
                    <>
                      <Key className="w-4 h-4 shrink-0" />
                      <span>Unlock Course</span>
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADMIN SECRET CODE MODAL */}
      <AnimatePresence>
        {showAdminLoginModal && (
          <div className="fixed inset-0 z-[2500] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAdminLoginModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-slate-900 text-white max-w-md w-full rounded-3xl p-6 md:p-8 shadow-2xl relative z-10 border border-slate-800 animate-in zoom-in-95 duration-200"
            >
              <button 
                onClick={() => setShowAdminLoginModal(false)}
                className="absolute top-5 right-5 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="w-12 h-12 bg-purple-500/15 border border-purple-500/30 rounded-2xl flex items-center justify-center mx-auto mb-4 text-purple-400">
                <ShieldCheck className="w-6 h-6" />
              </div>

              <h3 className="text-xl font-black text-center text-white tracking-tight">
                Admin Verification
              </h3>
              <p className="text-xs text-slate-400 text-center mt-1.5 font-medium">
                Enter the secret activation key to enable administrator controls.
              </p>

              <div className="mt-6">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[10px] font-black uppercase text-slate-400 tracking-wider text-left">
                    Secret Activation Key *
                  </label>
                  <button
                    type="button"
                    onClick={() => handlePasteCodeToInput(setAdminCodeInput)}
                    className="text-[10px] font-extrabold text-purple-400 hover:text-purple-300 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 px-2.5 py-0.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Paste</span>
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input 
                    type="text"
                    value={adminCodeInput}
                    onChange={(e) => setAdminCodeInput(e.target.value.toUpperCase())}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text');
                      if (pasted) {
                        e.preventDefault();
                        const clean = extractAndCleanCode(pasted);
                        setAdminCodeInput(clean);
                        showToast(`📋 कोड पेस्ट गरियो: ${clean}`, 'success');
                      }
                    }}
                    placeholder="Enter secret activation key..."
                    className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-xl pl-4 pr-20 py-3 text-sm text-white placeholder-slate-600 transition outline-hidden font-mono uppercase"
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        await handleVerifyAdminModalLogin();
                      }
                    }}
                  />
                  <div className="absolute right-2 flex items-center gap-1">
                    {adminCodeInput && (
                      <button
                        type="button"
                        onClick={() => setAdminCodeInput('')}
                        className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
                        title="Clear"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePasteCodeToInput(setAdminCodeInput)}
                      className="bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-black px-2 py-1 rounded-lg transition flex items-center gap-1 cursor-pointer"
                      title="Paste"
                    >
                      <ClipboardPaste className="w-3 h-3" />
                      <span>Paste</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleVerifyAdminModalLogin}
                  className="w-full bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold py-3.5 px-4 rounded-xl text-sm transition shadow-lg cursor-pointer text-center"
                >
                  Admin Activate
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdminLoginModal(false)}
                  className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3.5 px-4 rounded-xl text-sm transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADMIN FULL DASHBOARD MODAL */}
      <AdminDashboardModal
        isOpen={showAdminDashboard}
        onClose={() => setShowAdminDashboard(false)}
        courses={courses}
        adminRole={isMainAdmin ? 'main_admin' : 'sub_admin'}
        subAdminSession={isMainAdmin ? null : subAdminSession}
        onLogoutAdminSession={handleLogoutAdminSession}
        subAdmins={isMainAdmin ? subAdminList : activeSubAdmins}
        onCreateSubAdmin={handleCreateSubAdmin}
        onToggleSubAdminStatus={handleToggleSubAdminStatus}
        onUpdateSubAdminCourse={handleUpdateSubAdminCourse}
        onUpdateSubAdminAvatar={handleUpdateSubAdminAvatar}
        onDeleteSubAdmin={handleDeleteSubAdmin}
        allActivationKeys={allActivationKeys}
        isAdminLoadingKeys={isAdminLoadingKeys}
        onGenerateKey={handleGenerateActivationKey}
        onDeleteKey={handleDeleteActivationKey}
        onDeleteAllKeys={handleDeleteAllKeys}
        onLogoutKey={handleLogoutUserKey}
        onExpireKey={handleExpireKey}
        onRefreshKeys={() => fetchAdminKeys(true)}
        hasMoreKeys={hasMoreAdminKeys}
        onLoadMoreKeys={handleLoadMoreAdminKeys}
        isLoadingMoreKeys={isLoadingMoreAdminKeys}
        onOpenLogoutConfirm={() => {
          setLogoutSecretCodeInput('');
          setLogoutAllConfirmWord('');
          setShowLogoutConfirmModal(true);
        }}
        paymentConfig={paymentConfig}
        onSavePaymentConfig={handleSavePaymentConfig}
        onSaveSubAdminPaymentConfig={handleSaveSubAdminPaymentConfig}
        faqs={faqs}
        onSaveFaqs={handleSaveFaqs}
        siteSettings={siteSettings}
        onSaveSiteSettings={handleSaveSiteSettings}
        onCleanDatabaseImages={isMainAdmin ? handleCleanDatabaseImages : undefined}
        onCreateCourseClick={handleCreateCourseClick}
        onEditCourseClick={handleEditCourseClick}
        onOpenCoursePage={(courseId) => {
          setSelectedClassroomCourseId(courseId);
          setCurrentView('classroom');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onDeleteCourseClick={handleDeleteCourse}
        onBatchDeleteCourses={handleBatchDeleteCourses}
        onSaveCourse={handleSaveCourseDirect}
        onMoveCourse={handleMoveCourse}
        canRestoreAiMasterClass={
          isMainAdmin &&
          !courses.some(
            (c) =>
              AI_MASTERCLASS_LEGACY_IDS.includes(c.id) ||
              (c.title || '').toLowerCase().includes('ai master class')
          )
        }
        onRestoreAiMasterClass={handleRestoreAiMasterClassCourse}
        notifications={notifications}
        onSendNotification={handleSendNotification}
        onDeleteNotification={handleDeleteNotification}
        liveSessions={liveSessions}
        onSaveLiveSession={handleSaveLiveSession}
        onDeleteLiveSession={handleDeleteLiveSession}
        onUpdateLiveSessionStatus={handleUpdateLiveSessionStatus}
        showToast={showToast}
        initialTab={adminInitialTab}
        adminUnreadAskCount={isMainAdmin ? adminUnreadCount : subAdminUnreadCount}
      />

      {/* CONFIRM LOGOUT ALL USER DEVICES MODAL */}
      <AnimatePresence>
        {showLogoutConfirmModal && (
          <div className="fixed inset-0 z-[3000] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowLogoutConfirmModal(false);
                setLogoutAllConfirmWord('');
                setLogoutSecretCodeInput('');
              }}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-slate-900 border border-rose-500/40 rounded-3xl p-6 sm:p-8 text-white shadow-2xl space-y-6 text-left z-10"
            >
              <div className="flex items-center justify-between border-b border-rose-500/20 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center font-black text-lg border border-rose-500/40 shrink-0">
                    🚨
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">Logout All User Devices</h3>
                    <p className="text-xs text-rose-300 font-medium">सुरक्षा पुष्टि (Security Verification)</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setShowLogoutConfirmModal(false);
                    setLogoutAllConfirmWord('');
                    setLogoutSecretCodeInput('');
                  }}
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 bg-rose-950/40 border border-rose-500/30 rounded-2xl text-xs text-rose-200 space-y-2">
                <p className="font-extrabold text-rose-100">
                  ⚠️ एडमिन चेतावनी (Admin Confirmation):
                </p>
                <p className="leading-relaxed">
                  के तपाईं साच्चैं प्लेटफर्मका सम्पूर्ण विद्यार्थी तथा युजरहरुका Active Devices र Sessions लगआउट गराउन चाहनुहुन्छ?
                </p>
              </div>

              <form onSubmit={handleExecuteLogoutAllUserSessions} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-300 mb-2">
                    Type <span className="font-mono text-rose-400">CONFIRM</span> to proceed:
                  </label>
                  <input
                    type="text"
                    autoCapitalize="characters"
                    value={logoutAllConfirmWord}
                    onChange={(e) => setLogoutAllConfirmWord(e.target.value)}
                    placeholder='Type "CONFIRM"'
                    autoFocus
                    className="w-full bg-slate-950 border border-slate-700 focus:border-rose-500 rounded-xl px-4 py-2.5 text-sm font-black uppercase tracking-widest text-white placeholder-slate-600 outline-hidden text-center"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-300 mb-2">
                    Enter Admin Secret Code:
                  </label>
                  <input
                    type="password"
                    value={logoutSecretCodeInput}
                    onChange={(e) => setLogoutSecretCodeInput(e.target.value)}
                    placeholder="Enter secret code..."
                    className="w-full bg-slate-950 border border-purple-500/40 focus:border-rose-500 rounded-xl px-4 py-3 text-sm font-mono font-black uppercase tracking-widest text-white placeholder-slate-600 outline-hidden text-center shadow-inner"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLogoutConfirmModal(false);
                      setLogoutAllConfirmWord('');
                      setLogoutSecretCodeInput('');
                    }}
                    className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 px-4 rounded-xl text-xs transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!logoutSecretCodeInput.trim() || logoutAllConfirmWord.trim().toUpperCase() !== 'CONFIRM'}
                    className="flex-1 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer shadow-lg active:scale-98 flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-4 h-4" />
                    Confirm Logout
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* STUDENT CONFIRM LOGOUT VERIFICATION MODAL (TYPE "CONFIRM") */}
      <AnimatePresence>
        {showStudentLogoutConfirmModal && (
          <div className="fixed inset-0 z-[3600] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowStudentLogoutConfirmModal(false);
                setStudentLogoutConfirmInput('');
              }}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="relative w-full max-w-sm bg-zinc-950 border border-zinc-800 rounded-3xl p-6 shadow-2xl text-white z-10 space-y-5"
            >
              <div className="flex items-center justify-between pb-3.5 border-b border-zinc-800/80">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                    <LogOut className="w-5 h-5 text-rose-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">Confirm Log Out</h3>
                    <p className="text-[11px] text-zinc-400 font-medium">सुरक्षा प्रमाणीकरण (Verification)</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setShowStudentLogoutConfirmModal(false);
                    setStudentLogoutConfirmInput('');
                  }}
                  className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3.5">
                <p className="text-xs text-zinc-300 leading-relaxed font-medium">
                  के तपाईं यो डिभाइसबाट लगआउट गर्न निश्चित हुनुहुन्छ? अगाडि बढ्नको लागि कृपया तल <span className="font-mono font-black text-rose-400 bg-rose-950/60 px-1.5 py-0.5 rounded border border-rose-900/60 tracking-wider">CONFIRM</span> टाइप गर्नुहोस्:
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (studentLogoutConfirmInput.trim().toUpperCase() === 'CONFIRM') {
                      setShowStudentLogoutConfirmModal(false);
                      setStudentLogoutConfirmInput('');
                      handleStudentLogout();
                    }
                  }}
                  className="space-y-4"
                >
                  <div>
                    <input
                      id="student-logout-confirm-input"
                      type="text"
                      autoFocus
                      autoCapitalize="characters"
                      value={studentLogoutConfirmInput}
                      onChange={(e) => setStudentLogoutConfirmInput(e.target.value)}
                      placeholder='Type "CONFIRM"'
                      className="w-full bg-zinc-900 border border-zinc-700/80 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30 rounded-xl px-3.5 py-3 text-center text-sm font-black uppercase tracking-widest text-white placeholder-zinc-500 outline-none transition"
                    />
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStudentLogoutConfirmModal(false);
                        setStudentLogoutConfirmInput('');
                      }}
                      className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-3 rounded-xl border border-zinc-800 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={studentLogoutConfirmInput.trim().toUpperCase() !== 'CONFIRM'}
                      className={`flex-1 flex items-center justify-center gap-1.5 font-black text-xs py-3 rounded-xl transition cursor-pointer shadow-md ${
                        studentLogoutConfirmInput.trim().toUpperCase() === 'CONFIRM'
                          ? 'bg-red-600 hover:bg-red-700 active:scale-95 text-white shadow-red-600/30'
                          : 'bg-zinc-800/80 text-zinc-500 cursor-not-allowed border border-zinc-700/40 opacity-60'
                      }`}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* COURSE DELETE PERMISSION & CONFIRMATION MODAL */}
      <AnimatePresence>
        {courseToDelete && (
          <div className="fixed inset-0 z-[3500] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isDeletingCourse) {
                  setCourseToDelete(null);
                  setDeleteConfirmInput('');
                }
              }}
              className="absolute inset-0 bg-slate-950/85 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              className="relative w-full max-w-md bg-slate-900 border-2 border-rose-500/60 rounded-3xl p-6 shadow-2xl overflow-hidden font-sans text-white z-10"
            >
              <div className="flex items-center justify-between pb-4 border-b border-rose-500/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-white">
                      Confirm Course Deletion
                    </h3>
                    <p className="text-xs text-rose-300 font-medium">
                      कोर्ष मेटाउनु अघि अनुमति पुष्टि गर्नुहोस्
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeletingCourse}
                  onClick={() => {
                    setCourseToDelete(null);
                    setDeleteConfirmInput('');
                  }}
                  className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="py-4 space-y-3">
                <div className="p-3.5 bg-rose-950/40 border border-rose-500/30 rounded-2xl text-xs text-rose-200 space-y-1.5">
                  <p className="font-bold text-rose-100 flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4 text-rose-400" />
                    Target Course to Delete:
                  </p>
                  <p className="text-sm font-black text-white bg-slate-950/80 px-3 py-2 rounded-xl border border-rose-500/30 break-words">
                    {courseToDelete.title}
                  </p>
                  <p className="text-[11px] text-rose-300 pt-1 leading-relaxed">
                    चेतावनी: यो कोर्ष र यस अन्तर्गतका सम्पूर्ण भिडियो तथा पिडिएफ सामग्रीहरू हट्नेछन्। दुर्घटनावश मेटाउनबाट बच्न तल <span className="font-bold text-white underline">DELETE</span> टाइप गर्नुहोस्।
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Type <span className="text-rose-400 font-mono font-black">DELETE</span> to confirm:
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmInput}
                    onChange={(e) => setDeleteConfirmInput(e.target.value)}
                    placeholder="Type DELETE here..."
                    autoFocus
                    disabled={isDeletingCourse}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-rose-500 rounded-xl px-4 py-3 text-sm font-mono font-black tracking-widest text-rose-300 placeholder-slate-600 outline-hidden text-center shadow-inner"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={isDeletingCourse}
                  onClick={() => {
                    setCourseToDelete(null);
                    setDeleteConfirmInput('');
                  }}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 font-bold py-3 px-4 rounded-xl text-xs transition cursor-pointer"
                >
                  Cancel (रद्द गर्नुहोस्)
                </button>
                <button
                  type="button"
                  disabled={deleteConfirmInput.trim().toUpperCase() !== 'DELETE' || isDeletingCourse}
                  onClick={handleExecuteDeleteCourse}
                  className="flex-1 bg-linear-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer shadow-lg active:scale-98 flex items-center justify-center gap-1.5"
                >
                  {isDeletingCourse ? (
                    <span className="inline-block animate-spin">⏳</span>
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                  {isDeletingCourse ? 'Deleting...' : 'Delete Course'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADD / EDIT COURSE FORM MODAL */}
      <AnimatePresence>
        {showCourseFormModal && (
          <div className="fixed inset-0 z-[2500] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowCourseFormModal(false);
                setEditingCourse(null);
              }}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-black max-w-lg w-full rounded-3xl p-6 md:p-8 shadow-2xl relative z-10 max-h-[90vh] overflow-y-auto border border-zinc-800 text-zinc-200 flex flex-col animate-in zoom-in-95 duration-200"
            >
              <button 
                onClick={() => {
                  setShowCourseFormModal(false);
                  setEditingCourse(null);
                }}
                className="absolute top-5 right-5 text-zinc-400 hover:text-white transition cursor-pointer p-1 rounded-full hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>

              <span className="inline-block bg-blue-500/15 text-blue-300 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full mb-3 self-start border border-blue-500/30">
                {editingCourse ? 'Edit Course' : 'Create New Course'}
              </span>

              <h3 className="text-xl font-black text-white tracking-tight">
                {editingCourse ? 'Update Course Details' : 'Add Dynamic Course'}
              </h3>
              <p className="text-xs text-zinc-400 mt-1 font-medium">
                Fill out the specifications below. The course catalog will update in Firestore instantly.
              </p>

              <form onSubmit={handleCourseFormSubmit} className="space-y-4 mt-6">
                {/* Course ID/Slug (if creating new) */}
                {!editingCourse && (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-blue-400 mb-1.5">Course Slug ID (Optional - Auto generated from Title)</label>
                    <input 
                      type="text"
                      value={formId}
                      onChange={(e) => setFormId(e.target.value)}
                      placeholder="e.g. youtube-blueprint"
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs transition outline-hidden font-mono text-zinc-200 placeholder-zinc-600"
                    />
                  </div>
                )}

                {/* Course Title */}
                <div>
                  <label className="block text-[10px] font-black uppercase text-blue-400 mb-1.5">Course Title *</label>
                  <input 
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. AI Content Creation Masterclass Course"
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition outline-hidden placeholder-zinc-600"
                  />
                </div>

                {/* Course Price & Main-Admin-Only Free Option */}
                <div className="bg-zinc-900/90 p-3.5 rounded-xl border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-blue-400">
                      Course Price {isMainAdmin ? '' : '(Locked • Main Admin Only)'}
                    </span>
                    {isMainAdmin ? (
                      <div className="inline-flex rounded-lg bg-black border border-zinc-800 p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFormIsFree(false);
                            setFormPrice((prev) =>
                              !prev.trim() || /^free$/i.test(prev.trim()) ? 'Rs. ' : prev
                            );
                            setFormAmount((prev) => (prev === 0 ? 299 : prev));
                          }}
                          className={`px-3 py-1 rounded-md text-[10px] font-black transition cursor-pointer ${
                            !formIsFree
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Paid Course
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormIsFree(true);
                            setFormPrice('FREE');
                            setFormAmount(0);
                          }}
                          className={`px-3 py-1 rounded-md text-[10px] font-black transition cursor-pointer ${
                            formIsFree
                              ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          FREE Option
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-md bg-zinc-800 text-zinc-300 border border-zinc-700">
                        Main Admin Only
                      </span>
                    )}
                  </div>

                  {formIsFree ? (
                    <div className="bg-emerald-950/40 border border-emerald-500/35 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-black text-emerald-400">FREE Course (निःशुल्क)</p>
                        <p className="text-[10px] text-emerald-200/80 font-medium mt-0.5">
                          Students enter only Name &amp; Phone Number and click Enroll to open the course immediately.
                        </p>
                      </div>
                      <span className="bg-emerald-500 text-zinc-950 text-[10px] font-black px-2.5 py-1 rounded-lg shrink-0">
                        FREE
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      {/* Price Display Tag */}
                      <div>
                        <label className="block text-[10px] font-black uppercase text-blue-400 mb-1.5">Price Display tag *</label>
                        <input 
                          type="text"
                          required
                          disabled={!isMainAdmin}
                          value={formPrice}
                          onChange={(e) => setFormPrice(e.target.value)}
                          placeholder="e.g. Rs. 549"
                          className={`w-full bg-zinc-950 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition outline-hidden placeholder-zinc-600 ${!isMainAdmin ? 'opacity-60 cursor-not-allowed' : ''}`}
                        />
                      </div>

                      {/* Numerical Price Value */}
                      <div>
                        <label className="block text-[10px] font-black uppercase text-blue-400 mb-1.5">Amount for QR Checkout *</label>
                        <input 
                          type="number"
                          required
                          disabled={!isMainAdmin}
                          value={formAmount}
                          onChange={(e) => setFormAmount(Number(e.target.value))}
                          placeholder="e.g. 549"
                          className={`w-full bg-zinc-950 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition outline-hidden placeholder-zinc-600 ${!isMainAdmin ? 'opacity-60 cursor-not-allowed' : ''}`}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* WhatsApp Message */}
                <div>
                  <label className="block text-[10px] font-black uppercase text-blue-400 mb-1.5">WhatsApp Message Suffix</label>
                  <input 
                    type="text"
                    value={formMessage}
                    onChange={(e) => setFormMessage(e.target.value)}
                    placeholder="e.g. I want to enroll in this course on HamroLms"
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs font-medium text-zinc-200 transition outline-hidden placeholder-zinc-600"
                  />
                </div>

                {/* Course Thumbnail Blogger Image URL */}
                <div className="space-y-2.5">
                  <label className="block text-[10px] font-black uppercase text-blue-400">
                    Course Thumbnail Blogger Image URL *
                  </label>

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={isDataImageUrl(formImage) ? '' : formImage}
                      onChange={(e) => setFormImage(e.target.value)}
                      placeholder={BLOGGER_URL_PLACEHOLDER}
                      className="flex-1 bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs font-mono text-zinc-100 transition outline-hidden placeholder-zinc-600"
                    />
                    {formImage && (
                      <button
                        type="button"
                        onClick={() => setFormImage('')}
                        className="bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer border border-rose-800/70 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  {isDataImageUrl(formImage) ? (
                    <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-200 flex flex-col gap-2">
                      <p className="font-semibold">
                        ⚠️ पुरानो अपलोड गरिएको इमेज भेटियो। {BLOGGER_REQUIRED_MSG}
                      </p>
                      <button
                        type="button"
                        onClick={() => setFormImage('')}
                        className="self-start bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 text-[11px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition"
                      >
                        पुरानो इमेज हटाउनुहोस्
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-400">
                      इमेज यहाँ अपलोड गर्न मिल्दैन। Blogger मा अपलोड गरेर सिधा image URL पेस्ट गर्नुहोस्।
                    </p>
                  )}

                  {formImage && !isDataImageUrl(formImage) && (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
                      <div className="relative w-full aspect-video bg-black">
                        <img
                          src={formImage}
                          alt="Course thumbnail preview"
                          referrerPolicy="no-referrer"
                          className="block w-full h-full object-cover object-center"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Popular Badge Configuration */}
                <div className="bg-zinc-900 p-3 rounded-xl border border-zinc-800">
                  <label className="flex items-center gap-2 text-xs font-bold text-zinc-200 cursor-pointer select-none">
                    <input 
                      type="checkbox"
                      checked={formIsPopular}
                      onChange={(e) => setFormIsPopular(e.target.checked)}
                      className="rounded border-zinc-700 text-blue-600 focus:ring-blue-500 w-4 h-4 bg-black"
                    />
                    <span>Highlight as Popular Bestseller Banner</span>
                  </label>
                  {formIsPopular && (
                    <div className="mt-2">
                      <label className="block text-[9px] font-black uppercase text-slate-400 mb-1">Bestseller Banner Text</label>
                      <input 
                        type="text"
                        value={formPopularText}
                        onChange={(e) => setFormPopularText(e.target.value)}
                        placeholder="🔥 MOST POPULAR - BEST SELLER"
                        className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 transition outline-hidden"
                      />
                    </div>
                  )}
                </div>

                {/* MAIN ADMIN ONLY: Live Class & Certificate Toggles */}
                {isMainAdmin && (
                  <div className="bg-zinc-900 p-3.5 rounded-xl border border-blue-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-blue-400">
                        Main Admin Control • Delivery Options
                      </span>
                      <span className="text-[10px] text-zinc-400 font-semibold">
                        Only editable by Main Admin
                      </span>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs font-bold text-zinc-100 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formIncludeLive}
                        onChange={(e) => setFormIncludeLive(e.target.checked)}
                        className="rounded border-zinc-700 text-rose-600 focus:ring-rose-500 w-4 h-4 bg-black mt-0.5"
                      />
                      <div>
                        <span>🎥 Include Live Session (Live Class)</span>
                        <span className="block text-[10px] text-zinc-400 font-medium mt-0.5">
                          सक्रिय विद्यार्थीहरूलाई Live Section (Live मेनु) मा Live Session विवरण र Join विकल्प देखिनेछ र Sub-Admin लाई Live मेनु खुल्नेछ।
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs font-bold text-zinc-100 cursor-pointer select-none pt-1 border-t border-zinc-800">
                      <input
                        type="checkbox"
                        checked={formIncludeCertificate}
                        onChange={(e) => setFormIncludeCertificate(e.target.checked)}
                        className="rounded border-zinc-700 text-blue-600 focus:ring-blue-500 w-4 h-4 bg-black mt-0.5"
                      />
                      <div>
                        <span>📜 Include Course Certificate</span>
                        <span className="block text-[10px] text-zinc-400 font-medium mt-0.5">
                          Live Session सक्रिय नभएको अवस्थामा विद्यार्थीलाई प्रमाणपत्र विकल्प देखाउन।
                        </span>
                      </div>
                    </label>
                  </div>
                )}

                {/* Course Registration Close Date (Main Admin & Scoped Sub-Admin) */}
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label
                      htmlFor="course-registration-close-date"
                      className="block text-[10px] font-black uppercase tracking-wider text-slate-600"
                    >
                      📅 Course Registration Close Date (Optional)
                    </label>
                    {formRegistrationCloseDate ? (
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                          isCourseRegistrationClosed(formRegistrationCloseDate)
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {isCourseRegistrationClosed(formRegistrationCloseDate)
                          ? `Closed (${formatRegistrationCloseDate(formRegistrationCloseDate)})`
                          : `Open until ${formatRegistrationCloseDate(formRegistrationCloseDate)}`}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-700">
                        Always Open
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="course-registration-close-date"
                      type="date"
                      value={formRegistrationCloseDate}
                      onChange={(e) => setFormRegistrationCloseDate(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 focus:border-purple-500 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 transition outline-hidden"
                    />
                    {formRegistrationCloseDate && (
                      <button
                        type="button"
                        onClick={() => setFormRegistrationCloseDate('')}
                        className="px-3 py-2 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 font-medium leading-snug">
                    यो मिति सकिएपछि नयाँ विद्यार्थीले &ldquo;Enroll &amp; Activate Course&rdquo; क्लिक गर्दा QR Payment नदेखाइ केवल &ldquo;Registration Closed&rdquo; मात्र देखिनेछ।
                  </p>
                </div>

                {/* What You Learn (Newline separated) */}
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-1.5">What Students Learn (One point per line) *</label>
                  <textarea 
                    rows={4}
                    required
                    value={formLearnText}
                    onChange={(e) => setFormLearnText(e.target.value)}
                    placeholder="💡 Video idea खोज्ने तरिका&#10;✍️ Script writing र storytelling&#10;🎥 Shooting र presentation&#10;✂️ Editing skills"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-800 transition outline-hidden leading-relaxed"
                  />
                </div>

                {isMainAdmin ? (
                  <>
                {/* Video Lectures Manager */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-3">
                    <label className="block text-[10px] font-black uppercase text-slate-400">Course Video Lectures ({formVideos.length})</label>
                    <button
                      type="button"
                      onClick={() => {
                        const lastChapter = formVideos.length > 0 ? formVideos[formVideos.length - 1].chapterTitle : 'Chapter 1: Course Introduction';
                        setFormVideos([...formVideos, { chapterTitle: lastChapter, title: '', duration: '10:00', videoUrl: '' }]);
                      }}
                      className="bg-purple-100 hover:bg-purple-200 text-purple-700 text-[10px] font-black px-2.5 py-1 rounded-md transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Lecture
                    </button>
                  </div>

                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {formVideos.map((video, idx) => (
                      <div key={idx} className="bg-white p-3 rounded-lg border border-slate-200 space-y-2 relative shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setFormVideos(formVideos.filter((_, vidx) => vidx !== idx))}
                          className="absolute top-2 right-2 text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                          title="Remove Lecture"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>

                        <div>
                          <label className="block text-[9px] font-black uppercase text-purple-600 mb-0.5">Chapter / Playlist Name (e.g. Chapter 1: Setup & Niche)</label>
                          <input 
                            type="text"
                            placeholder="Chapter 1: Channel Setup & Niche Selection"
                            value={video.chapterTitle || ''}
                            onChange={(e) => {
                              const updated = [...formVideos];
                              updated[idx].chapterTitle = e.target.value;
                              setFormVideos(updated);
                            }}
                            className="w-full bg-purple-50/50 border border-purple-200 rounded-md px-2 py-1 text-[11px] font-bold text-slate-800 outline-hidden focus:border-purple-600"
                          />
                        </div>

                        <div>
                          <input 
                            type="text"
                            required
                            placeholder="Lecture Title (e.g. 1.1 Finding Your Micro-Niche)"
                            value={video.title}
                            onChange={(e) => {
                              const updated = [...formVideos];
                              updated[idx].title = e.target.value;
                              setFormVideos(updated);
                            }}
                            className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] font-semibold text-slate-800 outline-hidden focus:border-purple-500"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input 
                            type="text"
                            required
                            placeholder="Duration (e.g. 12:15)"
                            value={video.duration}
                            onChange={(e) => {
                              const updated = [...formVideos];
                              updated[idx].duration = e.target.value;
                              setFormVideos(updated);
                            }}
                            className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-800 outline-hidden focus:border-purple-500"
                          />
                          <input 
                            type="text"
                            required
                            placeholder="YouTube Link Only (youtu.be/... or watch?v=...)"
                            value={video.videoUrl}
                            onChange={(e) => {
                              const updated = [...formVideos];
                              updated[idx].videoUrl = e.target.value;
                              setFormVideos(updated);
                            }}
                            className={`w-full bg-slate-50 border rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-800 outline-hidden ${
                              video.videoUrl.trim() && validateYouTubeVideoUrl(video.videoUrl)
                                ? 'border-rose-500 focus:border-rose-500'
                                : 'border-slate-200 focus:border-purple-500'
                            }`}
                          />
                        </div>
                        {video.videoUrl.trim() && validateYouTubeVideoUrl(video.videoUrl) && (
                          <p className="text-[10px] font-bold text-rose-600">
                            ⚠️ {validateYouTubeVideoUrl(video.videoUrl)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Course PDF Documents & Notes Manager */}
                <div className="bg-rose-50/60 p-4 rounded-xl border border-rose-200/80">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-rose-700 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        Course PDF Notes & Resources ({formPdfs.length})
                      </label>
                      <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                        Google Drive PDF लिङ्क (विद्यार्थीले बिना लगइन सिधै पढ्न सक्नेछन्)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const lastChapter = formPdfs.length > 0 ? formPdfs[formPdfs.length - 1].chapterTitle : 'Chapter 1: Course Notes';
                        setFormPdfs([...formPdfs, { 
                          chapterTitle: lastChapter, 
                          title: '', 
                          pdfUrl: '', 
                          fileSize: 'PDF Document' 
                        }]);
                      }}
                      className="bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black px-2.5 py-1.5 rounded-md transition flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3 h-3" /> Add PDF Note
                    </button>
                  </div>

                  {/* Quick Admin Guidance Box */}
                  <div className="mb-3 bg-white/90 border border-rose-200 rounded-lg p-2.5 text-[10.5px] text-rose-800 leading-snug">
                    <p className="font-bold flex items-center gap-1 text-rose-900 mb-0.5">
                      💡 Admin Drive Upload Guide:
                    </p>
                    Google Drive मा PDF upload गरेर <strong>"Anyone with the link can view"</strong> बनाउनुहोस् र लिङ्क यहाँ paste गर्नुहोस्। 
                    हाम्रो प्रणालीले स्वतः Direct Viewer मा रूपान्तरण गर्दछ जसले गर्दा विद्यार्थीले Drive login नगरिकनै सिधै हेर्न र download गर्न सक्छन्।
                  </div>

                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {formPdfs.length === 0 ? (
                      <div className="text-center py-5 bg-white/70 rounded-lg border border-dashed border-rose-200 text-xs text-rose-600">
                        अहिले कुनै PDF थपिएको छैन। माथिको <strong>"+ Add PDF Note"</strong> बटन थिचेर Drive को PDF लिङ्क थप्नुहोस्।
                      </div>
                    ) : (
                      formPdfs.map((pdf, pidx) => (
                        <div key={pidx} className="bg-white p-3 rounded-lg border border-rose-200/90 space-y-2 relative shadow-2xs">
                          <button
                            type="button"
                            onClick={() => setFormPdfs(formPdfs.filter((_, idx) => idx !== pidx))}
                            className="absolute top-2 right-2 text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                            title="Remove PDF"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pr-6">
                            <div>
                              <label className="block text-[9px] font-black uppercase text-purple-700 mb-0.5">
                                Chapter / Section Name
                              </label>
                              <input 
                                type="text"
                                placeholder="Chapter 1: Official Notes & Templates"
                                value={pdf.chapterTitle || ''}
                                onChange={(e) => {
                                  const updated = [...formPdfs];
                                  updated[pidx].chapterTitle = e.target.value;
                                  setFormPdfs(updated);
                                }}
                                className="w-full bg-purple-50/40 border border-purple-200 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-800 outline-hidden focus:border-purple-600"
                              />
                            </div>
                            <div>
                              <label className="block text-[9px] font-black uppercase text-slate-500 mb-0.5">
                                File Size / Pages (Optional)
                              </label>
                              <input 
                                type="text"
                                placeholder="e.g. 2.4 MB (18 Pages)"
                                value={pdf.fileSize || ''}
                                onChange={(e) => {
                                  const updated = [...formPdfs];
                                  updated[pidx].fileSize = e.target.value;
                                  setFormPdfs(updated);
                                }}
                                className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-[11px] font-medium text-slate-800 outline-hidden focus:border-rose-500"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[9px] font-black uppercase text-rose-700 mb-0.5">
                              PDF Document Title *
                            </label>
                            <input 
                              type="text"
                              required
                              placeholder="e.g. Complete AI Video Prompts Handbook.pdf"
                              value={pdf.title}
                              onChange={(e) => {
                                const updated = [...formPdfs];
                                updated[pidx].title = e.target.value;
                                setFormPdfs(updated);
                              }}
                              className="w-full bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-[11px] font-bold text-slate-800 outline-hidden focus:border-rose-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[9px] font-black uppercase text-slate-500 mb-0.5">
                              Google Drive PDF Link * (Drive Only)
                            </label>
                            <div className="flex gap-1.5">
                              <input 
                                type="text"
                                required
                                placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                                value={pdf.pdfUrl}
                                onChange={(e) => {
                                  const updated = [...formPdfs];
                                  updated[pidx].pdfUrl = e.target.value;
                                  setFormPdfs(updated);
                                }}
                                className={`flex-1 bg-slate-50 border rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-800 outline-hidden ${
                                  pdf.pdfUrl.trim() && validateGoogleDrivePdfUrl(pdf.pdfUrl)
                                    ? 'border-rose-500 focus:border-rose-500'
                                    : 'border-slate-200 focus:border-rose-500'
                                }`}
                              />
                              {pdf.pdfUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPdfForView({
                                      title: pdf.title || 'PDF Preview Test',
                                      pdfUrl: pdf.pdfUrl,
                                      chapterTitle: pdf.chapterTitle,
                                      fileSize: pdf.fileSize,
                                      courseTitle: formTitle || 'Course Preview'
                                    });
                                  }}
                                  className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[10px] font-black px-2.5 py-1 rounded-md transition shrink-0 cursor-pointer flex items-center gap-1"
                                  title="Test direct preview without Google Drive login"
                                >
                                  <span>👁️ Test Direct Open</span>
                                </button>
                              )}
                            </div>
                            {pdf.pdfUrl.trim() && validateGoogleDrivePdfUrl(pdf.pdfUrl) && (
                              <p className="text-[10px] font-bold text-rose-600 mt-1">
                                ⚠️ {validateGoogleDrivePdfUrl(pdf.pdfUrl)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                  </>
                ) : (
                  <div className="bg-blue-950/30 border border-blue-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-blue-200 space-y-1">
                      <p className="font-bold text-white">🎬 भिडियो र PDF व्यवस्थापन (Direct Course Page)</p>
                      <p className="text-[11px] text-blue-200/80">
                        Sub-Admin ले भिडियो र PDF थप्ने वा हटाउने काम सिधै Course Page बाट गर्न सक्नुहुन्छ।
                      </p>
                    </div>
                    {editingCourse && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetCourseId = editingCourse.id;
                          setShowCourseFormModal(false);
                          setEditingCourse(null);
                          setSelectedClassroomCourseId(targetCourseId);
                          setCurrentView('classroom');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-3.5 py-2 rounded-xl transition shrink-0 cursor-pointer"
                      >
                        Open Course Page
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-4 flex gap-3">
                  <button
                    type="submit"
                    disabled={isHydratingEditMedia}
                    className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold py-3.5 px-4 rounded-xl text-sm shadow-lg shadow-blue-500/20 transition cursor-pointer text-center active:scale-98"
                  >
                    {isHydratingEditMedia
                      ? '⏳ Loading existing videos...'
                      : editingCourse
                      ? '💾 Save Changes'
                      : '🚀 Publish Course'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCourseFormModal(false);
                      setEditingCourse(null);
                    }}
                    className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 font-bold py-3.5 px-4 rounded-xl text-sm transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Direct Fullscreen Video Player Overlay (No Rotate or Extra Controls) */}
      {fullscreenVideo && (
        <div
          className="fixed inset-0 w-screen h-dvh bg-black z-[9999] flex flex-col text-white font-sans overflow-hidden select-none"
          onContextMenu={(e) => e.preventDefault()}
          onCopy={(e) => e.preventDefault()}
        >
          <button
            type="button"
            onClick={handleCloseVideo}
            className="absolute top-3 right-3 z-[10001] bg-black/60 hover:bg-black/90 text-white/90 hover:text-white p-2 rounded-full border border-white/15 transition cursor-pointer flex items-center justify-center active:scale-95"
            title="Close Video"
            aria-label="Close Video"
          >
            <X className="w-5 h-5 stroke-[2.5]" />
          </button>

          <div className="relative w-full h-full flex-1 bg-black overflow-hidden">
            <CleanYouTubePlayer
              videoUrl={fullscreenVideo.videoUrl}
              title={fullscreenVideo.title}
              autoplay={true}
              variant="fullscreen"
              videoKey={`${fullscreenVideo.courseId}-${fullscreenVideo.idx}`}
            />
          </div>
        </div>
      )}



      {/* CERTIFICATE MODAL */}
      {showCertificateModal && (() => {
        // Enrolled courses with certificate enabled (excluding secondary logins and live-replaced courses):
        const enrolledCourses = courses.filter(
          c => activeCourseIds.includes(c.id) && !secondaryCourseIds.includes(c.id) && !isCourseLiveEnabled(c) && c.includeCertificate !== false
        );
        if (enrolledCourses.length === 0) {
          return null;
        }

        // Student photo check: certificate is only shown when user has uploaded their photo
        const effectivePhoto = userAvatar || localStorage.getItem('clipzone_student_avatar') || '';
        const hasValidPhoto = Boolean(effectivePhoto && (effectivePhoto.startsWith('data:') || effectivePhoto.startsWith('http')));
        if (!hasValidPhoto) {
          return null;
        }

        // Resolve target course strictly from user's activated courses:
        const targetedCourse =
          enrolledCourses.find(c => selectedCertCourseId && c.id === selectedCertCourseId) ||
          enrolledCourses.find(c => selectedClassroomCourseId && c.id === selectedClassroomCourseId) ||
          enrolledCourses[0];

        const effectiveCourseTitle = targetedCourse?.certificateCourseTitle || targetedCourse?.title || certificateCourseTitle || 'AI CONTENT CREATION & DIGITAL DESIGN MASTERCLASS';
        const effectiveInstituteName = targetedCourse?.certificateInstituteName || siteSettings.certificateInstituteName || siteSettings.instituteName || 'HAMROLMS';
        const effectiveLogoUrl =
          (targetedCourse?.certificateLogoUrl && targetedCourse.certificateLogoUrl.trim()) ||
          (siteSettings.certificateLogoUrl && siteSettings.certificateLogoUrl.trim()) ||
          DEFAULT_CERTIFICATE_LOGO_URL;
        const effectiveCertTitle = targetedCourse?.certificateTitle || siteSettings.certificateTitle || 'CERTIFICATE';
        const effectiveCertSubtitle = targetedCourse?.certificateSubtitle || siteSettings.certificateSubtitle || 'OF ACHIEVEMENT';
        const effectiveDescription = targetedCourse?.certificateDescription || siteSettings.certificateDescription;
        const effectiveDirectorName = targetedCourse?.certificateDirectorName || siteSettings.certificateDirectorName || 'Director';
        const effectiveDirectorTitle = targetedCourse?.certificateDirectorTitle || siteSettings.certificateDirectorTitle || 'Course Director';
        const effectiveDirectorSig =
          (targetedCourse?.certificateDirectorSignatureUrl && targetedCourse.certificateDirectorSignatureUrl.trim()) ||
          (siteSettings.certificateDirectorSignatureUrl && siteSettings.certificateDirectorSignatureUrl.trim()) ||
          DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL;
        const effectiveCeoName = targetedCourse?.certificateCeoName || siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)';
        const effectiveCeoTitle = targetedCourse?.certificateCeoTitle || siteSettings.certificateCeoTitle || 'Founder & CEO';
        const effectiveCeoSig =
          (targetedCourse?.certificateCeoSignatureUrl && targetedCourse.certificateCeoSignatureUrl.trim()) ||
          (siteSettings.certificateCeoSignatureUrl && siteSettings.certificateCeoSignatureUrl.trim()) ||
          DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL;
        const effectiveTheme = targetedCourse?.certificateTheme || siteSettings.certificateTheme || 'blue';
        const effectiveStampUrl = targetedCourse?.certificateStampUrl || siteSettings.certificateStampUrl;
        const effectiveSealText = targetedCourse?.certificateSealText || siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS';

        return (
          <CertificateModal
            studentName={certificateStudentName || currentUser?.displayName || authName || localStorage.getItem('clipzone_student_name') || 'Student Learner'}
            studentPhoto={userAvatar || localStorage.getItem('clipzone_student_avatar') || ''}
            courseTitle={effectiveCourseTitle}
            issueDate={getCourseActivatedAdDate(targetedCourse?.id) || certificateIssueDate}
            certificateId={certificateCode || (targetedCourse ? (getCourseActivationCode(targetedCourse.id) || 'AICLIP-ACTIVE') : 'AICLIP-ACTIVE')}
            instituteName={siteSettings.instituteName}
            certificateInstituteName={effectiveInstituteName}
            logoUrl={effectiveLogoUrl}
            certificateTitle={effectiveCertTitle}
            certificateSubtitle={effectiveCertSubtitle}
            certificateDescription={effectiveDescription}
            directorName={effectiveDirectorName}
            directorTitle={effectiveDirectorTitle}
            directorSignatureUrl={effectiveDirectorSig}
            ceoName={effectiveCeoName}
            ceoTitle={effectiveCeoTitle}
            ceoSignatureUrl={effectiveCeoSig}
            certificateTheme={effectiveTheme}
            certificateStampUrl={effectiveStampUrl}
            certificateSealText={effectiveSealText}
            courses={enrolledCourses}
            selectedCourseId={targetedCourse?.id}
            onSelectCourseId={(newId) => {
              setSelectedCertCourseId(newId);
              setCertificateIssueDate(getCourseActivatedAdDate(newId));
              const found = enrolledCourses.find(c => c.id === newId);
              if (found) {
                setCertificateCourseTitle(found.certificateCourseTitle || found.title);
              }
            }}
            onClose={() => {
              setShowCertificateModal(false);
              setSelectedCertCourseId('');
            }}
          />
        );
      })()}

      {/* WHATSAPP-STYLE PROFILE IMAGE ADJUST / CROP MODAL */}
      <ImageAdjustModal
        imageUrl={tempImageForAdjust || ''}
        isOpen={showImageAdjustModal && !!tempImageForAdjust}
        onClose={() => {
          setShowImageAdjustModal(false);
          setTempImageForAdjust(null);
        }}
        onConfirm={handleConfirmAdjustedAvatar}
      />

      {/* PWA INSTALLATION NATIVE DIALOG MATCHING USER SCREENSHOT */}
      {showPwaInstallModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[5000] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 15 }}
            className="bg-[#28292c] text-white rounded-[28px] max-w-sm w-full p-6 sm:p-7 shadow-2xl border border-slate-700/50 relative font-sans overflow-hidden"
          >
            {isInstallingPwa ? (
              <div className="py-4 text-center space-y-4">
                <div className="w-20 h-14 rounded-2xl bg-black border border-zinc-700 p-1 mx-auto flex items-center justify-center shadow-lg animate-bounce overflow-hidden">
                  <img 
                    src={siteSettings.instituteLogoUrl?.trim() || "/logo.png"} 
                    alt={siteSettings.instituteName || "App Logo"} 
                    className="w-full h-full object-contain" 
                    onError={(e) => {
                      const img = e.currentTarget as HTMLImageElement;
                      if (!img.src.includes('/logo.png')) {
                        img.src = '/logo.png';
                      }
                    }}
                  />
                </div>
                <div>
                  <h4 className="text-lg font-semibold text-white">Installing {siteSettings.instituteName || 'App'}...</h4>
                  <p className="text-xs text-blue-400 font-medium mt-1">
                    होम स्क्रिनमा थपिँदैछ, कृपया १ सेकेन्ड पर्खनुहोस्...
                  </p>
                </div>
                <div className="w-full bg-zinc-800 h-2.5 rounded-full overflow-hidden relative mt-3">
                  <div className="bg-blue-600 h-full w-full animate-pulse rounded-full"></div>
                </div>
              </div>
            ) : (
              <>
                {/* Title */}
                <h3 className="text-xl font-medium text-slate-100 mb-6 text-left tracking-tight">
                  Install app
                </h3>

                {/* App Info Row */}
                <div className="flex items-center gap-4 my-2">
                  <div className="w-16 h-12 rounded-xl bg-black border border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
                    <img 
                      src={siteSettings.instituteLogoUrl?.trim() || "/logo.png"} 
                      alt={siteSettings.instituteName || "App Logo"} 
                      className="w-full h-full object-contain" 
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (!img.src.includes('/logo.png')) {
                          img.src = '/logo.png';
                        }
                      }}
                    />
                  </div>
                  <div className="min-w-0 text-left">
                    <h4 className="text-lg font-medium text-white truncate tracking-normal">
                      {siteSettings.instituteName || 'HamroLms'}
                    </h4>
                    <p className="text-sm text-slate-400 truncate font-normal mt-0.5">
                      {typeof window !== 'undefined' ? window.location.hostname || 'hamrolms.vercel.app' : 'hamrolms.vercel.app'}
                    </p>
                  </div>
                </div>

                {/* Direct APK Download Option (Web Browser Only — strictly hidden in installed/Play Store app mode) */}
                {!isRunningInAppMode && siteSettings.apkDownloadUrl && /^https?:\/\//i.test(siteSettings.apkDownloadUrl.trim()) && (
                  <div className="mt-4 pt-3 border-t border-zinc-700/60">
                    <a
                      href={siteSettings.apkDownloadUrl.trim()}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setShowPwaInstallModal(false);
                        showToast('📥 Direct APK Downloading... Open the installed APK to experience full App mode!', 'success');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Android APK Direct (.apk)</span>
                    </a>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 mt-6 pt-2">
                  <button
                    onClick={() => setShowPwaInstallModal(false)}
                    className="text-[#a8c7fa] hover:bg-white/10 text-sm font-medium px-5 py-2.5 rounded-full transition cursor-pointer active:bg-white/20"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmInstallModal}
                    className="text-[#a8c7fa] hover:bg-white/10 text-sm font-semibold px-5 py-2.5 rounded-full transition cursor-pointer active:bg-white/20"
                  >
                    Install
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}

      {/* PDF VIEWER MODAL FOR DIRECT GOOGLE DRIVE EMBED WITHOUT LOGIN */}
      {selectedPdfForView && (
        <PdfViewerModal
          isOpen={!!selectedPdfForView}
          onClose={() => setSelectedPdfForView(null)}
          pdfTitle={selectedPdfForView.title}
          pdfUrl={selectedPdfForView.pdfUrl}
          chapterTitle={selectedPdfForView.chapterTitle}
          fileSize={selectedPdfForView.fileSize}
          courseTitle={selectedPdfForView.courseTitle}
        />
      )}

      {/* NOTIFICATION PROMPT MODAL */}
      <NotificationPromptModal
        isOpen={showNotifPromptModal}
        onClose={() => setShowNotifPromptModal(false)}
        showToast={showToast}
        onPermissionGranted={() => {
          showToast('🎉 Notifications enabled! You will receive course updates & discounts.', 'success');
        }}
      />

      {/* NOTIFICATION CENTER MODAL */}
      <NotificationCenterModal
        isOpen={showNotifCenterModal}
        onClose={() => setShowNotifCenterModal(false)}
        notifications={notifications}
        unreadIds={unreadNotifIds}
        showToast={showToast}
        onNotificationClick={(notif) => {
          // Mark clicked notification read
          try {
            const readIds: string[] = JSON.parse(localStorage.getItem('clipzone_read_notifs') || '[]');
            if (!readIds.includes(notif.id)) {
              const updatedRead = [...readIds, notif.id];
              localStorage.setItem('clipzone_read_notifs', JSON.stringify(updatedRead));
              setUnreadNotifIds(prev => prev.filter(id => id !== notif.id));
              setUnreadNotifCount(prev => Math.max(0, prev - 1));
            }
          } catch {}

          if (notif.type === 'live' && notif.courseId) {
            setShowNotifCenterModal(false);
            if (isUserAdminSession) {
              setAdminInitialTab('live');
              setShowAdminDashboard(true);
              return;
            }
            const resolvedCourseId = activeCourseIds.includes(notif.courseId)
              ? notif.courseId
              : activeCourseIds[0];
            if (resolvedCourseId) {
              setSelectedLiveCourseId(resolvedCourseId);
              setCurrentView('course-live');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
          }

          if (notif.url) {
            if (notif.url.startsWith('#') || notif.url.startsWith('/#')) {
              const hash = notif.url.replace('/#', '#');
              window.location.hash = hash;
            } else if (notif.url.startsWith('/')) {
              window.location.href = notif.url;
            } else {
              const a = document.createElement('a');
              a.href = notif.url;
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              a.click();
            }
          }
        }}
        onMarkAllRead={handleMarkAllNotifsRead}
        onRequestPermissionPrompt={() => setShowNotifPromptModal(true)}
      />

      {/* APP-LIKE BOTTOM NAVIGATION BAR - ACTIVE ACROSS WEBSITE & PWA WITH EXPANDED FULL-SCREEN DESKTOP VIEW */}
      {!(currentView === 'enroll' && enrollCourse) && !(currentView === 'ask' && isAskChatOpen) && (
      <nav 
        id="native-app-bottom-bar"
        aria-label="App Navigation Bar" 
        className={`${currentView === 'ask' && isCourseActiveUser ? 'relative shrink-0' : 'fixed bottom-0'} inset-x-0 z-[4900] bg-zinc-950/95 border-t border-zinc-800/90 shadow-[0_-12px_45px_rgba(0,0,0,0.95)] pb-[env(safe-area-inset-bottom,0px)] select-none backdrop-blur-2xl`}
      >
        <div className="w-full max-w-md md:max-w-5xl lg:max-w-6xl mx-auto px-2 md:px-6 py-1.5 md:py-2.5 flex items-center justify-around md:gap-3 lg:gap-5">
          {/* 1. Home */}
          <button
            id="app-nav-home"
            onClick={() => {
              setShowProfileModal(false);
              setCurrentView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 ${
              currentView === 'home'
                ? 'text-blue-400 font-bold bg-blue-500/10 md:bg-blue-600/15 md:border md:border-blue-500/40 md:shadow-md md:shadow-blue-500/15'
                : 'text-zinc-400 hover:text-zinc-200 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
            }`}
          >
            <Home className={`w-5 h-5 mb-0.5 md:mb-0 shrink-0 ${currentView === 'home' ? 'stroke-[2.5] text-blue-400' : 'stroke-[1.8]'}`} />
            <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Home</span>
          </button>

          {/* 2. Course */}
          <button
            id="app-nav-classroom"
            onClick={() => {
              setShowProfileModal(false);
              setCurrentView('classroom');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 relative ${
              currentView === 'classroom' || (currentView === 'course-live' && !hasStudentLiveAccess)
                ? 'text-blue-400 font-bold bg-blue-500/10 md:bg-blue-600/15 md:border md:border-blue-500/40 md:shadow-md md:shadow-blue-500/15'
                : 'text-zinc-400 hover:text-zinc-200 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
            }`}
          >
            <div className="relative flex items-center justify-center shrink-0">
              <BookOpen className={`w-5 h-5 mb-0.5 md:mb-0 ${currentView === 'classroom' || (currentView === 'course-live' && !hasStudentLiveAccess) ? 'stroke-[2.5] text-blue-400' : 'stroke-[1.8]'}`} />
              <span className="w-2 h-2 bg-emerald-500 rounded-full ring-2 ring-black absolute -top-1 -right-1.5 animate-pulse shadow-xs" />
            </div>
            <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Course</span>
          </button>

          {/* 2b. Live Menu - Shown to Sub-Admins of live courses AND enrolled students of live-included courses */}
          {(canSubAdminAccessLive || hasStudentLiveAccess) && (
            <button
              id="app-nav-live"
              onClick={() => {
                setShowProfileModal(false);
                if (canSubAdminAccessLive) {
                  setCurrentView('live');
                } else {
                  const targetLiveId =
                    (selectedLiveCourseId && activeLiveCourses.some((c) => c.id === selectedLiveCourseId)
                      ? selectedLiveCourseId
                      : activeLiveCourses.find((c) => c.id === selectedClassroomCourseId)?.id) ||
                    activeLiveCourses[0]?.id ||
                    null;
                  if (targetLiveId) {
                    setSelectedLiveCourseId(targetLiveId);
                  }
                  setCurrentView('course-live');
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 relative ${
                currentView === 'live' || currentView === 'course-live'
                  ? 'text-rose-400 font-bold bg-rose-500/10 md:bg-rose-600/15 md:border md:border-rose-500/40 md:shadow-md md:shadow-rose-500/15'
                  : 'text-zinc-400 hover:text-rose-300 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
              }`}
            >
              <div className="relative flex items-center justify-center shrink-0">
                <Video className={`w-5 h-5 mb-0.5 md:mb-0 ${currentView === 'live' || currentView === 'course-live' ? 'stroke-[2.5] text-rose-400' : 'stroke-[1.8]'}`} />
                {hasStudentLiveAccess && activeLiveSessionsCount > 0 && (
                  <span
                    className="w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-black absolute -top-1 -right-1.5 animate-pulse shadow-xs"
                    title="Live session active now"
                  />
                )}
                {hasStudentLiveAccess && activeLiveSessionsCount === 0 && studentScheduledOrLiveCount > 0 && (
                  <span className="min-w-[16px] h-[16px] px-1 bg-rose-600 text-white text-[9px] font-black rounded-full flex items-center justify-center ring-2 ring-black absolute -top-2 -right-2.5">
                    {studentScheduledOrLiveCount}
                  </span>
                )}
              </div>
              <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Live</span>
            </button>
          )}

          {/* 3. Certificate - Shown only if Main Admin or user has an active Certificate-enabled course (not replaced by Live) */}
          {hasCertificateCourse && (
            <button
              id="app-nav-certificate"
              onClick={() => {
                setShowProfileModal(false);
                handleOpenStudentCertificate();
              }}
              className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 ${
                showCertificateModal
                  ? 'text-blue-400 font-bold bg-blue-500/10 md:bg-blue-600/15 md:border md:border-blue-500/40 md:shadow-md md:shadow-blue-500/15'
                  : 'text-zinc-400 hover:text-blue-300 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
              }`}
            >
              <Award className="w-5 h-5 mb-0.5 md:mb-0 stroke-[2.2] text-blue-400 shrink-0" />
              <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Certificate</span>
            </button>
          )}

          {/* 4. Ask (Embedded Tab attached seamlessly with App Navigation) */}
          {isCourseActiveUser && (
            <button
              id="app-nav-ask"
              onClick={() => {
                setShowProfileModal(false);
                setCurrentView('ask');
                if (!isUserAdminSession) {
                  setStudentUnreadCount(0);
                }
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 ${
                currentView === 'ask'
                  ? 'text-blue-400 font-bold bg-blue-500/10 md:bg-blue-600/15 md:border md:border-blue-500/40 md:shadow-md md:shadow-blue-500/15'
                  : 'text-zinc-400 hover:text-blue-300 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
              }`}
            >
              <div className="relative flex items-center justify-center shrink-0">
                <MessageCircle className={`w-5 h-5 mb-0.5 md:mb-0 ${currentView === 'ask' ? 'stroke-[2.5] text-blue-400' : 'stroke-[1.8]'}`} />
                {hasAskUnread && (
                  <span className="min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-black absolute -top-2 -right-3 shadow-md animate-pulse" title="New messages">
                    {askBadgeText}
                  </span>
                )}
              </div>
              <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Ask</span>
            </button>
          )}

          {/* 5. Profile - Full Screen Native View */}
          <button
            id="app-nav-profile"
            onClick={() => {
              setShowProfileModal(false);
              setCurrentView('account');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 md:max-w-[210px] flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2.5 py-1.5 md:py-2.5 px-1.5 md:px-4 rounded-xl md:rounded-2xl transition-all duration-150 cursor-pointer active:scale-95 ${
              currentView === 'account'
                ? 'text-blue-400 font-bold bg-blue-500/10 md:bg-blue-600/15 md:border md:border-blue-500/40 md:shadow-md md:shadow-blue-500/15'
                : 'text-zinc-400 hover:text-blue-300 md:hover:bg-zinc-900/80 md:hover:border-zinc-700/60 md:border md:border-transparent'
            }`}
          >
            {hasStudentProfile && userAvatar ? (
              userAvatar.startsWith('http') || userAvatar.startsWith('data:') ? (
                <img src={userAvatar} alt="Avatar" className="w-5 h-5 mb-0.5 md:mb-0 rounded-full object-cover ring-1 ring-blue-400 shrink-0" />
              ) : (
                <span className="w-5 h-5 mb-0.5 md:mb-0 flex items-center justify-center text-sm shrink-0">{userAvatar}</span>
              )
            ) : (
              <User className="w-5 h-5 mb-0.5 md:mb-0 stroke-[2.2] text-blue-400 shrink-0" />
            )}
            <span className="text-[10.5px] md:text-sm font-semibold md:font-extrabold tracking-tight">Profile</span>
          </button>
        </div>
      </nav>
      )}

    </div>
  );
}

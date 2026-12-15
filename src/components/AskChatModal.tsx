import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  X, 
  Send, 
  Check, 
  CheckCheck, 
  Lock, 
  MessageCircle, 
  Search,
  ShieldCheck,
  RefreshCw,
  Smile,
  Paperclip,
  CheckCircle2,
  MoreVertical,
  Trash2,
  RotateCcw,
  Info,
  Maximize2,
  Minimize2,
  Copy,
  Download,
  Image as ImageIcon,
  FileText,
  Eye,
  FileUp
} from 'lucide-react';
import { 
  ChatAttachment, 
  formatFileSize, 
  compressImageFile, 
  readDocumentFile, 
  downloadFileAttachment,
  sanitizeMessageAvatar,
  assertFirestoreMessageSize
} from '../utils/chatMedia';
import { 
  collection, 
  doc, 
  onSnapshot, 
  updateDoc, 
  query, 
  where,
  orderBy,
  increment,
  getDocs,
  limit,
  writeBatch
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
} from '../firebase';
import { VerifiedBadge } from './VerifiedBadge';
import { cleanLegacyLogoUrl } from '../data';
import { Course, SubAdminAccount, SubAdminPublicProfile, SupportMessage, SupportConversation, SiteSettingsConfig } from '../types';
import { getSubAdminCourseIds, getSubAdminCourseTitles } from '../utils/subAdminCourses';
import { getPublicSubAdminsCached } from '../services/lmsDataService';

type SubAdminTargetProfile = SubAdminAccount | SubAdminPublicProfile;
const getSubProfileKey = (s: SubAdminTargetProfile): string => ('code' in s && s.code ? s.code : s.id);
const isMainAdminProfile = (s?: SubAdminTargetProfile | null): boolean =>
  Boolean(s && (('code' in s && s.code === 'MAIN_ADMIN') || s.id === 'MAIN_ADMIN'));

interface AskChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  isRunningInAppMode: boolean;
  siteSettings: SiteSettingsConfig;
  currentUserId: string;
  initialStudentName: string;
  userEmail?: string;
  activeCourseName?: string;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  isAdmin?: boolean;
  adminRole?: 'main_admin' | 'sub_admin';
  subAdminSession?: SubAdminAccount | null;
  subAdmins?: SubAdminTargetProfile[];
  courses?: Course[];
  activeCourseIds?: string[];
  allActivationKeys?: any[];
  hasActivatedCourse?: boolean;
  onOpenActivationModal?: () => void;
  studentAvatar?: string;
  embedded?: boolean;
  canUseDirectFirestore?: boolean;
  onChatOpenChange?: (isOpenChat: boolean) => void;
}

const QUICK_QUESTION_CHIPS = [
  'Hello, I would like information about the course.',
  'How do I receive my Activation Key after payment?',
  'How do I download my Certificate?',
  'The video is taking a while to load, what should I do?'
];

const ADMIN_QUICK_PRESETS = [
  'Hello! How can I help you today?',
  'Your payment has been verified. Thank you!',
  'Your Activation Key is ready.',
  'Please send your payment screenshot or transaction ID.',
  'The issue has been resolved. Please try opening the video again.'
];

const SUB_ADMIN_TO_MAIN_PRESETS = [
  'Hello Main Admin! I need assistance regarding the course.',
  'Please share details about the course update or settings.',
  'Thank you!'
];

const WHATSAPP_QUICK_EMOJIS = ['😊', '👍', '🙏', '🚀', '💡', '❤️', '❓', '🔥', '🎓', '👏', '💯', '✅'];

export const AskChatModal: React.FC<AskChatModalProps> = ({
  isOpen,
  onClose,
  isRunningInAppMode,
  siteSettings,
  currentUserId,
  initialStudentName,
  userEmail = '',
  activeCourseName = '',
  showToast,
  isAdmin = false,
  adminRole = 'main_admin',
  subAdminSession = null,
  subAdmins = [],
  courses = [],
  activeCourseIds = [],
  allActivationKeys = [],
  hasActivatedCourse = false,
  onOpenActivationModal,
  studentAvatar = '',
  embedded = false,
  canUseDirectFirestore = true,
  onChatOpenChange
}) => {
  const isMainAdminMode = Boolean(isAdmin && adminRole === 'main_admin');
  const isSubAdminMode = Boolean(isAdmin && adminRole === 'sub_admin' && subAdminSession?.code);
  const brandName =
    (siteSettings.instituteName && !/official|admin/i.test(siteSettings.instituteName)
      ? siteSettings.instituteName
      : 'HamroLms'
    ).trim() || 'HamroLms';
  const officialLogoUrl = cleanLegacyLogoUrl(siteSettings.instituteLogoUrl);
  const isRenderableAvatar = (url?: string): boolean => {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    return (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('/')
    );
  };
  // Helper to ensure name is a real student name - strictly never "Student Learner" or generic placeholder
  const cleanRealName = (name: string | undefined | null): string => {
    if (!name) return '';
    const trimmed = name.trim();
    const lower = trimmed.toLowerCase();
    if (
      lower === 'student learner' ||
      lower === 'student' ||
      lower === 'learner' ||
      lower === 'clipzone student' ||
      lower === 'hamrolms student'
    ) {
      return '';
    }
    return trimmed;
  };

  // --------------------------------------------------------------------------
  // STUDENT VIEW STATES
  // --------------------------------------------------------------------------
  const [studentMessages, setStudentMessages] = useState<SupportMessage[]>([]);
  const [studentInputText, setStudentInputText] = useState('');
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [isStudentSending, setIsStudentSending] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [studentName, setStudentName] = useState(() => {
    const fromProp = cleanRealName(initialStudentName);
    if (fromProp) return fromProp;
    const fromStorage = cleanRealName(localStorage.getItem('clipzone_student_name'));
    if (fromStorage) return fromStorage;
    if (userEmail) {
      const p = userEmail.split('@')[0];
      return p.charAt(0).toUpperCase() + p.slice(1);
    }
    return 'Student';
  });
  const studentEndRef = useRef<HTMLDivElement>(null);
  const studentInputRef = useRef<HTMLInputElement>(null);
  const studentImageInputRef = useRef<HTMLInputElement>(null);
  const studentDocInputRef = useRef<HTMLInputElement>(null);
  const [studentPendingAttachment, setStudentPendingAttachment] = useState<ChatAttachment | null>(null);
  const [showStudentAttachMenu, setShowStudentAttachMenu] = useState(false);
  const [isStudentAttaching, setIsStudentAttaching] = useState(false);

  // --------------------------------------------------------------------------
  // ADMIN VIEW STATES (When user is Admin and opens Ask)
  // --------------------------------------------------------------------------
  const [adminConversations, setAdminConversations] = useState<SupportConversation[]>([]);
  const [selectedAdminConvId, setSelectedAdminConvId] = useState<string | null>(null);
  const [adminMessages, setAdminMessages] = useState<SupportMessage[]>([]);
  const [adminReplyText, setAdminReplyText] = useState('');
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [isAdminSending, setIsAdminSending] = useState(false);
  const [isLoadingAdminConvs, setIsLoadingAdminConvs] = useState(true);
  const adminEndRef = useRef<HTMLDivElement>(null);
  const adminReplyInputRef = useRef<HTMLInputElement>(null);
  const adminImageInputRef = useRef<HTMLInputElement>(null);
  const adminDocInputRef = useRef<HTMLInputElement>(null);
  const [adminPendingAttachment, setAdminPendingAttachment] = useState<ChatAttachment | null>(null);
  const [showAdminAttachMenu, setShowAdminAttachMenu] = useState(false);
  const [isAdminAttaching, setIsAdminAttaching] = useState(false);

  // Shared Copy & Lightbox States
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  // Full-screen mode state - defaults to true so Ask opens in full screen
  const [isFullScreen, setIsFullScreen] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('clipzone_ask_fullscreen');
      return stored !== null ? stored === 'true' : true;
    } catch (e) {
      return true;
    }
  });

  const toggleFullScreen = () => {
    setIsFullScreen(prev => {
      const next = !prev;
      try {
        localStorage.setItem('clipzone_ask_fullscreen', String(next));
      } catch (e) {}
      return next;
    });
  };

  // --------------------------------------------------------------------------
  // CANONICAL STUDENT USER ID: strictly ensure student messages use the same permanent conversation doc
  // --------------------------------------------------------------------------
  const effectiveUserId = useMemo(() => {
    if (isAdmin) return currentUserId;
    const cleanName = cleanRealName(studentName) || cleanRealName(initialStudentName);
    if (Array.isArray(allActivationKeys)) {
      const match = allActivationKeys.find((k: any) => {
        if (k.claimedByUid && k.claimedByUid === currentUserId) return true;
        if (cleanName && k.studentName && k.studentName.trim().toLowerCase() === cleanName.toLowerCase()) return true;
        if (cleanName && k.claimedByName && k.claimedByName.trim().toLowerCase() === cleanName.toLowerCase()) return true;
        if (userEmail && k.claimedByEmail && k.claimedByEmail.toLowerCase() === userEmail.toLowerCase()) return true;
        return false;
      });
      if (match?.claimedByUid) {
        try {
          localStorage.setItem('clipzone_student_uid', match.claimedByUid);
        } catch (e) {}
        return match.claimedByUid;
      }
    }
    return currentUserId;
  }, [isAdmin, currentUserId, studentName, initialStudentName, userEmail, allActivationKeys]);

  // --------------------------------------------------------------------------
  // STUDENT ROUTING TO ASSIGNED COURSE SUB-ADMIN (NEVER EXPOSES SUBADMIN CODES)
  // --------------------------------------------------------------------------
  const [fallbackActiveSubAdmins, setFallbackActiveSubAdmins] = useState<SubAdminTargetProfile[]>([]);
  const [isLoadingSubAdmins, setIsLoadingSubAdmins] = useState(false);
  const [studentMsgLimit, setStudentMsgLimit] = useState(30);
  const [hasMoreStudentMsgs, setHasMoreStudentMsgs] = useState(false);
  const [adminConvLimit, setAdminConvLimit] = useState(25);
  const [hasMoreAdminConvs, setHasMoreAdminConvs] = useState(false);
  const [adminMsgLimit, setAdminMsgLimit] = useState(30);
  const [hasMoreAdminMsgs, setHasMoreAdminMsgs] = useState(false);
  const syncedAvatarRef = useRef<{ convId: string; avatar: string } | null>(null);

  useEffect(() => {
    if (!isOpen || isAdmin) return;
    if (Array.isArray(subAdmins) && subAdmins.length > 0) {
      setIsLoadingSubAdmins(false);
      return;
    }
    let cancelled = false;
    setIsLoadingSubAdmins(true);
    getPublicSubAdminsCached(false)
      .then((list) => {
        if (!cancelled) {
          setFallbackActiveSubAdmins(list.filter((s) => s.status === 'active'));
          setIsLoadingSubAdmins(false);
        }
      })
      .catch((err) => {
        console.warn('AskChatModal sub_admin_profiles fallback fetch error:', err);
        if (!cancelled) setIsLoadingSubAdmins(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isAdmin, subAdmins]);

  const studentSubAdminTargets = useMemo(() => {
    if (isAdmin) return [];
    const subPool = (subAdmins && subAdmins.length > 0 ? subAdmins : fallbackActiveSubAdmins) || [];
    const activeSubs = subPool.filter((s) => s.status === 'active');
    if (activeSubs.length === 0) return [];

    const normText = (v?: string) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const resolveCourseAliases = (cid: string): string[] => {
      const aliases = [cid];
      if (cid === 'al-master-class-course-by-al-clipzone') {
        aliases.push('Ai master class course by Ai clipzone');
      } else if (cid === 'Ai master class course by Ai clipzone') {
        aliases.push('al-master-class-course-by-al-clipzone');
      }
      return aliases;
    };

    const expandedCourseIds = new Set<string>();
    (activeCourseIds || []).forEach((cid) => {
      resolveCourseAliases(cid).forEach((alias) => expandedCourseIds.add(alias));
    });

    const targets: { courseId: string; courseTitle: string; courseWhatsapp?: string; subAdmin: SubAdminTargetProfile }[] = [];
    const targetBySubKey = new Map<string, { courseId: string; courseTitle: string; courseWhatsapp?: string; subAdmin: SubAdminTargetProfile }>();

    const upsertTarget = (matchedSub: SubAdminTargetProfile, courseId: string, courseTitle: string, courseWhatsapp?: string) => {
      const subKey = getSubProfileKey(matchedSub);
      const existing = targetBySubKey.get(subKey);
      if (!existing) {
        const entry = {
          courseId,
          courseTitle,
          courseWhatsapp,
          subAdmin: matchedSub
        };
        targetBySubKey.set(subKey, entry);
        targets.push(entry);
      } else {
        const existingTitles = existing.courseTitle
          .split(' • ')
          .map((t) => t.trim())
          .filter(Boolean);
        if (courseTitle && !existingTitles.some((t) => normText(t) === normText(courseTitle))) {
          existingTitles.push(courseTitle);
          existing.courseTitle = existingTitles.join(' • ');
        }
        if (!existing.courseWhatsapp && courseWhatsapp) {
          existing.courseWhatsapp = courseWhatsapp;
        }
      }
    };

    const subMatchesCourse = (s: SubAdminTargetProfile, aliases: string[], titleNorm: string) => {
      const sIds = getSubAdminCourseIds(s);
      if (sIds.some((id) => aliases.includes(id))) return true;
      if (titleNorm) {
        const sTitles = getSubAdminCourseTitles(s, courses);
        if (sTitles.some((t) => normText(t) === titleNorm)) return true;
      }
      return false;
    };

    const checkCourseList = expandedCourseIds.has('course-all')
      ? courses
      : courses.filter((c) => expandedCourseIds.has(c.id));

    checkCourseList.forEach((crs) => {
      const crsAliases = resolveCourseAliases(crs.id);
      const crsTitleNorm = normText(crs.title);
      const matchedSubs = activeSubs.filter((s) => subMatchesCourse(s, crsAliases, crsTitleNorm));
      matchedSubs.forEach((matchedSub) => {
        upsertTarget(matchedSub, crs.id, crs.title, crs.paymentConfig?.whatsappNumber);
      });
    });

    if (expandedCourseIds.has('course-all')) {
      activeSubs.forEach((matchedSub) => {
        const subIds = getSubAdminCourseIds(matchedSub);
        const subTitles = getSubAdminCourseTitles(matchedSub, courses);
        upsertTarget(
          matchedSub,
          subIds[0] || matchedSub.courseId,
          subTitles.join(' • ') || matchedSub.courseTitle
        );
      });
    }

    expandedCourseIds.forEach((cid) => {
      if (cid === 'course-all') return;
      const matchedSubs = activeSubs.filter((s) => getSubAdminCourseIds(s).includes(cid));
      matchedSubs.forEach((matchedSub) => {
        const matchedTitle =
          courses.find((c) => c.id === cid)?.title ||
          getSubAdminCourseTitles(matchedSub, courses)[0] ||
          matchedSub.courseTitle;
        upsertTarget(matchedSub, cid, matchedTitle);
      });
    });

    if (Array.isArray(allActivationKeys)) {
      allActivationKeys.forEach((k: any) => {
        if (!k || k.status === 'expired' || k.status === 'deleted') return;
        const kAliases = k.courseId ? resolveCourseAliases(k.courseId) : [];
        const kTitleNorm = normText(k.courseTitle);
        const matchedSubs = activeSubs.filter((s) => subMatchesCourse(s, kAliases, kTitleNorm));
        matchedSubs.forEach((matchedSub) => {
          upsertTarget(
            matchedSub,
            k.courseId || matchedSub.courseId,
            k.courseTitle || getSubAdminCourseTitles(matchedSub, courses)[0] || matchedSub.courseTitle
          );
        });
      });
    }

    return targets;
  }, [isAdmin, subAdmins, fallbackActiveSubAdmins, activeCourseIds, courses, allActivationKeys]);

  const [selectedStudentSubCode, setSelectedStudentSubCode] = useState<string>('');
  const [legacyConvIdMap, setLegacyConvIdMap] = useState<Record<string, string>>({});
  const [studentConvMetaMap, setStudentConvMetaMap] = useState<
    Record<string, { lastMessage: string; lastMessageAt: number; lastSender: string; unreadUserCount: number; unreadAdminCount: number }>
  >({});

  useEffect(() => {
    if (isAdmin || studentSubAdminTargets.length === 0) {
      if (selectedStudentSubCode) setSelectedStudentSubCode('');
      return;
    }
    if (selectedStudentSubCode && !studentSubAdminTargets.some((t) => getSubProfileKey(t.subAdmin) === selectedStudentSubCode)) {
      setSelectedStudentSubCode('');
    }
  }, [isAdmin, studentSubAdminTargets, selectedStudentSubCode]);

  // Fetch conversation summaries once on modal open (single bounded getDocs instead of N separate listeners)
  useEffect(() => {
    if (!isOpen || isAdmin || !canUseDirectFirestore || studentSubAdminTargets.length === 0) {
      setStudentConvMetaMap({});
      setLegacyConvIdMap({});
      return;
    }
    const uid = effectiveUserId || currentUserId;
    if (!uid || uid.startsWith('local_') || isFirestoreQuotaCooldownActive()) return;

    let cancelled = false;
    getDocs(query(collection(db, 'support_conversations'), where('userId', '==', uid), limit(15)))
      .then((snap) => {
        if (cancelled) return;
        const metaMap: Record<string, { lastMessage: string; lastMessageAt: number; lastSender: string; unreadUserCount: number; unreadAdminCount: number }> = {};
        const convIdLookup: Record<string, string> = {};

        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const matchedTarget = studentSubAdminTargets.find((t) => {
            const subKey = getSubProfileKey(t.subAdmin);
            const subCourseIds = getSubAdminCourseIds(t.subAdmin);
            if (d.subAdminCode && 'code' in t.subAdmin && d.subAdminCode === t.subAdmin.code) return true;
            if (d.subAdminProfileId && d.subAdminProfileId === t.subAdmin.id) return true;
            if (docSnap.id.startsWith(`substudent__${subKey}__`) || docSnap.id.startsWith(`substudent_p__${t.subAdmin.id}__`)) return true;
            if (d.courseId && (d.courseId === t.courseId || subCourseIds.includes(d.courseId))) return true;
            return false;
          });

          if (!matchedTarget) return;
          const targetKey = getSubProfileKey(matchedTarget.subAdmin);
          const existing = metaMap[targetKey];
          const incomingAt = Number(d.lastMessageAt || 0);
          if (!existing || incomingAt >= existing.lastMessageAt) {
            convIdLookup[targetKey] = docSnap.id;
            metaMap[targetKey] = {
              lastMessage: d.lastMessage || '',
              lastMessageAt: incomingAt,
              lastSender: d.lastSender || 'user',
              unreadUserCount: d.unreadUserCount || 0,
              unreadAdminCount: d.unreadAdminCount || 0,
            };
          }
        });

        setLegacyConvIdMap(convIdLookup);
        setStudentConvMetaMap(metaMap);
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAdmin, canUseDirectFirestore, studentSubAdminTargets, effectiveUserId, currentUserId]);

  const activeStudentTarget = useMemo(() => {
    if (!selectedStudentSubCode || studentSubAdminTargets.length === 0) return null;
    return studentSubAdminTargets.find((t) => getSubProfileKey(t.subAdmin) === selectedStudentSubCode) || null;
  }, [studentSubAdminTargets, selectedStudentSubCode]);

  const studentConvId = useMemo(() => {
    const uid = effectiveUserId || currentUserId;
    if (!uid || !activeStudentTarget) return '';
    const targetKey = getSubProfileKey(activeStudentTarget.subAdmin);
    if (legacyConvIdMap[targetKey]) return legacyConvIdMap[targetKey];
    if ('code' in activeStudentTarget.subAdmin && activeStudentTarget.subAdmin.code) {
      return `substudent__${activeStudentTarget.subAdmin.code}__${uid}`;
    }
    return `substudent_p__${activeStudentTarget.subAdmin.id}__${uid}`;
  }, [effectiveUserId, currentUserId, activeStudentTarget, legacyConvIdMap]);

  const hasActiveChatOpen = Boolean(
    isOpen && (isAdmin ? selectedAdminConvId : activeStudentTarget)
  );

  useEffect(() => {
    onChatOpenChange?.(hasActiveChatOpen);
    return () => {
      onChatOpenChange?.(false);
    };
  }, [hasActiveChatOpen, onChatOpenChange]);

  // --------------------------------------------------------------------------
  // WHATSAPP "CLEAR CHAT FROM OWN ONLY" STATES
  // --------------------------------------------------------------------------
  const [studentClearedAt, setStudentClearedAt] = useState<number>(() => {
    if (typeof window === 'undefined' || !studentConvId) return 0;
    return Number(localStorage.getItem(`clipzone_chat_cleared_user_${studentConvId}`) || 0);
  });
  const [studentMenuOpen, setStudentMenuOpen] = useState(false);
  const [showStudentClearConfirm, setShowStudentClearConfirm] = useState(false);

  const [adminClearedAt, setAdminClearedAt] = useState<number>(0);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [showAdminClearConfirm, setShowAdminClearConfirm] = useState(false);

  // Sync student name prop when it changes and contains a real name
  useEffect(() => {
    const cleanProp = cleanRealName(initialStudentName);
    if (cleanProp && cleanProp !== studentName) {
      setStudentName(cleanProp);
      localStorage.setItem('clipzone_student_name', cleanProp);
    }
  }, [initialStudentName]);

  // Sync student clearedAt timestamp whenever studentConvId changes
  useEffect(() => {
    if (studentConvId) {
      const local = Number(localStorage.getItem(`clipzone_chat_cleared_user_${studentConvId}`) || 0);
      setStudentClearedAt(local);
    } else {
      setStudentClearedAt(0);
    }
  }, [studentConvId]);

  // Sync student avatar at most once per conversation/avatar mismatch
  useEffect(() => {
    const effectivePhoto = studentAvatar || localStorage.getItem('clipzone_student_avatar') || '';
    if (!isOpen || isAdmin || !canUseDirectFirestore || !studentConvId || !effectivePhoto || effectivePhoto.length > 200000 || studentMessages.length === 0) {
      return;
    }
    if (
      syncedAvatarRef.current &&
      syncedAvatarRef.current.convId === studentConvId &&
      syncedAvatarRef.current.avatar === effectivePhoto
    ) {
      return;
    }
    syncedAvatarRef.current = { convId: studentConvId, avatar: effectivePhoto };
    updateDoc(doc(db, 'support_conversations', studentConvId), {
      userAvatar: effectivePhoto,
      updatedAt: Date.now()
    }).catch(() => {});
  }, [isOpen, isAdmin, canUseDirectFirestore, studentConvId, studentAvatar, studentMessages.length]);

  // Listen to student conversation doc for remote cleared timestamp
  useEffect(() => {
    if (!isOpen || isAdmin || !canUseDirectFirestore || !studentConvId || isFirestoreQuotaCooldownActive()) return;
    const convRef = doc(db, 'support_conversations', studentConvId);
    const unsub = onSnapshot(
      convRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const d = docSnap.data();
          if (d.clearedByUserAt !== undefined) {
            setStudentClearedAt((prev) => Math.max(prev, d.clearedByUserAt || 0));
          }
        }
      },
      (err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        console.warn('Could not sync cleared chat state:', err);
      }
    );
    return () => unsub();
  }, [isOpen, isAdmin, canUseDirectFirestore, studentConvId]);

  useEffect(() => {
    setStudentMsgLimit(30);
    setHasMoreStudentMsgs(false);
  }, [studentConvId]);

  // Sync admin clearedAt timestamp whenever selected conversation changes
  useEffect(() => {
    setAdminMsgLimit(30);
    setHasMoreAdminMsgs(false);
    if (selectedAdminConvId) {
      const local = Number(localStorage.getItem(`clipzone_chat_cleared_admin_${selectedAdminConvId}`) || 0);
      const conv = adminConversations.find(c => c.id === selectedAdminConvId);
      const remote = conv?.clearedByAdminAt || 0;
      setAdminClearedAt(Math.max(local, remote));
      setAdminMenuOpen(false);
    } else {
      setAdminClearedAt(0);
      setAdminMenuOpen(false);
    }
  }, [selectedAdminConvId, adminConversations]);

  // ==========================================================================
  // 1. STUDENT MODE: Listener strictly for student's assigned Sub-Admin thread
  // ==========================================================================
  useEffect(() => {
    if (!isOpen || isAdmin || !canUseDirectFirestore || !studentConvId) {
      if (!isAdmin) setStudentMessages([]);
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;

    const messagesRef = collection(db, 'support_conversations', studentConvId, 'messages');
    const q = query(messagesRef, orderBy('timestamp', 'desc'), limit(studentMsgLimit + 1));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setHasMoreStudentMsgs(snapshot.docs.length > studentMsgLimit);
        const targetDocs = snapshot.docs.slice(0, studentMsgLimit).reverse();
        const loadedMsgs: SupportMessage[] = [];
        const seenRefs: any[] = [];

        targetDocs.forEach((docSnap) => {
          const data = docSnap.data();
          loadedMsgs.push({
            id: docSnap.id,
            conversationId: studentConvId,
            sender: data.sender || 'user',
            senderName: data.senderName || 'Student',
            text: data.text || '',
            timestamp: data.timestamp || Date.now(),
            isSeen: data.isSeen ?? false,
            status: data.status ?? (data.isSeen ? 'seen' : 'sent'),
            seenAt: data.seenAt,
            attachmentType: data.attachmentType,
            attachmentUrl: data.attachmentUrl,
            attachmentName: data.attachmentName,
            attachmentSize: data.attachmentSize
          });

          if (data.sender === 'admin' && !data.isSeen) {
            seenRefs.push(docSnap.ref);
          }
        });

        setStudentMessages(loadedMsgs);

        const activeSubKey = activeStudentTarget ? getSubProfileKey(activeStudentTarget.subAdmin) : '';
        const activeConvMeta = activeSubKey ? studentConvMetaMap[activeSubKey] : undefined;
        const currentUnread = activeConvMeta?.unreadUserCount || 0;

        if (seenRefs.length > 0 || (activeConvMeta && currentUnread > 0)) {
          const batch = writeBatch(db);
          const nowSeen = Date.now();
          seenRefs.slice(0, 400).forEach((ref) => {
            batch.update(ref, { isSeen: true, status: 'seen', seenAt: nowSeen });
          });
          if (activeConvMeta || currentUnread > 0) {
            batch.update(doc(db, 'support_conversations', studentConvId), { unreadUserCount: 0 });
          }
          batch.commit().catch(() => {});
          if (activeSubKey && activeConvMeta) {
            setStudentConvMetaMap((prev) =>
              prev[activeSubKey]
                ? { ...prev, [activeSubKey]: { ...prev[activeSubKey], unreadUserCount: 0 } }
                : prev
            );
          }
        }
      },
      (err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        console.warn('Could not sync student support messages live:', err);
      }
    );

    return () => unsubscribe();
  }, [isOpen, isAdmin, canUseDirectFirestore, studentConvId, studentMsgLimit]);

  // Filter messages based on WhatsApp-style local cleared timestamp
  const displayedStudentMessages = studentMessages.filter(
    (msg) => !studentClearedAt || msg.timestamp > studentClearedAt
  );

  // Scroll to bottom when student messages update
  useEffect(() => {
    if (isOpen && !isAdmin) {
      studentEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [displayedStudentMessages, isOpen, isAdmin]);

  // ==========================================================================
  // 2. ADMIN / SUB-ADMIN MODE: Role-isolated Messenger Listener (Scoped Query + Pagination)
  // ==========================================================================
  const selectedAdminConvIdRef = useRef<string | null>(selectedAdminConvId);
  useEffect(() => {
    selectedAdminConvIdRef.current = selectedAdminConvId;
  }, [selectedAdminConvId]);

  useEffect(() => {
    setAdminMsgLimit(30);
    setHasMoreAdminMsgs(false);
  }, [selectedAdminConvId]);

  useEffect(() => {
    if (!isOpen || !isAdmin || !canUseDirectFirestore) {
      if (isAdmin) {
        setAdminConversations([]);
        setIsLoadingAdminConvs(false);
      }
      return;
    }
    if (isFirestoreQuotaCooldownActive()) {
      setIsLoadingAdminConvs(false);
      return;
    }

    setIsLoadingAdminConvs(true);
    const convsRef = collection(db, 'support_conversations');
    const normTitle = (t?: string) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();

    if (isMainAdminMode) {
      const qMain = query(
        convsRef,
        where('channelType', '==', 'subadmin_mainadmin'),
        limit(adminConvLimit + 1)
      );

      const unsubscribe = onSnapshot(
        qMain,
        (snapshot) => {
          setHasMoreAdminConvs(snapshot.docs.length > adminConvLimit);
          const docsToUse = snapshot.docs.slice(0, adminConvLimit);
          const subDocMap = new Map<string, any>();
          docsToUse.forEach((docSnap) => {
            const d = docSnap.data();
            const code = d.subAdminCode || docSnap.id.replace('subadmin_main__', '');
            subDocMap.set(code, { id: docSnap.id, ...d });
          });

          const list: SupportConversation[] = [];
          const seen = new Set<string>();
          (subAdmins || []).forEach((sub) => {
            if (!('code' in sub) || !sub.code) return;
            seen.add(sub.code);
            const remote = subDocMap.get(sub.code);
            const subCourseIds = getSubAdminCourseIds(sub);
            const courseNames = getSubAdminCourseTitles(sub, courses);
            const courseNameDisplay = courseNames.join(', ');
            const avatar = sub.avatarUrl || remote?.userAvatar || '';
            list.push({
              id: `subadmin_main__${sub.code}`,
              userId: sub.code,
              userName: sub.name || 'Sub-Admin',
              userEmail: '',
              userAvatar: avatar,
              channelType: 'subadmin_mainadmin',
              subAdminCode: sub.code,
              subAdminName: sub.name,
              courseId: subCourseIds[0] || sub.courseId,
              activeCourse: courseNameDisplay,
              purchasedCourses: courseNames,
              lastMessage: remote?.lastMessage || 'No messages yet',
              lastMessageAt: remote?.lastMessageAt || sub.lastLoginAt || sub.createdAt || Date.now(),
              lastSender: remote?.lastSender || 'system',
              unreadAdminCount: remote?.unreadAdminCount || 0,
              unreadUserCount: remote?.unreadUserCount || 0,
              createdAt: remote?.createdAt || sub.createdAt || Date.now(),
              updatedAt: remote?.updatedAt || Date.now(),
              clearedByUserAt: remote?.clearedByUserAt || 0,
              clearedByAdminAt: remote?.clearedByAdminAt || 0
            });
          });

          subDocMap.forEach((remote, code) => {
            if (seen.has(code)) return;
            list.push({
              id: remote.id || `subadmin_main__${code}`,
              userId: code,
              userName: remote.subAdminName || remote.userName || 'Sub-Admin',
              userEmail: '',
              userAvatar: remote.userAvatar || '',
              channelType: 'subadmin_mainadmin',
              subAdminCode: code,
              subAdminName: remote.subAdminName || remote.userName,
              courseId: remote.courseId || '',
              activeCourse: remote.activeCourse || '',
              purchasedCourses: remote.activeCourse ? [remote.activeCourse] : [],
              lastMessage: remote.lastMessage || 'No messages yet',
              lastMessageAt: remote.lastMessageAt || remote.updatedAt || Date.now(),
              lastSender: remote.lastSender || 'user',
              unreadAdminCount: remote.unreadAdminCount || 0,
              unreadUserCount: remote.unreadUserCount || 0,
              createdAt: remote.createdAt || Date.now(),
              updatedAt: remote.updatedAt || Date.now(),
              clearedByUserAt: remote.clearedByUserAt || 0,
              clearedByAdminAt: remote.clearedByAdminAt || 0
            });
          });

          list.sort((a, b) => {
            const uDiff = (b.unreadAdminCount > 0 ? 1 : 0) - (a.unreadAdminCount > 0 ? 1 : 0);
            if (uDiff !== 0) return uDiff;
            return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
          });

          setAdminConversations(list);
          setIsLoadingAdminConvs(false);
        },
        (err) => {
          if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
          console.warn('Could not load main admin support conversations:', err);
          setIsLoadingAdminConvs(false);
        }
      );

      return () => unsubscribe();
    }

    if (isSubAdminMode && subAdminSession) {
      const officialThreadId = `subadmin_main__${subAdminSession.code}`;
      const subCourseIds = getSubAdminCourseIds(subAdminSession);
      const subCourseTitles = getSubAdminCourseTitles(subAdminSession, courses);
      const subTitleNorms = subCourseTitles.map(normTitle).filter(Boolean);

      let officialRemote: any = null;
      let studentDocs: { id: string; data: Record<string, any> }[] = [];

      const isKeyForThisSubCourse = (k: any) => {
        if (!k) return false;
        if (k.courseId && subCourseIds.includes(k.courseId)) return true;
        if (k.courseTitle && subTitleNorms.includes(normTitle(k.courseTitle))) return true;
        return false;
      };

      const getStudentKey = (name: string, email: string, uid: string, code?: string) => {
        const cName = cleanRealName(name).toLowerCase();
        if (cName) return `name_${cName}`;
        if (email && email.includes('@')) return `email_${email.toLowerCase()}`;
        if (code) return `code_${code.toLowerCase()}`;
        return `uid_${uid}`;
      };

      const rebuildSubAdminList = () => {
        const studentContactMap = new Map<string, SupportConversation>();

        studentDocs.forEach(({ id: docId, data: d }) => {
          const convSubCode = String(d.subAdminCode || '').trim();
          const belongsToDifferentSub = Boolean(convSubCode && convSubCode !== subAdminSession.code);
          const isNewPublicProfileConv =
            Boolean(subAdminSession.publicProfileId && d.subAdminProfileId === subAdminSession.publicProfileId) ||
            Boolean(subAdminSession.publicProfileId && docId.startsWith(`substudent_p__${subAdminSession.publicProfileId}__`));
          const belongsToSub =
            !belongsToDifferentSub &&
            ((d.channelType === 'student_subadmin' &&
              (convSubCode === subAdminSession.code ||
                isNewPublicProfileConv ||
                (d.courseId && subCourseIds.includes(d.courseId)) ||
                (d.activeCourse && subTitleNorms.includes(normTitle(d.activeCourse))))) ||
              docId.startsWith(`substudent__${subAdminSession.code}__`) ||
              isNewPublicProfileConv);

          if (!belongsToSub) return;

          const rawStudentId =
            d.userId ||
            (docId.startsWith(`substudent__${subAdminSession.code}__`)
              ? docId.replace(`substudent__${subAdminSession.code}__`, '')
              : subAdminSession.publicProfileId && docId.startsWith(`substudent_p__${subAdminSession.publicProfileId}__`)
              ? docId.replace(`substudent_p__${subAdminSession.publicProfileId}__`, '')
              : docId);
          const convRealName = cleanRealName(d.userName);

          const matchedKey = Array.isArray(allActivationKeys)
            ? allActivationKeys.find((k: any) => {
                if (!isKeyForThisSubCourse(k)) return false;
                if (k.claimedByUid && k.claimedByUid === rawStudentId) return true;
                if (k.claimedByEmail && d.userEmail && k.claimedByEmail.toLowerCase() === d.userEmail.toLowerCase()) return true;
                const kName = cleanRealName(k.studentName) || cleanRealName(k.claimedByName);
                if (kName && convRealName && kName.toLowerCase() === convRealName.toLowerCase()) return true;
                return false;
              })
            : undefined;

          let resolvedName = convRealName;
          if (!resolvedName && matchedKey) {
            resolvedName = cleanRealName(matchedKey.claimedByName) || cleanRealName(matchedKey.studentName);
          }
          if (!resolvedName && d.userEmail) {
            const ep = d.userEmail.split('@')[0];
            resolvedName = ep.charAt(0).toUpperCase() + ep.slice(1);
          }
          if (!resolvedName) resolvedName = 'Student';

          const matchedCourseObj = courses.find((c) => c.id === (d.courseId || matchedKey?.courseId));
          const courseTitle =
            matchedCourseObj?.title ||
            d.activeCourse ||
            matchedKey?.courseTitle ||
            subCourseTitles[0] ||
            'Course';
          const mergedCourseList = Array.from(
            new Set([
              ...(Array.isArray(d.purchasedCourses) ? d.purchasedCourses.filter(Boolean) : []),
              ...(courseTitle ? [courseTitle] : [])
            ])
          );

          const keyAvatar = matchedKey?.studentAvatar || '';
          const convAvatar = d.userAvatar || '';
          const resolvedAvatar =
            (matchedKey?.studentAvatarUpdatedAt || 0) >= (d.updatedAt || 0)
              ? keyAvatar || convAvatar
              : convAvatar || keyAvatar;

          const convObj: SupportConversation = {
            id: docId,
            userId: rawStudentId,
            userName: resolvedName,
            userEmail: d.userEmail || matchedKey?.claimedByEmail || '',
            userPhone: d.userPhone || '',
            userAvatar: resolvedAvatar,
            channelType: 'student_subadmin',
            subAdminCode: subAdminSession.code,
            subAdminName: subAdminSession.name,
            courseId: d.courseId || matchedKey?.courseId || subCourseIds[0] || subAdminSession.courseId,
            activeCourse: mergedCourseList.join(', ') || courseTitle,
            purchasedCourses: mergedCourseList.length > 0 ? mergedCourseList : [courseTitle],
            lastMessage: d.lastMessage || '',
            lastMessageAt: d.lastMessageAt || Date.now(),
            lastSender: d.lastSender || 'user',
            unreadAdminCount: d.unreadAdminCount || 0,
            unreadUserCount: d.unreadUserCount || 0,
            createdAt: d.createdAt || Date.now(),
            updatedAt: d.updatedAt || Date.now(),
            clearedByUserAt: d.clearedByUserAt || 0,
            clearedByAdminAt: d.clearedByAdminAt || 0
          };

          const dedupKey = getStudentKey(resolvedName, convObj.userEmail || '', rawStudentId, matchedKey?.code);
          const existing = studentContactMap.get(dedupKey);
          if (!existing) {
            studentContactMap.set(dedupKey, convObj);
          } else {
            const newerIsCurrent = (convObj.lastMessageAt || 0) >= (existing.lastMessageAt || 0);
            const bestAvatar = newerIsCurrent
              ? convObj.userAvatar || existing.userAvatar || ''
              : existing.userAvatar || convObj.userAvatar || '';
            const combinedCourses = Array.from(
              new Set([...(existing.purchasedCourses || []), ...(convObj.purchasedCourses || [])].filter(Boolean))
            );
            const merged = newerIsCurrent
              ? { ...existing, ...convObj, userAvatar: bestAvatar }
              : { ...convObj, ...existing, userAvatar: bestAvatar };
            merged.purchasedCourses = combinedCourses;
            merged.activeCourse = combinedCourses.join(', ') || merged.activeCourse;
            studentContactMap.set(dedupKey, merged);
          }
        });

        if (Array.isArray(allActivationKeys)) {
          allActivationKeys.forEach((key: any) => {
            const isUsed = key.status === 'used' || Boolean(key.claimedAt) || Boolean(key.activeDeviceId);
            if (!isUsed || !isKeyForThisSubCourse(key)) return;
            const buyerId = key.claimedByUid || (key.claimedByEmail ? `email_${key.claimedByEmail}` : null);
            if (!buyerId) return;

            const keyRealName = cleanRealName(key.claimedByName) || cleanRealName(key.studentName) || 'Student';
            const dedupKey = getStudentKey(keyRealName, key.claimedByEmail || '', buyerId, key.code || key.id);
            const matchedKeyCourse = courses.find((c) => c.id === key.courseId);
            const courseTitle = matchedKeyCourse?.title || key.courseTitle || subCourseTitles[0] || 'Course';
            const canonicalConvId = subAdminSession.publicProfileId
              ? `substudent_p__${subAdminSession.publicProfileId}__${buyerId}`
              : `substudent__${subAdminSession.code}__${buyerId}`;

            const existing = studentContactMap.get(dedupKey);
            if (!existing) {
              studentContactMap.set(dedupKey, {
                id: canonicalConvId,
                userId: buyerId,
                userName: keyRealName,
                userEmail: key.claimedByEmail || '',
                userPhone: '',
                userAvatar: key.studentAvatar || '',
                channelType: 'student_subadmin',
                subAdminCode: subAdminSession.code,
                ...(subAdminSession.publicProfileId ? { subAdminProfileId: subAdminSession.publicProfileId } : {}),
                subAdminName: subAdminSession.name,
                courseId: key.courseId || subCourseIds[0] || subAdminSession.courseId,
                activeCourse: courseTitle,
                purchasedCourses: [courseTitle],
                lastMessage: `Activated: ${key.code || key.id}`,
                lastMessageAt: key.claimedAt || key.createdAt || Date.now(),
                lastSender: 'system',
                unreadAdminCount: 0,
                unreadUserCount: 0,
                createdAt: key.createdAt || Date.now(),
                updatedAt: key.claimedAt || Date.now(),
                clearedByUserAt: 0,
                clearedByAdminAt: 0
              });
            } else {
              if (!cleanRealName(existing.userName) || existing.userName === 'Student') {
                existing.userName = keyRealName;
              }
              if (key.studentAvatar && (!existing.userAvatar || (key.studentAvatarUpdatedAt || 0) >= (existing.updatedAt || 0))) {
                existing.userAvatar = key.studentAvatar;
              }
              if (courseTitle) {
                const combined = Array.from(new Set([...(existing.purchasedCourses || []), courseTitle]));
                existing.purchasedCourses = combined;
                existing.activeCourse = combined.join(', ');
              }
            }
          });
        }

        const officialConv: SupportConversation = {
          id: officialThreadId,
          userId: 'MAIN_OFFICIAL_ADMIN',
          userName: brandName,
          userEmail: '',
          userAvatar: officialLogoUrl,
          channelType: 'subadmin_mainadmin',
          subAdminCode: subAdminSession.code,
          subAdminName: subAdminSession.name,
          courseId: subCourseIds[0] || subAdminSession.courseId,
          activeCourse: '',
          purchasedCourses: [],
          lastMessage: officialRemote?.lastMessage || `Chat with ${brandName}`,
          lastMessageAt: officialRemote?.lastMessageAt || Date.now(),
          lastSender: officialRemote?.lastSender || 'system',
          unreadAdminCount: officialRemote?.unreadAdminCount || 0,
          unreadUserCount: officialRemote?.unreadUserCount || 0,
          createdAt: officialRemote?.createdAt || Date.now(),
          updatedAt: officialRemote?.updatedAt || Date.now(),
          clearedByUserAt: officialRemote?.clearedByUserAt || 0,
          clearedByAdminAt: officialRemote?.clearedByAdminAt || 0
        };

        const studentsList = Array.from(studentContactMap.values());
        studentsList.sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
        setAdminConversations([officialConv, ...studentsList]);
        setIsLoadingAdminConvs(false);
      };

      const unsubOfficial = onSnapshot(
        doc(db, 'support_conversations', officialThreadId),
        (docSnap) => {
          officialRemote = docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
          rebuildSubAdminList();
        },
        (err) => {
          if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        }
      );

      const courseFilterIds = subCourseIds.slice(0, 30);
      const qStudents =
        courseFilterIds.length === 1
          ? query(convsRef, where('courseId', '==', courseFilterIds[0]), limit(adminConvLimit + 1))
          : courseFilterIds.length > 1
          ? query(convsRef, where('courseId', 'in', courseFilterIds), limit(adminConvLimit + 1))
          : query(convsRef, where('subAdminCode', '==', subAdminSession.code), limit(adminConvLimit + 1));

      const unsubStudents = onSnapshot(
        qStudents,
        (snapshot) => {
          setHasMoreAdminConvs(snapshot.docs.length > adminConvLimit);
          studentDocs = snapshot.docs.slice(0, adminConvLimit).map((docSnap) => ({
            id: docSnap.id,
            data: docSnap.data() as Record<string, any>
          }));
          rebuildSubAdminList();
        },
        (err) => {
          if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
          console.warn('Could not load sub-admin student conversations:', err);
          setIsLoadingAdminConvs(false);
        }
      );

      return () => {
        unsubOfficial();
        unsubStudents();
      };
    }

    setAdminConversations([]);
    setHasMoreAdminConvs(false);
    setIsLoadingAdminConvs(false);
  }, [
    isOpen,
    isAdmin,
    isMainAdminMode,
    isSubAdminMode,
    adminConvLimit,
    subAdminSession?.code,
    subAdminSession?.publicProfileId,
    subAdminSession?.courseId,
    subAdminSession?.courseTitle,
    subAdminSession?.courseIds?.join(','),
    subAdmins,
    courses,
    allActivationKeys,
    brandName,
    officialLogoUrl,
    canUseDirectFirestore
  ]);

  // ==========================================================================
  // 3. ADMIN / SUB-ADMIN MODE: Listener for messages in selected conversation
  // ==========================================================================
  useEffect(() => {
    if (!isOpen || !isAdmin || !canUseDirectFirestore || !selectedAdminConvId) {
      setAdminMessages([]);
      setHasMoreAdminMsgs(false);
      return;
    }
    if (isFirestoreQuotaCooldownActive()) return;

    const isSubViewingMainAdmin = isSubAdminMode && selectedAdminConvId.startsWith('subadmin_main__');
    const messagesRef = collection(db, 'support_conversations', selectedAdminConvId, 'messages');
    const q = query(messagesRef, orderBy('timestamp', 'desc'), limit(adminMsgLimit + 1));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setHasMoreAdminMsgs(snapshot.docs.length > adminMsgLimit);
        const rawDocs = snapshot.docs.slice(0, adminMsgLimit).reverse();
        const loadedMsgs: SupportMessage[] = [];
        const seenRefs: any[] = [];

        rawDocs.forEach((docSnap) => {
          const d = docSnap.data();
          loadedMsgs.push({
            id: docSnap.id,
            conversationId: selectedAdminConvId,
            sender: d.sender || 'user',
            senderName: d.senderName || 'User',
            senderAvatar: d.senderAvatar || d.userAvatar || '',
            text: d.text || '',
            timestamp: d.timestamp || Date.now(),
            isSeen: d.isSeen ?? false,
            status: d.status ?? (d.isSeen ? 'seen' : 'sent'),
            seenAt: d.seenAt,
            attachmentType: d.attachmentType,
            attachmentUrl: d.attachmentUrl,
            attachmentName: d.attachmentName,
            attachmentSize: d.attachmentSize
          });

          const shouldMarkSeen = isSubViewingMainAdmin
            ? (d.sender === 'admin' && !d.isSeen)
            : (d.sender === 'user' && !d.isSeen);

          if (shouldMarkSeen) {
            seenRefs.push(docSnap.ref);
          }
        });

        setAdminMessages(loadedMsgs);

        if (seenRefs.length > 0) {
          const batch = writeBatch(db);
          const nowSeen = Date.now();
          seenRefs.slice(0, 400).forEach((ref) => {
            batch.update(ref, { isSeen: true, status: 'seen', seenAt: nowSeen });
          });
          batch.set(
            doc(db, 'support_conversations', selectedAdminConvId),
            isSubViewingMainAdmin ? { unreadUserCount: 0 } : { unreadAdminCount: 0 },
            { merge: true }
          );
          batch.commit().catch(() => {});
        } else {
          const activeConv = adminConversations.find((c) => c.id === selectedAdminConvId);
          const currentUnread = isSubViewingMainAdmin
            ? (activeConv?.unreadUserCount || 0)
            : (activeConv?.unreadAdminCount || 0);
          if (currentUnread > 0) {
            updateDoc(
              doc(db, 'support_conversations', selectedAdminConvId),
              isSubViewingMainAdmin ? { unreadUserCount: 0 } : { unreadAdminCount: 0 }
            ).catch(() => {});
          }
        }
      },
      (err) => {
        console.warn('Could not load messages for selected admin conversation:', err);
      }
    );

    return () => unsubscribe();
  }, [isOpen, isAdmin, isSubAdminMode, canUseDirectFirestore, selectedAdminConvId, adminMsgLimit]);

  // Filter admin messages based on WhatsApp-style local cleared timestamp
  const displayedAdminMessages = adminMessages.filter(
    (msg) => !adminClearedAt || msg.timestamp > adminClearedAt
  );

  // Scroll to bottom when admin messages update
  useEffect(() => {
    if (isOpen && isAdmin) {
      adminEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [displayedAdminMessages, isOpen, isAdmin]);

  // --------------------------------------------------------------------------
  // WHATSAPP "CLEAR CHAT FROM OWN ONLY" HANDLERS
  // --------------------------------------------------------------------------
  const handleStudentClearChat = async () => {
    const now = Date.now();
    setStudentClearedAt(now);
    if (studentConvId) {
      localStorage.setItem(`clipzone_chat_cleared_user_${studentConvId}`, String(now));
      try {
        const convRef = doc(db, 'support_conversations', studentConvId);
        await updateDoc(convRef, {
          clearedByUserAt: now
        });
      } catch (e) {}
    }
    showToast?.('Chat cleared on your device', 'info');
    setShowStudentClearConfirm(false);
    setStudentMenuOpen(false);
  };

  const handleStudentRestoreChat = async () => {
    setStudentClearedAt(0);
    if (studentConvId) {
      localStorage.removeItem(`clipzone_chat_cleared_user_${studentConvId}`);
      try {
        const convRef = doc(db, 'support_conversations', studentConvId);
        await updateDoc(convRef, {
          clearedByUserAt: 0
        });
      } catch (e) {}
    }
    showToast?.('All chat history restored', 'success');
    setStudentMenuOpen(false);
  };

  const handleAdminClearChat = async () => {
    if (!selectedAdminConvId) return;
    const now = Date.now();
    setAdminClearedAt(now);
    localStorage.setItem(`clipzone_chat_cleared_admin_${selectedAdminConvId}`, String(now));
    try {
      const convRef = doc(db, 'support_conversations', selectedAdminConvId);
      await updateDoc(convRef, {
        clearedByAdminAt: now
      });
    } catch (e) {}
    showToast?.('Chat cleared for admin view only', 'info');
    setShowAdminClearConfirm(false);
    setAdminMenuOpen(false);
  };

  const handleAdminRestoreChat = async () => {
    if (!selectedAdminConvId) return;
    setAdminClearedAt(0);
    localStorage.removeItem(`clipzone_chat_cleared_admin_${selectedAdminConvId}`);
    try {
      const convRef = doc(db, 'support_conversations', selectedAdminConvId);
      await updateDoc(convRef, {
        clearedByAdminAt: 0
      });
    } catch (e) {}
    showToast?.('All chat history restored for admin', 'success');
    setAdminMenuOpen(false);
  };

  if (!isOpen) return null;

  // --------------------------------------------------------------------------
  // HANDLERS: COPY & ATTACHMENTS
  // --------------------------------------------------------------------------
  const handleCopyMessage = async (msg: SupportMessage) => {
    let textToCopy = msg.text || '';
    if (!textToCopy && msg.attachmentName) {
      textToCopy = `${msg.attachmentType === 'image' ? '📷 Photo' : '📄 Document'}: ${msg.attachmentName}`;
    }
    if (!textToCopy) return;

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedMessageId(msg.id);
      setTimeout(() => setCopiedMessageId(null), 2000);
      showToast?.('Copied to clipboard', 'success');
    } catch (e) {
      console.warn('Copy failed:', e);
      showToast?.('Failed to copy', 'error');
    }
  };

  const handleStudentImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsStudentAttaching(true);
      const attachment = await compressImageFile(file);
      setStudentPendingAttachment(attachment);
      setShowStudentAttachMenu(false);
      studentInputRef.current?.focus();
    } catch (err: any) {
      showToast?.(err.message || 'Could not process photo', 'error');
    } finally {
      setIsStudentAttaching(false);
      e.target.value = '';
    }
  };

  const handleStudentDocSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsStudentAttaching(true);
      const attachment = await readDocumentFile(file);
      setStudentPendingAttachment(attachment);
      setShowStudentAttachMenu(false);
      studentInputRef.current?.focus();
    } catch (err: any) {
      showToast?.(err.message || 'Could not load document', 'error');
    } finally {
      setIsStudentAttaching(false);
      e.target.value = '';
    }
  };

  const handleAdminImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsAdminAttaching(true);
      const attachment = await compressImageFile(file);
      setAdminPendingAttachment(attachment);
      setShowAdminAttachMenu(false);
      adminReplyInputRef.current?.focus();
    } catch (err: any) {
      showToast?.(err.message || 'Could not process photo', 'error');
    } finally {
      setIsAdminAttaching(false);
      e.target.value = '';
    }
  };

  const handleAdminDocSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsAdminAttaching(true);
      const attachment = await readDocumentFile(file);
      setAdminPendingAttachment(attachment);
      setShowAdminAttachMenu(false);
      adminReplyInputRef.current?.focus();
    } catch (err: any) {
      showToast?.(err.message || 'Could not load document', 'error');
    } finally {
      setIsAdminAttaching(false);
      e.target.value = '';
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS: STUDENT (Strictly messages assigned Course Sub-Admin ONLY)
  // --------------------------------------------------------------------------
  const handleStudentSendMessage = async (textToSend?: string) => {
    if (!isAdmin && !hasActivatedCourse) {
      showToast?.('🔒 Only students with an activated course can send messages.', 'error');
      if (onOpenActivationModal) {
        onClose();
        onOpenActivationModal();
      }
      return;
    }

    if (!activeStudentTarget || !studentConvId) {
      showToast?.('Support chat is currently unavailable.', 'error');
      return;
    }

    const targetUid = effectiveUserId || currentUserId;
    const text = (textToSend !== undefined ? textToSend : studentInputText).trim();
    if ((!text && !studentPendingAttachment) || isStudentSending || !targetUid) return;

    const now = Date.now();
    let finalStudentName = cleanRealName(studentName) || cleanRealName(initialStudentName);
    if (!finalStudentName) {
      finalStudentName = userEmail ? (userEmail.split('@')[0].charAt(0).toUpperCase() + userEmail.split('@')[0].slice(1)) : 'Student';
    }

    const effectiveAvatar = studentAvatar || localStorage.getItem('clipzone_student_avatar') || '';
    const msgPayload: Record<string, any> = {
      conversationId: studentConvId,
      sender: 'user',
      senderName: finalStudentName,
      senderAvatar: sanitizeMessageAvatar(effectiveAvatar),
      text,
      timestamp: now,
      isSeen: false,
      status: 'sent',
      attachmentType: studentPendingAttachment?.type || undefined,
      attachmentUrl: studentPendingAttachment?.url || undefined,
      attachmentName: studentPendingAttachment?.name || undefined,
      attachmentSize: studentPendingAttachment?.size || undefined
    };

    try {
      assertFirestoreMessageSize(msgPayload);
    } catch (sizeErr: any) {
      showToast?.(sizeErr?.message || 'File is too large. Please send a smaller file.', 'error');
      return;
    }

    setIsStudentSending(true);
    const attachmentToSend = studentPendingAttachment;
    setStudentInputText('');
    setStudentPendingAttachment(null);
    setShowEmojiBar(false);
    setShowStudentAttachMenu(false);

    try {
      const messagesRef = collection(db, 'support_conversations', studentConvId, 'messages');
      const msgRef = doc(messagesRef);
      const summaryText = text || (attachmentToSend?.type === 'image' ? '📷 Photo' : `📄 ${attachmentToSend?.name || 'Document'}`);

      const convRef = doc(db, 'support_conversations', studentConvId);
      const safeConvAvatar = effectiveAvatar && effectiveAvatar.length <= 200000 ? effectiveAvatar : undefined;
      const resolvedCourseTitle = activeStudentTarget.courseTitle || activeCourseName || '';
      const convPayload: Record<string, any> = {
        id: studentConvId,
        userId: targetUid,
        ...(currentUserId ? { ownerUid: currentUserId } : {}),
        userName: finalStudentName,
        userEmail: userEmail || '',
        ...(safeConvAvatar ? { userAvatar: safeConvAvatar } : {}),
        channelType: 'student_subadmin',
        subAdminProfileId: activeStudentTarget.subAdmin.id,
        ...('code' in activeStudentTarget.subAdmin && activeStudentTarget.subAdmin.code
          ? { subAdminCode: activeStudentTarget.subAdmin.code }
          : {}),
        subAdminName: activeStudentTarget.subAdmin.name || 'Support',
        courseId: activeStudentTarget.courseId || activeStudentTarget.subAdmin.courseId || '',
        activeCourse: resolvedCourseTitle,
        ...(resolvedCourseTitle ? { purchasedCourses: [resolvedCourseTitle] } : {}),
        lastMessage: summaryText,
        lastMessageAt: now,
        lastSender: 'user',
        unreadAdminCount: increment(1),
        unreadUserCount: 0,
        updatedAt: now
      };

      const batch = writeBatch(db);
      batch.set(msgRef, msgPayload);
      batch.set(convRef, convPayload, { merge: true });

      const subKey = getSubProfileKey(activeStudentTarget.subAdmin);
      setStudentConvMetaMap((prev) => ({
        ...prev,
        [subKey]: {
          lastMessage: summaryText,
          lastMessageAt: now,
          lastSender: 'user',
          unreadUserCount: 0,
          unreadAdminCount: (prev[subKey]?.unreadAdminCount || 0) + 1,
        },
      }));

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        batch.commit().catch((offlineErr) => {
          console.warn('Queued offline student message sync failed:', offlineErr);
        });
        showToast?.('Offline mode: Message will be sent once internet is connected.', 'info');
      } else {
        await batch.commit();
      }
    } catch (error: any) {
      console.error('Failed to send student message:', error);
      const errMsg = String(error?.message || '');
      if (errMsg.includes('exceeds') || error?.code === 'invalid-argument' || error?.code === 'resource-exhausted') {
        showToast?.('File or photo size is too large. Please send a smaller file.', 'error');
      } else if (error?.code === 'permission-denied') {
        showToast?.('Database permission error. Please try again.', 'error');
      } else {
        showToast?.('Failed to send message. Please try again.', 'error');
      }
      setStudentInputText(text);
      setStudentPendingAttachment(attachmentToSend);
    } finally {
      setIsStudentSending(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS: ADMIN / SUB-ADMIN
  // --------------------------------------------------------------------------
  const handleAdminSendReply = async (textToSend?: string) => {
    const text = (textToSend !== undefined ? textToSend : adminReplyText).trim();
    if ((!text && !adminPendingAttachment) || isAdminSending || !selectedAdminConvId) return;

    const now = Date.now();
    const targetConv = adminConversations.find(c => c.id === selectedAdminConvId);
    const isSubViewingMainAdmin = isSubAdminMode && selectedAdminConvId.startsWith('subadmin_main__');
    const isMainViewingSubAdmin = isMainAdminMode && (targetConv?.channelType === 'subadmin_mainadmin' || selectedAdminConvId.startsWith('subadmin_main__'));

    const msgSender: 'admin' | 'user' = isSubViewingMainAdmin ? 'user' : 'admin';
    const senderLabel = isSubAdminMode && subAdminSession ? subAdminSession.name : brandName;
    const senderPhoto = isSubAdminMode && subAdminSession ? subAdminSession.avatarUrl || '' : officialLogoUrl;

    const msgPayload: Record<string, any> = {
      conversationId: selectedAdminConvId,
      sender: msgSender,
      senderName: senderLabel,
      senderAvatar: sanitizeMessageAvatar(senderPhoto),
      text,
      timestamp: now,
      isSeen: false,
      status: 'sent',
      attachmentType: adminPendingAttachment?.type || undefined,
      attachmentUrl: adminPendingAttachment?.url || undefined,
      attachmentName: adminPendingAttachment?.name || undefined,
      attachmentSize: adminPendingAttachment?.size || undefined
    };

    try {
      assertFirestoreMessageSize(msgPayload);
    } catch (sizeErr: any) {
      showToast?.(sizeErr?.message || 'File is too large. Please send a smaller file.', 'error');
      return;
    }

    setIsAdminSending(true);
    const attachmentToSend = adminPendingAttachment;
    setAdminReplyText('');
    setAdminPendingAttachment(null);
    setShowAdminAttachMenu(false);

    try {
      const messagesRef = collection(db, 'support_conversations', selectedAdminConvId, 'messages');
      const msgRef = doc(messagesRef);
      const summaryText = text || (attachmentToSend?.type === 'image' ? 'Photo' : attachmentToSend?.name || 'Document');

      let realUserName = cleanRealName(targetConv?.userName);
      if (!realUserName && targetConv?.userEmail) {
        const ep = targetConv.userEmail.split('@')[0];
        realUserName = ep.charAt(0).toUpperCase() + ep.slice(1);
      }
      if (!realUserName) realUserName = 'Student';

      const convRef = doc(db, 'support_conversations', selectedAdminConvId);
      const convPayload: Record<string, any> = {
        id: selectedAdminConvId,
        lastMessage: summaryText,
        lastMessageAt: now,
        lastSender: msgSender,
        updatedAt: now
      };

      if (isSubViewingMainAdmin && subAdminSession) {
        const subCourseIds = getSubAdminCourseIds(subAdminSession);
        const subCourseTitles = getSubAdminCourseTitles(subAdminSession, courses);
        convPayload.channelType = 'subadmin_mainadmin';
        convPayload.subAdminCode = subAdminSession.code;
        convPayload.subAdminName = subAdminSession.name;
        convPayload.courseId = subCourseIds[0] || subAdminSession.courseId || '';
        convPayload.activeCourse = subCourseTitles.join(', ');
        convPayload.userId = subAdminSession.code;
        convPayload.userName = subAdminSession.name;
        if (subAdminSession.avatarUrl && subAdminSession.avatarUrl.length <= 200000) {
          convPayload.userAvatar = subAdminSession.avatarUrl;
        }
        convPayload.unreadAdminCount = increment(1);
        convPayload.unreadUserCount = 0;
      } else if (isMainViewingSubAdmin) {
        const code = targetConv?.subAdminCode || selectedAdminConvId.replace('subadmin_main__', '');
        convPayload.channelType = 'subadmin_mainadmin';
        convPayload.subAdminCode = code;
        convPayload.subAdminName = targetConv?.subAdminName || targetConv?.userName || code;
        convPayload.courseId = targetConv?.courseId || '';
        convPayload.activeCourse = targetConv?.activeCourse || '';
        convPayload.userId = code;
        convPayload.userName = targetConv?.userName || targetConv?.subAdminName || code;
        convPayload.unreadAdminCount = 0;
        convPayload.unreadUserCount = increment(1);
      } else if (isSubAdminMode && subAdminSession) {
        const subCourseIds = getSubAdminCourseIds(subAdminSession);
        const subCourseTitles = getSubAdminCourseTitles(subAdminSession, courses);
        const resolvedUserId =
          targetConv?.userId ||
          (selectedAdminConvId.includes('__')
            ? selectedAdminConvId.split('__').pop() || ''
            : selectedAdminConvId);
        convPayload.channelType = 'student_subadmin';
        convPayload.subAdminCode = subAdminSession.code;
        if (subAdminSession.publicProfileId) {
          convPayload.subAdminProfileId = subAdminSession.publicProfileId;
        }
        convPayload.subAdminName = subAdminSession.name;
        convPayload.courseId = targetConv?.courseId || subCourseIds[0] || subAdminSession.courseId || '';
        convPayload.activeCourse = targetConv?.activeCourse || subCourseTitles[0] || '';
        convPayload.userId = resolvedUserId;
        if (targetConv?.ownerUid) {
          convPayload.ownerUid = targetConv.ownerUid;
        } else if (
          resolvedUserId &&
          !resolvedUserId.startsWith('email_') &&
          !resolvedUserId.startsWith('dev_') &&
          !resolvedUserId.startsWith('local_') &&
          !resolvedUserId.startsWith('key_')
        ) {
          convPayload.ownerUid = resolvedUserId;
        }
        convPayload.userName = realUserName;
        convPayload.userEmail = targetConv?.userEmail || '';
        if (targetConv?.userAvatar && targetConv.userAvatar.length <= 200000) {
          convPayload.userAvatar = targetConv.userAvatar;
        }
        const safeCourses = (targetConv?.purchasedCourses && targetConv.purchasedCourses.length > 0)
          ? targetConv.purchasedCourses.filter(Boolean)
          : (subCourseTitles.length > 0 ? [subCourseTitles[0]] : []);
        convPayload.purchasedCourses = safeCourses;
        convPayload.unreadAdminCount = 0;
        convPayload.unreadUserCount = increment(1);
      }

      const batch = writeBatch(db);
      batch.set(msgRef, msgPayload);
      batch.set(convRef, convPayload, { merge: true });

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        batch.commit().catch((offlineErr) => {
          console.warn('Queued offline admin reply sync failed:', offlineErr);
        });
        showToast?.('Offline mode: Reply will be sent once internet is connected.', 'info');
      } else {
        await batch.commit();
      }
    } catch (error: any) {
      console.error('Failed to send reply:', error);
      const errMsg = String(error?.message || '');
      if (errMsg.includes('exceeds') || error?.code === 'invalid-argument' || error?.code === 'resource-exhausted') {
        showToast?.('File or photo size is too large. Please send a smaller file.', 'error');
      } else if (error?.code === 'permission-denied') {
        showToast?.('Database permission error. Please try again.', 'error');
      } else {
        showToast?.('Failed to send reply. Please try again.', 'error');
      }
      setAdminReplyText(text);
      setAdminPendingAttachment(attachmentToSend);
    } finally {
      setIsAdminSending(false);
    }
  };

  const formatMessageTime = (timestamp: number) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatRelativeTime = (timestamp: number) => {
    if (!timestamp) return '';
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Yesterday';
    return `${days}d`;
  };

  // Filter admin conversations by search query
  const filteredAdminConversations = adminConversations.filter((c) => {
    if (!adminSearchQuery.trim()) return true;
    const q = adminSearchQuery.toLowerCase();
    const coursesStr = (c.purchasedCourses || []).join(' ').toLowerCase();
    return (
      c.userName.toLowerCase().includes(q) ||
      (c.userEmail && c.userEmail.toLowerCase().includes(q)) ||
      (c.activeCourse && c.activeCourse.toLowerCase().includes(q)) ||
      (c.lastMessage && c.lastMessage.toLowerCase().includes(q)) ||
      coursesStr.includes(q)
    );
  });

  const selectedAdminConv = adminConversations.find(c => c.id === selectedAdminConvId);
  const isSelectedMainAdminChat = Boolean(isSubAdminMode && selectedAdminConv?.channelType === 'subadmin_mainadmin');

  const renderAdminContactAvatar = (conv: SupportConversation, sizeClass: string = 'w-11 h-11', clickable: boolean = false) => {
    const isSubMainRow = Boolean(isSubAdminMode && conv.channelType === 'subadmin_mainadmin');
    const src = isSubMainRow ? officialLogoUrl : conv.userAvatar;
    const initial = (conv.userName || 'A').charAt(0).toUpperCase();

    if (isSubMainRow || isRenderableAvatar(src)) {
      return (
        <img
          src={src || officialLogoUrl}
          alt={isSubMainRow ? brandName : conv.userName}
          onClick={
            clickable && (src || isSubMainRow)
              ? () => setLightboxImage({ url: src || officialLogoUrl, name: isSubMainRow ? brandName : conv.userName })
              : undefined
          }
          onError={(e) => {
            const img = e.currentTarget as HTMLImageElement;
            if (isSubMainRow && !img.src.includes('/logo.png')) {
              img.src = '/logo.png';
            } else {
              img.style.display = 'none';
            }
          }}
          className={`${sizeClass} rounded-full object-cover bg-zinc-900 border border-white/15 shadow-sm shrink-0 ${
            clickable ? 'cursor-pointer hover:ring-2 hover:ring-[#00a884]/60 transition' : ''
          }`}
        />
      );
    }

    return (
      <div
        className={`${sizeClass} rounded-full bg-gradient-to-br from-slate-700 to-zinc-800 border border-zinc-700 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-sm`}
      >
        {initial}
      </div>
    );
  };

  // Simple Pure-Black Website Background (no dot pattern or teal reflection)
  const whatsappWallpaperStyle: React.CSSProperties = {
    backgroundColor: '#000000'
  };

  // ==========================================================================
  // RENDER COMPONENT
  // ==========================================================================
  const outerWrapperClass = embedded
    ? 'w-full flex-1 min-h-0 flex flex-col select-none text-zinc-100 bg-black'
    : `fixed inset-0 z-[5500] flex ${isFullScreen ? 'p-0' : 'sm:items-center sm:justify-center sm:p-4'} bg-black sm:bg-black/85 sm:backdrop-blur-md select-none text-zinc-100 overflow-hidden`;

  const innerFrameClass = embedded
    ? 'flex flex-col w-full flex-1 min-h-0 bg-black rounded-none border-0 shadow-none overflow-hidden relative pb-0'
    : isFullScreen
      ? 'flex flex-col h-full w-full bg-black sm:rounded-none sm:border-none shadow-none overflow-hidden relative pb-0'
      : isAdmin
        ? 'flex flex-col h-full w-full sm:h-[92vh] sm:max-h-[860px] sm:max-w-5xl bg-black sm:rounded-2xl sm:border sm:border-zinc-800 shadow-2xl overflow-hidden relative pb-0'
        : 'flex flex-col h-full w-full sm:h-[92vh] sm:max-h-[860px] sm:max-w-3xl bg-black sm:rounded-2xl sm:border sm:border-zinc-800 shadow-2xl overflow-hidden relative pb-0';

  return (
    <AnimatePresence>
      <motion.div
        initial={embedded ? false : { opacity: 0, scale: 0.98, y: isRunningInAppMode ? 15 : 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={embedded ? undefined : { opacity: 0, scale: 0.98, y: isRunningInAppMode ? 15 : 10 }}
        transition={embedded ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
        className={outerWrapperClass}
      >
        <div className={innerFrameClass}>

          {/* ================================================================= */}
          {/* CASE A: ADMIN VIEW                                                */}
          {/* ================================================================= */}
          {isAdmin ? (
            <div className="flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden bg-black">
              {/* Master-Detail Split Layout */}
              <div className="grow min-h-0 flex overflow-hidden">
                {/* 1. CONTACTS SIDEBAR (Full-screen list until a chat is opened, just like WhatsApp) */}
                <div
                  className={`flex-col bg-black shrink-0 w-full overflow-hidden ${
                    selectedAdminConvId ? 'hidden' : 'flex'
                  }`}
                >
                  {/* Search Bar Row */}
                  <div className="p-3 border-b border-zinc-800 bg-zinc-950 flex items-center gap-2">
                    {!embedded && (
                      <button
                        type="button"
                        onClick={onClose}
                        className="md:hidden p-1.5 -ml-1 text-[#aebac1] hover:text-white hover:bg-[#202c33] rounded-full transition cursor-pointer shrink-0"
                        title="Close"
                      >
                        <ArrowLeft className="w-5 h-5" />
                      </button>
                    )}
                    <div className="relative grow">
                      <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={adminSearchQuery}
                        onChange={(e) => setAdminSearchQuery(e.target.value)}
                        placeholder={isMainAdminMode ? "Search Sub-Admin..." : "Search student or Main Admin..."}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-[#00a884]/60 rounded-lg pl-9 pr-8 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none transition"
                      />
                      {adminSearchQuery && (
                        <button
                          onClick={() => setAdminSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Contacts List Scrollable */}
                  <div className="grow overflow-y-auto divide-y divide-zinc-900 scrollbar-none">
                    {isLoadingAdminConvs ? (
                      <div className="py-12 text-center text-[#8696a0] text-xs">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#00a884]" />
                        Loading conversations...
                      </div>
                    ) : filteredAdminConversations.length === 0 ? (
                      <div className="py-16 text-center text-[#8696a0] text-xs px-4 space-y-2">
                        <MessageCircle className="w-8 h-8 mx-auto opacity-30 text-[#8696a0]" />
                        <p className="font-semibold text-[#e9edef]">
                          {isMainAdminMode ? 'No Sub-Admin found' : 'No chats found'}
                        </p>
                        <p className="text-[11px] text-[#8696a0]">
                          {isMainAdminMode
                            ? 'Sub-Admins will appear here when created or when they send a message.'
                            : 'Students in your course will appear here when they activate the course or send a message.'}
                        </p>
                      </div>
                    ) : (
                      filteredAdminConversations.map((conv) => {
                        const isSelected = conv.id === selectedAdminConvId;
                        const isSubMainThread = Boolean(isSubAdminMode && conv.channelType === 'subadmin_mainadmin');
                        const isMainViewingSub = Boolean(isMainAdminMode && conv.channelType === 'subadmin_mainadmin');
                        const unreadCount = isSubMainThread ? (conv.unreadUserCount || 0) : (conv.unreadAdminCount || 0);
                        const hasUnread = unreadCount > 0;
                        const primaryCourse = conv.activeCourse || conv.purchasedCourses?.[0];
                        const isLastFromMe = isSubMainThread ? conv.lastSender === 'user' : conv.lastSender === 'admin';
                        const isOtherReadLast = isSubMainThread ? conv.unreadAdminCount === 0 : conv.unreadUserCount === 0;

                        return (
                          <button
                            key={conv.id}
                            onClick={() => setSelectedAdminConvId(conv.id)}
                            className={`w-full text-left px-3.5 py-3 transition flex items-center gap-3 cursor-pointer relative group ${
                              isSelected
                                ? 'bg-zinc-900'
                                : 'hover:bg-zinc-950'
                            }`}
                          >
                            <div className="relative shrink-0">
                              {renderAdminContactAvatar(conv, 'w-11 h-11')}
                              {hasUnread && (
                                <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] rounded-full bg-[#00a884] text-[11px] font-black text-black flex items-center justify-center px-1 shadow-md ring-2 ring-black">
                                  {unreadCount > 99 ? '99+' : unreadCount}
                                </span>
                              )}
                            </div>

                            <div className="grow min-w-0">
                              {isSubMainThread ? (
                                <>
                                  <div className="flex items-center justify-between gap-2 mb-0.5">
                                    <h5 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 min-w-0">
                                      <span className="truncate">{brandName}</span>
                                      <VerifiedBadge variant="main_admin" className="w-4 h-4" />
                                    </h5>
                                    <span className={`text-[11px] shrink-0 font-medium ${hasUnread ? 'text-[#00a884] font-bold' : 'text-[#8696a0]'}`}>
                                      {formatRelativeTime(conv.lastMessageAt)}
                                    </span>
                                  </div>
                                  <p className={`text-xs truncate flex items-center gap-1 ${hasUnread ? 'text-[#e9edef] font-semibold' : 'text-[#8696a0]'}`}>
                                    {isLastFromMe && (
                                      <span className="shrink-0 inline-flex items-center">
                                        {isOtherReadLast ? (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] stroke-[2.5]" />
                                        ) : (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] stroke-[2]" />
                                        )}
                                      </span>
                                    )}
                                    <span className="truncate">{conv.lastMessage || 'No messages yet'}</span>
                                  </p>
                                </>
                              ) : isMainViewingSub ? (
                                <>
                                  {primaryCourse && (
                                    <p className="text-[10.5px] font-semibold text-[#00a884] truncate leading-tight mb-0.5">
                                      {primaryCourse}
                                    </p>
                                  )}
                                  <div className="flex items-center justify-between gap-2 mb-0.5">
                                    <h5 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 min-w-0">
                                      <span className="truncate">{conv.userName}</span>
                                      <VerifiedBadge variant="sub_admin" className="w-4 h-4" />
                                    </h5>
                                    <span className={`text-[11px] shrink-0 font-medium ${hasUnread ? 'text-[#00a884] font-bold' : 'text-[#8696a0]'}`}>
                                      {formatRelativeTime(conv.lastMessageAt)}
                                    </span>
                                  </div>
                                  <p className={`text-xs truncate flex items-center gap-1 ${hasUnread ? 'text-[#e9edef] font-semibold' : 'text-[#8696a0]'}`}>
                                    {isLastFromMe && (
                                      <span className="shrink-0 inline-flex items-center">
                                        {isOtherReadLast ? (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] stroke-[2.5]" />
                                        ) : (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] stroke-[2]" />
                                        )}
                                      </span>
                                    )}
                                    <span className="truncate">{conv.lastMessage || 'No messages yet'}</span>
                                  </p>
                                </>
                              ) : (
                                <>
                                  <div className="flex items-center justify-between gap-2 mb-0.5">
                                    <h5 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 min-w-0">
                                      <span className="truncate">{conv.userName}</span>
                                      <VerifiedBadge variant="student" className="w-4 h-4" />
                                    </h5>
                                    <span className={`text-[11px] shrink-0 font-medium ${hasUnread ? 'text-[#00a884] font-bold' : 'text-[#8696a0]'}`}>
                                      {formatRelativeTime(conv.lastMessageAt)}
                                    </span>
                                  </div>
                                  {primaryCourse && (
                                    <p className="text-[10.5px] font-medium text-[#00a884]/90 truncate mb-0.5">
                                      {primaryCourse}
                                    </p>
                                  )}
                                  <p className={`text-xs truncate flex items-center gap-1 ${hasUnread ? 'text-[#e9edef] font-semibold' : 'text-[#8696a0]'}`}>
                                    {isLastFromMe && (
                                      <span className="shrink-0 inline-flex items-center">
                                        {isOtherReadLast ? (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] stroke-[2.5]" />
                                        ) : (
                                          <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] stroke-[2]" />
                                        )}
                                      </span>
                                    )}
                                    <span className="truncate">{conv.lastMessage || 'No messages yet'}</span>
                                  </p>
                                </>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                    {hasMoreAdminConvs && (
                      <div className="p-2.5 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setAdminConvLimit((n) => n + 25)}
                          className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[#00a884] text-xs font-bold cursor-pointer transition"
                        >
                          Load More Chats
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. CHAT PANE (Focused full-screen chat when a contact is opened) */}
                <div
                  className={`grow min-h-0 flex-col overflow-hidden ${
                    selectedAdminConvId ? 'flex' : 'hidden'
                  }`}
                  style={whatsappWallpaperStyle}
                >
                  {selectedAdminConv ? (
                    <>
                      {/* Active Chat Header */}
                      <div className="bg-zinc-950 border-b border-zinc-800 px-4 py-2.5 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedAdminConvId(null)}
                            className="p-1.5 -ml-1 text-zinc-400 hover:text-white rounded-full hover:bg-zinc-900 cursor-pointer shrink-0 transition active:scale-95"
                            title="Back to Contacts"
                            aria-label="Back to Contacts"
                          >
                            <ArrowLeft className="w-5 h-5" />
                          </button>
                          {renderAdminContactAvatar(selectedAdminConv, 'w-10 h-10', true)}
                          <div className="min-w-0">
                            {isSelectedMainAdminChat ? (
                              <h4 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{brandName}</span>
                                <VerifiedBadge variant="main_admin" className="w-4 h-4" />
                              </h4>
                            ) : isMainAdminMode ? (
                              <>
                                {selectedAdminConv.activeCourse && (
                                  <p className="text-[10.5px] font-semibold text-[#00a884] truncate leading-tight">
                                    {selectedAdminConv.activeCourse}
                                  </p>
                                )}
                                <h4 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 leading-tight min-w-0">
                                  <span className="truncate">{selectedAdminConv.userName}</span>
                                  <VerifiedBadge variant="sub_admin" className="w-4 h-4" />
                                </h4>
                              </>
                            ) : (
                              <>
                                <h4 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 leading-tight min-w-0">
                                  <span className="truncate">{selectedAdminConv.userName}</span>
                                  <VerifiedBadge variant="student" className="w-4 h-4" />
                                </h4>
                                <p className="text-[11px] text-[#00a884] font-medium truncate leading-tight">
                                  {selectedAdminConv.activeCourse || 'Verified Student'}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {/* WhatsApp 3-dots Menu for Admin */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setAdminMenuOpen(!adminMenuOpen)}
                              className="p-1.5 text-[#aebac1] hover:text-white hover:bg-[#111b21] rounded-full transition cursor-pointer"
                              title="More options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {adminMenuOpen && (
                              <>
                                <div 
                                  className="fixed inset-0 z-30" 
                                  onClick={() => setAdminMenuOpen(false)} 
                                />
                                <div className="absolute right-0 top-full mt-1.5 w-64 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-40 text-xs text-zinc-100">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdminMenuOpen(false);
                                      setShowAdminClearConfirm(true);
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left hover:bg-[#111b21] flex items-center gap-2.5 text-amber-400 hover:text-amber-300 transition cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4 text-amber-400 shrink-0" />
                                    <span>Clear chat for admin (my view only)</span>
                                  </button>
                                  {adminClearedAt > 0 && adminMessages.length > displayedAdminMessages.length && (
                                    <button
                                      type="button"
                                      onClick={handleAdminRestoreChat}
                                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#111b21] flex items-center gap-2.5 text-[#00a884] transition cursor-pointer border-t border-[#222d34]"
                                    >
                                      <RotateCcw className="w-4 h-4 text-[#00a884] shrink-0" />
                                      <span>Show all history</span>
                                    </button>
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {!embedded && (
                            <>
                              <button
                                type="button"
                                onClick={toggleFullScreen}
                                className="p-1.5 text-[#aebac1] hover:text-white hover:bg-[#111b21] rounded-full transition cursor-pointer"
                                title={isFullScreen ? "Exit Fullscreen" : "Full Screen"}
                              >
                                {isFullScreen ? <Minimize2 className="w-4 h-4 text-[#00a884]" /> : <Maximize2 className="w-4 h-4" />}
                              </button>

                              <button
                                type="button"
                                onClick={onClose}
                                className="p-1.5 text-[#aebac1] hover:text-white hover:bg-[#111b21] rounded-full transition cursor-pointer"
                                title="Close"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Messages Scroll Area */}
                      <div className="grow overflow-y-auto p-4 space-y-2.5 text-sm">
                        {/* WhatsApp Floating Date Pill */}
                        <div className="flex justify-center my-2">
                          <span className="bg-[#182229] text-[#8696a0] text-[10.5px] font-medium px-3 py-1 rounded-lg uppercase tracking-wider border border-[#222d34]/60 shadow-xs">
                            TODAY
                          </span>
                        </div>

                        {/* Banner if admin cleared their view */}
                        {adminClearedAt > 0 && adminMessages.length > displayedAdminMessages.length && (
                          <div className="flex justify-center my-1.5">
                            <div className="bg-[#182229] border border-[#222d34] rounded-lg px-3 py-1.5 text-[11px] text-[#8696a0] flex items-center gap-2 shadow-xs">
                              <span>🗑️ Messages cleared from admin view (Student still has them).</span>
                              <button
                                type="button"
                                onClick={handleAdminRestoreChat}
                                className="text-[#00a884] hover:underline font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Restore</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {hasMoreAdminMsgs && (
                          <div className="flex justify-center pb-2">
                            <button
                              type="button"
                              onClick={() => setAdminMsgLimit((n) => n + 30)}
                              className="px-3.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[#00a884] text-xs font-bold cursor-pointer transition"
                            >
                              Load Older Messages
                            </button>
                          </div>
                        )}
                        {displayedAdminMessages.length === 0 ? (
                          <div className="py-12 text-center text-[#8696a0] text-xs space-y-2">
                            <MessageCircle className="w-8 h-8 mx-auto opacity-30 text-[#8696a0]" />
                            <p className="font-semibold text-[#e9edef]">
                              Start chatting with {isSelectedMainAdminChat ? brandName : selectedAdminConv.userName}
                            </p>
                            <p className="text-[11px] text-[#8696a0]">
                              {isSelectedMainAdminChat
                                ? `Send a direct message, photo, or document to ${brandName} using the box below.`
                                : isMainAdminMode
                                  ? 'Send a direct reply, photo, or document to the Sub-Admin using the box below.'
                                  : 'Send a direct reply, photo, or document to the student using the box below.'}
                            </p>
                          </div>
                        ) : (
                          displayedAdminMessages.map((msg) => {
                            const isMyMsg = isSelectedMainAdminChat ? msg.sender === 'user' : msg.sender === 'admin';
                            const isSeen = msg.isSeen || msg.status === 'seen';
                            const isCopied = copiedMessageId === msg.id;
                            const incomingAvatar = isSelectedMainAdminChat
                              ? officialLogoUrl
                              : selectedAdminConv.userAvatar || msg.senderAvatar || '';
                            const incomingSenderName = isSelectedMainAdminChat
                              ? brandName
                              : selectedAdminConv.userName || msg.senderName;

                            return (
                              <div
                                key={msg.id}
                                className={`flex flex-col group/bubble ${isMyMsg ? 'items-end' : 'items-start'}`}
                              >
                                <div className="flex items-end gap-2 max-w-[85%] sm:max-w-[70%]">
                                  {!isMyMsg && (
                                    isSelectedMainAdminChat || isRenderableAvatar(incomingAvatar) ? (
                                      <img
                                        src={incomingAvatar || officialLogoUrl}
                                        alt={incomingSenderName}
                                        onError={(e) => {
                                          const img = e.currentTarget as HTMLImageElement;
                                          if (isSelectedMainAdminChat && !img.src.includes('/logo.png')) {
                                            img.src = '/logo.png';
                                          } else {
                                            img.style.display = 'none';
                                          }
                                        }}
                                        className="w-7 h-7 rounded-full object-cover shrink-0 mb-1 border border-white/15 bg-[#111b21]"
                                      />
                                    ) : (
                                      <div className="w-7 h-7 rounded-full bg-[#2a3942] text-[#e9edef] flex items-center justify-center text-[11px] font-bold shrink-0 mb-1 border border-white/10">
                                        {(incomingSenderName || 'U').charAt(0).toUpperCase()}
                                      </div>
                                    )
                                  )}

                                  <div
                                    className={`rounded-xl px-3.5 pt-2 pb-1.5 shadow-sm break-words relative ${
                                      isMyMsg
                                        ? 'bg-[#005c4b] text-zinc-100 rounded-tr-xs'
                                        : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-tl-xs'
                                    }`}
                                  >
                                  {/* IMAGE ATTACHMENT */}
                                  {msg.attachmentType === 'image' && msg.attachmentUrl && (
                                    <div className="mb-2 overflow-hidden rounded-lg bg-black/30 border border-white/10 relative group/img cursor-pointer">
                                      <img
                                        src={msg.attachmentUrl}
                                        alt={msg.attachmentName || 'Photo'}
                                        onClick={() => setLightboxImage({ url: msg.attachmentUrl!, name: msg.attachmentName || 'Photo' })}
                                        className="w-full max-h-[260px] object-cover rounded-lg group-hover/img:scale-[1.02] transition"
                                      />
                                      <div 
                                        onClick={() => setLightboxImage({ url: msg.attachmentUrl!, name: msg.attachmentName || 'Photo' })}
                                        className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center gap-2"
                                      >
                                        <span className="p-1.5 bg-black/60 rounded-full text-white text-xs flex items-center gap-1 font-semibold">
                                          <Eye className="w-3.5 h-3.5" />
                                          <span>View</span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            downloadFileAttachment(msg.attachmentUrl!, msg.attachmentName || 'photo.jpg');
                                          }}
                                          className="p-1.5 bg-[#00a884] text-black rounded-full hover:bg-[#02906f] transition"
                                          title="Download photo"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {/* DOCUMENT ATTACHMENT */}
                                  {msg.attachmentType === 'document' && msg.attachmentUrl && (
                                    <div className="mb-2 p-2.5 bg-black/30 border border-white/10 rounded-lg flex items-center gap-2.5 min-w-[200px]">
                                      <div className="w-8 h-8 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                                        <FileText className="w-4 h-4" />
                                      </div>
                                      <div className="min-w-0 grow">
                                        <p className="text-xs font-semibold text-[#e9edef] truncate" title={msg.attachmentName}>
                                          {msg.attachmentName || 'Document'}
                                        </p>
                                        <p className="text-[10px] text-[#8696a0]">
                                          {formatFileSize(msg.attachmentSize) || 'Document'}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => downloadFileAttachment(msg.attachmentUrl!, msg.attachmentName || 'document.pdf')}
                                        className="p-1.5 bg-[#2a3942] hover:bg-[#00a884] hover:text-black rounded-lg text-[#aebac1] transition shrink-0 cursor-pointer"
                                        title="Download document"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}

                                  {/* MESSAGE TEXT */}
                                  {msg.text && (
                                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.text}</p>
                                  )}

                                  {/* Timestamp, Copy Button & WhatsApp Double Ticks */}
                                  <div className="text-[10px] text-[#8696a0] mt-1 flex items-center justify-end gap-1.5 select-none">
                                    <button
                                      type="button"
                                      onClick={() => handleCopyMessage(msg)}
                                      className="text-[#8696a0] hover:text-white p-0.5 rounded transition cursor-pointer"
                                      title="Copy message"
                                    >
                                      {isCopied ? (
                                        <span className="text-[#00a884] flex items-center gap-0.5 font-bold">
                                          <Check className="w-3 h-3" />
                                          <span>Copied</span>
                                        </span>
                                      ) : (
                                        <Copy className="w-3 h-3 opacity-60 hover:opacity-100" />
                                      )}
                                    </button>

                                    <span>{formatMessageTime(msg.timestamp)}</span>

                                    {isMyMsg && (
                                      isSeen ? (
                                        <span title="Seen" className="inline-flex items-center text-[#53bdeb]">
                                          <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                                        </span>
                                      ) : (
                                        <span title="Delivered" className="inline-flex items-center text-[#8696a0]">
                                          <CheckCheck className="w-3.5 h-3.5 stroke-[2]" />
                                        </span>
                                      )
                                    )}
                                  </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                        <div ref={adminEndRef} />
                      </div>

                      {/* Admin / Sub-Admin Quick Replies */}
                      <div className="px-3 py-2 bg-zinc-950 border-t border-zinc-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                        <span className="text-[10px] text-zinc-500 uppercase font-bold shrink-0">Quick Reply:</span>
                        {(isSelectedMainAdminChat ? SUB_ADMIN_TO_MAIN_PRESETS : ADMIN_QUICK_PRESETS).map((preset, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleAdminSendReply(preset)}
                            className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-xs px-2.5 py-1 rounded-full whitespace-nowrap cursor-pointer transition active:scale-95"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      {/* Admin Pending Attachment Preview Bar */}
                      {adminPendingAttachment && (
                        <div className="px-3 py-2 bg-zinc-950 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {adminPendingAttachment.type === 'image' ? (
                              <img
                                src={adminPendingAttachment.url}
                                alt={adminPendingAttachment.name}
                                className="w-10 h-10 rounded-lg object-cover border border-[#00a884]/40 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#e9edef] truncate">
                                {adminPendingAttachment.name}
                              </p>
                              <p className="text-[10px] text-[#00a884]">
                                {adminPendingAttachment.type === 'image' ? '📷 Photo' : '📄 Document'} • {formatFileSize(adminPendingAttachment.size)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAdminPendingAttachment(null)}
                            className="p-1.5 text-[#8696a0] hover:text-red-400 hover:bg-[#202c33] rounded-full transition cursor-pointer"
                            title="Remove attachment"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Admin Reply Input Bar */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAdminSendReply();
                        }}
                        className="p-3 bg-zinc-950 border-t border-zinc-800 flex items-center gap-2 shrink-0 relative"
                      >
                        {/* Hidden file inputs */}
                        <input
                          type="file"
                          ref={adminImageInputRef}
                          accept="image/*"
                          className="hidden"
                          onChange={handleAdminImageSelect}
                        />
                        <input
                          type="file"
                          ref={adminDocInputRef}
                          accept=".pdf,.doc,.docx,.txt,.zip,.xls,.xlsx,application/pdf,text/plain"
                          className="hidden"
                          onChange={handleAdminDocSelect}
                        />

                        {/* WhatsApp Attachment Button & Dropup Menu */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setShowAdminAttachMenu(!showAdminAttachMenu)}
                            disabled={isAdminAttaching}
                            className={`p-2 text-[#8696a0] hover:text-[#00a884] hover:bg-[#111b21] rounded-full transition cursor-pointer ${
                              showAdminAttachMenu ? 'text-[#00a884] bg-[#111b21]' : ''
                            }`}
                            title="Attach Photo or Document"
                          >
                            <Paperclip className="w-5 h-5" />
                          </button>

                          {showAdminAttachMenu && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setShowAdminAttachMenu(false)}
                              />
                              <div className="absolute left-0 bottom-full mb-2 w-52 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-1.5 z-40 text-xs text-zinc-100">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAdminAttachMenu(false);
                                    adminImageInputRef.current?.click();
                                  }}
                                  className="w-full px-3 py-2.5 text-left hover:bg-[#111b21] rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <p className="font-semibold text-white">Photos & Images</p>
                                    <p className="text-[10px] text-[#8696a0]">Photo / Screenshot</p>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAdminAttachMenu(false);
                                    adminDocInputRef.current?.click();
                                  }}
                                  className="w-full px-3 py-2.5 text-left hover:bg-[#111b21] rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                                    <FileText className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <p className="font-semibold text-white">Document / PDF</p>
                                    <p className="text-[10px] text-[#8696a0]">Document / File (&lt;620KB)</p>
                                  </div>
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="grow bg-zinc-900 border border-zinc-800 rounded-full px-4 py-2 flex items-center">
                          <input
                            ref={adminReplyInputRef}
                            type="text"
                            value={adminReplyText}
                            onChange={(e) => setAdminReplyText(e.target.value)}
                            placeholder={
                              adminPendingAttachment
                                ? `Add a caption for ${adminPendingAttachment.name}...`
                                : `Type message to ${isSelectedMainAdminChat ? brandName : selectedAdminConv.userName}...`
                            }
                            disabled={isAdminSending || isAdminAttaching}
                            className="grow bg-transparent text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none transition disabled:opacity-50"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={(!adminReplyText.trim() && !adminPendingAttachment) || isAdminSending || isAdminAttaching}
                          className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#02906f] disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0 shadow-md active:scale-95"
                          title="Send"
                        >
                          <Send className="w-4 h-4 ml-0.5" />
                        </button>
                      </form>
                    </>
                  ) : (
                    <div className="grow flex flex-col relative p-6 text-center text-[#8696a0]">
                      {!embedded && (
                        <div className="absolute top-3 right-3 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={toggleFullScreen}
                            className="p-2 text-[#aebac1] hover:text-white hover:bg-[#202c33] rounded-full transition cursor-pointer"
                            title={isFullScreen ? "Exit Fullscreen" : "Full Screen"}
                          >
                            {isFullScreen ? <Minimize2 className="w-4 h-4 text-[#00a884]" /> : <Maximize2 className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-[#aebac1] hover:text-white hover:bg-[#202c33] rounded-full transition cursor-pointer"
                            title="Close"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      <div className="my-auto flex flex-col items-center justify-center">
                        <div className="w-16 h-16 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-[#00a884]">
                          <MessageCircle className="w-8 h-8" />
                        </div>
                        <h4 className="font-bold text-sm text-[#e9edef] mb-1">
                          {isMainAdminMode ? 'Select a Sub-Admin' : 'Select a contact'}
                        </h4>
                        <p className="text-xs text-[#8696a0] max-w-xs">
                          {isMainAdminMode
                            ? 'Choose a Sub-Admin from the left list to start chatting.'
                            : `Choose a student or ${brandName} from the left list to start a conversation.`}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* =============================================================== */
            /* CASE B: STUDENT VIEW (WhatsApp-style Contacts -> Fullscreen Chat)*/
            /* =============================================================== */
            !activeStudentTarget ? (
              <div className="flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden bg-black">
                {/* Contacts Header + Search */}
                <div className="bg-zinc-950 border-b border-zinc-800 px-4 py-3 space-y-2.5 shrink-0">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {!embedded && (
                        <button
                          type="button"
                          onClick={onClose}
                          className="p-1.5 -ml-1 text-[#aebac1] hover:text-white rounded-full hover:bg-zinc-900 transition cursor-pointer shrink-0"
                          aria-label="Back"
                        >
                          <ArrowLeft className="w-5 h-5" />
                        </button>
                      )}
                      <h3 className="text-base font-bold text-white tracking-tight truncate">
                        Ask &amp; Support
                      </h3>
                    </div>
                    {hasActivatedCourse && studentSubAdminTargets.length > 0 && (
                      <span className="text-[11px] font-bold text-[#00a884] bg-[#00a884]/10 border border-[#00a884]/30 px-2.5 py-0.5 rounded-full shrink-0">
                        {studentSubAdminTargets.length} {studentSubAdminTargets.length === 1 ? 'Contact' : 'Contacts'}
                      </span>
                    )}
                  </div>

                  {hasActivatedCourse && studentSubAdminTargets.length > 0 && (
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearchQuery}
                        onChange={(e) => setStudentSearchQuery(e.target.value)}
                        placeholder="Search instructor or course..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-[#00a884]/60 rounded-xl pl-9 pr-8 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none transition"
                      />
                      {studentSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setStudentSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Contacts Scroll Area */}
                <div className="grow min-h-0 overflow-y-auto divide-y divide-zinc-900">
                  {!hasActivatedCourse ? (
                    <div className="p-4">
                      <div className="bg-[#151f26]/95 border border-amber-500/30 rounded-2xl p-6 text-center space-y-4 shadow-xl my-4 max-w-md mx-auto">
                        <div className="w-14 h-14 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
                          <Lock className="w-7 h-7 text-amber-400" />
                        </div>
                        <div className="space-y-1.5">
                          <h4 className="font-bold text-base text-[#e9edef]">Activation Required</h4>
                          <p className="text-xs text-[#aebac1] leading-relaxed max-w-sm mx-auto">
                            Only activated students can send direct support messages.
                          </p>
                        </div>
                        {onOpenActivationModal && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenActivationModal();
                            }}
                            className="inline-flex items-center gap-2 bg-[#00a884] hover:bg-[#02906f] text-[#111b21] font-bold text-xs px-5 py-2.5 rounded-xl shadow-lg cursor-pointer transition active:scale-95"
                          >
                            <span>Enter Activation Code</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : isLoadingSubAdmins && studentSubAdminTargets.length === 0 ? (
                    <div className="py-16 text-center text-[#8696a0] text-xs space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#00a884]" />
                      <p>Loading support representatives...</p>
                    </div>
                  ) : studentSubAdminTargets.length === 0 ? (
                    <div className="p-4">
                      <div className="bg-[#151f26]/95 border border-white/10 rounded-2xl p-6 text-center space-y-3 shadow-xl my-6 max-w-md mx-auto">
                        <div className="w-14 h-14 rounded-full bg-[#00a884]/15 border border-[#00a884]/30 flex items-center justify-center mx-auto text-[#00a884]">
                          <MessageCircle className="w-7 h-7" />
                        </div>
                        <div className="space-y-1.5">
                          <h4 className="font-bold text-base text-[#e9edef]">Chat Currently Unavailable</h4>
                          <p className="text-xs text-[#aebac1] leading-relaxed max-w-sm mx-auto">
                            Contacts will appear here once a support representative is assigned to this course.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    (() => {
                      const q = studentSearchQuery.trim().toLowerCase();
                      const filteredTargets = studentSubAdminTargets
                        .filter((t) => {
                          if (!q) return true;
                          return (
                            t.subAdmin.name.toLowerCase().includes(q) ||
                            t.courseTitle.toLowerCase().includes(q)
                          );
                        })
                        .sort((a, b) => {
                          const ma = studentConvMetaMap[getSubProfileKey(a.subAdmin)];
                          const mb = studentConvMetaMap[getSubProfileKey(b.subAdmin)];
                          const ua = (ma?.unreadUserCount || 0) > 0 ? 1 : 0;
                          const ub = (mb?.unreadUserCount || 0) > 0 ? 1 : 0;
                          if (ub !== ua) return ub - ua;
                          return (mb?.lastMessageAt || 0) - (ma?.lastMessageAt || 0);
                        });

                      if (filteredTargets.length === 0) {
                        return (
                          <div className="py-16 text-center text-[#8696a0] text-xs px-4 space-y-1.5">
                            <MessageCircle className="w-8 h-8 mx-auto opacity-30 text-[#8696a0]" />
                            <p className="font-semibold text-[#e9edef]">No contacts found</p>
                            <p className="text-[11px]">No instructor matched "{studentSearchQuery}".</p>
                          </div>
                        );
                      }

                      return filteredTargets.map((target) => {
                        const subKey = getSubProfileKey(target.subAdmin);
                        const meta = studentConvMetaMap[subKey];
                        const unreadCount = meta?.unreadUserCount || 0;
                        const hasUnread = unreadCount > 0;
                        const lastMsg = meta?.lastMessage || 'Tap to send a message';
                        const isLastFromMe = meta?.lastSender === 'user';
                        const isSeenByAdmin = (meta?.unreadAdminCount || 0) === 0;

                        return (
                          <button
                            key={subKey}
                            type="button"
                            onClick={() => setSelectedStudentSubCode(subKey)}
                            className="w-full text-left px-4 py-3.5 hover:bg-zinc-950 active:bg-zinc-900 transition flex items-center gap-3.5 cursor-pointer"
                          >
                            <div className="relative shrink-0">
                              <img
                                src={target.subAdmin.avatarUrl || officialLogoUrl}
                                alt={target.subAdmin.name}
                                onError={(e) => {
                                  const img = e.currentTarget as HTMLImageElement;
                                  if (!img.src.includes('/logo.png')) img.src = '/logo.png';
                                }}
                                className="w-12 h-12 rounded-full object-cover bg-zinc-900 border border-white/15 shadow-sm"
                              />
                              <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#00a884] rounded-full ring-2 ring-black" />
                              {hasUnread && (
                                <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] rounded-full bg-[#00a884] text-[11px] font-black text-black flex items-center justify-center px-1 shadow-md ring-2 ring-black">
                                  {unreadCount > 99 ? '99+' : unreadCount}
                                </span>
                              )}
                            </div>

                            <div className="grow min-w-0">
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <h5 className="font-bold text-sm text-[#e9edef] flex items-center gap-1.5 min-w-0">
                                  <span className="truncate">{target.subAdmin.name}</span>
                                  <VerifiedBadge
                                    variant={isMainAdminProfile(target.subAdmin) ? 'main_admin' : 'sub_admin'}
                                    className="w-4 h-4"
                                  />
                                </h5>
                                {meta?.lastMessageAt ? (
                                  <span className={`text-[11px] shrink-0 font-medium ${hasUnread ? 'text-[#00a884] font-bold' : 'text-[#8696a0]'}`}>
                                    {formatRelativeTime(meta.lastMessageAt)}
                                  </span>
                                ) : null}
                              </div>

                              {target.courseTitle && (
                                <p className="text-[11px] font-semibold text-[#00a884]/90 truncate mb-0.5">
                                  {target.courseTitle}
                                </p>
                              )}

                              <p className={`text-xs truncate flex items-center gap-1 ${hasUnread ? 'text-[#e9edef] font-semibold' : 'text-[#8696a0]'}`}>
                                {meta?.lastMessage && isLastFromMe && (
                                  <span className="shrink-0 inline-flex items-center">
                                    {isSeenByAdmin ? (
                                      <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] stroke-[2.5]" />
                                    ) : (
                                      <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] stroke-[2]" />
                                    )}
                                  </span>
                                )}
                                <span className="truncate">{lastMsg}</span>
                              </p>
                            </div>
                          </button>
                        );
                      });
                    })()
                  )}
                </div>
              </div>
            ) : (
            <div className="flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden bg-black">
              {/* Clean Executive Chat Header Bar (WhatsApp-style focused chat — Back button only, no Home/Course/WhatsApp buttons) */}
              <div className="bg-zinc-950 border-b border-zinc-800 px-4 py-3 flex items-center justify-between shrink-0 z-10">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedStudentSubCode('')}
                    className="p-1.5 -ml-1 text-[#aebac1] hover:text-white rounded-full active:bg-[#111b21] transition cursor-pointer flex items-center justify-center shrink-0"
                    aria-label="Back to contacts"
                    title="Back to Contacts"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full bg-[#128C7E]/25 flex items-center justify-center overflow-hidden ring-2 ring-[#00a884]/35 shadow-sm">
                      <img
                        src={activeStudentTarget?.subAdmin.avatarUrl || officialLogoUrl}
                        alt={activeStudentTarget?.subAdmin.name || brandName}
                        className="w-full h-full object-cover cursor-pointer"
                        onClick={() =>
                          setLightboxImage({
                            url: activeStudentTarget?.subAdmin.avatarUrl || officialLogoUrl,
                            name: activeStudentTarget?.subAdmin.name || brandName
                          })
                        }
                        onError={(e) => {
                          const img = e.currentTarget as HTMLImageElement;
                          if (!img.src.includes('/logo.png')) {
                            img.src = '/logo.png';
                          }
                        }}
                      />
                    </div>
                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#00a884] rounded-full ring-2 ring-zinc-950"></span>
                  </div>

                  <div className="min-w-0">
                    <h4 className="font-bold text-[15px] text-white flex items-center gap-1.5 leading-tight truncate">
                      <span className="truncate">
                        {activeStudentTarget ? activeStudentTarget.subAdmin.name : brandName}
                      </span>
                      <VerifiedBadge
                        variant={
                          !activeStudentTarget || isMainAdminProfile(activeStudentTarget.subAdmin)
                            ? 'main_admin'
                            : 'sub_admin'
                        }
                        className="w-4 h-4"
                      />
                    </h4>
                    <p className="text-[11px] text-[#00a884] font-medium leading-tight mt-0.5 truncate">
                      Online{activeStudentTarget?.courseTitle ? ` • ${activeStudentTarget.courseTitle}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {/* WhatsApp 3-dots Menu for Student */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setStudentMenuOpen(!studentMenuOpen)}
                      className="p-2 text-[#aebac1] hover:text-white hover:bg-[#111b21] rounded-full transition cursor-pointer"
                      title="More options"
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>

                    {studentMenuOpen && (
                      <>
                        <div 
                          className="fixed inset-0 z-30" 
                          onClick={() => setStudentMenuOpen(false)} 
                        />
                        <div className="absolute right-0 top-full mt-1.5 w-60 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-40 text-xs text-zinc-100">
                          <button
                            type="button"
                            onClick={() => {
                              setStudentMenuOpen(false);
                              setShowStudentClearConfirm(true);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#111b21] flex items-center gap-2.5 text-red-400 hover:text-red-300 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4 text-red-400 shrink-0" />
                            <span>Clear chat</span>
                          </button>
                          {studentClearedAt > 0 && studentMessages.length > displayedStudentMessages.length && (
                            <button
                              type="button"
                              onClick={handleStudentRestoreChat}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-[#111b21] flex items-center gap-2.5 text-[#00a884] transition cursor-pointer border-t border-[#222d34]"
                            >
                              <RotateCcw className="w-4 h-4 text-[#00a884] shrink-0" />
                              <span>Restore messages</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Messages Scroll Area */}
              <div
                className="grow min-h-0 overflow-y-auto px-4 py-5 space-y-3 text-sm scrollbar-thin scrollbar-thumb-[#222d34]"
                style={whatsappWallpaperStyle}
              >
                {!hasActivatedCourse && !isAdmin ? (
                  /* LOCKED FOR UNACTIVATED USERS */
                  <div className="bg-[#151f26]/95 border border-amber-500/30 rounded-2xl p-6 text-center space-y-4 shadow-xl my-4 max-w-md mx-auto">
                    <div className="w-14 h-14 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
                      <Lock className="w-7 h-7 text-amber-400" />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-base text-[#e9edef]">Activation Required</h4>
                      <p className="text-xs text-[#aebac1] leading-relaxed max-w-sm mx-auto">
                        Only activated students can send direct support messages.
                      </p>
                    </div>
                    {onOpenActivationModal && (
                      <button
                        onClick={() => {
                          onClose();
                          onOpenActivationModal();
                        }}
                        className="inline-flex items-center gap-2 bg-[#00a884] hover:bg-[#02906f] text-[#111b21] font-bold text-xs px-5 py-2.5 rounded-xl shadow-lg cursor-pointer transition active:scale-95"
                      >
                        <span>Enter Activation Code</span>
                      </button>
                    )}
                  </div>
                ) : !activeStudentTarget ? (
                  isLoadingSubAdmins ? (
                    <div className="py-16 text-center text-[#8696a0] text-xs space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#00a884]" />
                      <p>Connecting to support channel...</p>
                    </div>
                  ) : (
                    <div className="bg-[#151f26]/95 border border-white/10 rounded-2xl p-6 text-center space-y-3 shadow-xl my-6 max-w-md mx-auto">
                      <div className="w-14 h-14 rounded-full bg-[#00a884]/15 border border-[#00a884]/30 flex items-center justify-center mx-auto text-[#00a884]">
                        <MessageCircle className="w-7 h-7" />
                      </div>
                      <div className="space-y-1.5">
                        <h4 className="font-bold text-base text-[#e9edef]">Chat Currently Unavailable</h4>
                        <p className="text-xs text-[#aebac1] leading-relaxed max-w-sm mx-auto">
                          Direct messaging will be available here once a support representative is assigned to this course.
                        </p>
                      </div>
                    </div>
                  )
                ) : (
                  <>
                    {/* Clean Privacy Pill */}
                    <div className="flex justify-center my-1">
                      <div className="bg-zinc-900 text-zinc-400 text-[11px] px-3.5 py-1 rounded-full border border-zinc-800 flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-[#00a884] shrink-0" />
                        <span>Direct chat with {activeStudentTarget.subAdmin.name}</span>
                      </div>
                    </div>

                    {/* Banner if student cleared older messages on this device */}
                    {studentClearedAt > 0 && studentMessages.length > displayedStudentMessages.length && (
                      <div className="flex justify-center my-1.5">
                        <div className="bg-[#182229] border border-[#222d34] rounded-lg px-3 py-1.5 text-[11px] text-[#8696a0] flex items-center gap-2 shadow-xs">
                          <span>Messages cleared on this device.</span>
                          <button
                            type="button"
                            onClick={handleStudentRestoreChat}
                            className="text-[#00a884] hover:underline font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {hasMoreStudentMsgs && (
                      <div className="flex justify-center pb-1">
                        <button
                          type="button"
                          onClick={() => setStudentMsgLimit((n) => n + 30)}
                          className="px-3.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[#00a884] text-xs font-bold cursor-pointer transition"
                        >
                          Load Older Messages
                        </button>
                      </div>
                    )}

                    {/* Messages Render */}
                    {displayedStudentMessages.length === 0 ? (
                      <div className="py-8 text-center space-y-4 max-w-md mx-auto">
                        <div className="w-16 h-16 rounded-full bg-[#1a242b] ring-2 ring-[#00a884]/30 overflow-hidden mx-auto shadow-lg">
                          <img
                            src={activeStudentTarget.subAdmin.avatarUrl || officialLogoUrl}
                            alt={activeStudentTarget.subAdmin.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              const img = e.currentTarget as HTMLImageElement;
                              if (!img.src.includes('/logo.png')) img.src = '/logo.png';
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-[#e9edef] font-bold text-base inline-flex items-center justify-center gap-1.5">
                            <span>{activeStudentTarget.subAdmin.name}</span>
                            <VerifiedBadge
                              variant={isMainAdminProfile(activeStudentTarget.subAdmin) ? 'main_admin' : 'sub_admin'}
                              className="w-4 h-4"
                            />
                          </h4>
                          <p className="text-[#8696a0] text-xs max-w-xs mx-auto leading-relaxed">
                            Write your question below to send it directly to {activeStudentTarget.subAdmin.name}.
                          </p>
                        </div>

                        {/* Quick Question Chips */}
                        <div className="pt-2 flex flex-col gap-2 max-w-sm mx-auto text-left">
                          {QUICK_QUESTION_CHIPS.map((chip, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleStudentSendMessage(chip)}
                              className="text-left text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 px-4 py-2.5 rounded-2xl cursor-pointer flex items-center justify-between group transition active:scale-[0.99]"
                            >
                              <span className="truncate pr-2">{chip}</span>
                              <Send className="w-3.5 h-3.5 text-[#00a884] opacity-70 group-hover:opacity-100 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      displayedStudentMessages.map((msg) => {
                        const isMe = msg.sender === 'user';
                        const isSeen = msg.isSeen || msg.status === 'seen';
                        const isCopied = copiedMessageId === msg.id;
                        const targetAvatar = activeStudentTarget?.subAdmin.avatarUrl || officialLogoUrl;
                        const targetName = activeStudentTarget?.subAdmin.name || msg.senderName || brandName;

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col group/bubble ${isMe ? 'items-end' : 'items-start'}`}
                          >
                            <div className="flex items-end gap-2 max-w-[85%] sm:max-w-[70%]">
                              {!isMe && (
                                <img
                                  src={targetAvatar}
                                  alt={targetName}
                                  onError={(e) => {
                                    const img = e.currentTarget as HTMLImageElement;
                                    if (!img.src.includes('/logo.png')) img.src = '/logo.png';
                                  }}
                                  className="w-7 h-7 rounded-full object-cover shrink-0 mb-1 border border-white/15 bg-[#111b21] shadow-xs"
                                />
                              )}

                              <div
                                className={`rounded-2xl px-3.5 pt-2 pb-1.5 text-sm shadow-sm break-words relative ${
                                  isMe
                                    ? 'bg-[#005c4b] text-zinc-100 rounded-tr-xs'
                                    : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-tl-xs'
                                }`}
                              >
                              {/* IMAGE ATTACHMENT */}
                              {msg.attachmentType === 'image' && msg.attachmentUrl && (
                                <div className="mb-2 overflow-hidden rounded-lg bg-black/30 border border-white/10 relative group/img cursor-pointer">
                                  <img
                                    src={msg.attachmentUrl}
                                    alt={msg.attachmentName || 'Photo'}
                                    onClick={() => setLightboxImage({ url: msg.attachmentUrl!, name: msg.attachmentName || 'Photo' })}
                                    className="w-full max-h-[260px] object-cover rounded-lg group-hover/img:scale-[1.02] transition"
                                  />
                                  <div 
                                    onClick={() => setLightboxImage({ url: msg.attachmentUrl!, name: msg.attachmentName || 'Photo' })}
                                    className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center gap-2"
                                  >
                                    <span className="p-1.5 bg-black/60 rounded-full text-white text-xs flex items-center gap-1 font-semibold">
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        downloadFileAttachment(msg.attachmentUrl!, msg.attachmentName || 'photo.jpg');
                                      }}
                                      className="p-1.5 bg-[#00a884] text-black rounded-full hover:bg-[#02906f] transition"
                                      title="Download photo"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* DOCUMENT ATTACHMENT */}
                              {msg.attachmentType === 'document' && msg.attachmentUrl && (
                                <div className="mb-2 p-2.5 bg-black/30 border border-white/10 rounded-lg flex items-center gap-2.5 min-w-[200px]">
                                  <div className="w-8 h-8 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                                    <FileText className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0 grow">
                                    <p className="text-xs font-semibold text-[#e9edef] truncate" title={msg.attachmentName}>
                                      {msg.attachmentName || 'Document'}
                                    </p>
                                    <p className="text-[10px] text-[#8696a0]">
                                      {formatFileSize(msg.attachmentSize) || 'Document'}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => downloadFileAttachment(msg.attachmentUrl!, msg.attachmentName || 'document.pdf')}
                                    className="p-1.5 bg-[#2a3942] hover:bg-[#00a884] hover:text-black rounded-lg text-[#aebac1] transition shrink-0 cursor-pointer"
                                    title="Download document"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              {/* MESSAGE TEXT */}
                              {msg.text && (
                                <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                              )}

                              {/* Timestamp, Copy Button & WhatsApp Double Ticks */}
                              <div className="text-[10px] text-[#8696a0] mt-1 flex items-center justify-end gap-1.5 select-none">
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="text-[#8696a0] hover:text-white p-0.5 rounded transition cursor-pointer"
                                  title="Copy message"
                                >
                                  {isCopied ? (
                                    <span className="text-[#00a884] flex items-center gap-0.5 font-bold">
                                      <Check className="w-3 h-3" />
                                      <span>Copied</span>
                                    </span>
                                  ) : (
                                    <Copy className="w-3 h-3 opacity-60 hover:opacity-100" />
                                  )}
                                </button>

                                <span>{formatMessageTime(msg.timestamp)}</span>

                                {/* WhatsApp Double Tick:
                                    - If seen by admin: Double Sky Blue Ticks (#53bdeb)
                                    - If delivered: Double Grey Ticks (#8696a0)
                                */}
                                {isMe && (
                                  isSeen ? (
                                    <span title="Seen by Admin" className="inline-flex items-center text-[#53bdeb]">
                                      <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                                    </span>
                                  ) : (
                                    <span title="Delivered" className="inline-flex items-center text-[#8696a0]">
                                      <CheckCheck className="w-3.5 h-3.5 stroke-[2]" />
                                    </span>
                                  )
                                )}
                              </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}

                <div ref={studentEndRef} />
              </div>

              {/* Quick Suggestion Strip */}
              {(isAdmin || (hasActivatedCourse && Boolean(activeStudentTarget))) && studentMessages.length > 0 && (
                <div className="px-3 py-1.5 bg-zinc-950 border-t border-zinc-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                  <span className="text-[10px] text-zinc-500 uppercase font-bold shrink-0">Suggestions:</span>
                  {['Thank you!', 'Got it, thanks!', 'I sent the payment screenshot', 'Where can I view my certificate?'].map((sug, i) => (
                    <button
                      key={i}
                      onClick={() => handleStudentSendMessage(sug)}
                      className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-[11px] px-2.5 py-1 rounded-full whitespace-nowrap cursor-pointer transition active:scale-95"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}

              {/* Emoji quick row toggle */}
              {showEmojiBar && (
                <div className="px-3 py-2 bg-zinc-950 border-t border-zinc-800 flex items-center gap-2 overflow-x-auto shrink-0">
                  {WHATSAPP_QUICK_EMOJIS.map((emoji, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setStudentInputText(prev => prev + emoji)}
                      className="text-lg p-1.5 hover:bg-zinc-800 rounded-lg transition active:scale-110 cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              {/* Student Pending Attachment Preview Tray */}
              {studentPendingAttachment && (
                <div className="px-3.5 py-2 bg-zinc-950 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {studentPendingAttachment.type === 'image' ? (
                      <img
                        src={studentPendingAttachment.url}
                        alt={studentPendingAttachment.name}
                        className="w-10 h-10 rounded-lg object-cover border border-[#00a884]/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100 truncate">
                        {studentPendingAttachment.name}
                      </p>
                      <p className="text-[10px] text-[#00a884]">
                        {studentPendingAttachment.type === 'image' ? '📷 Photo' : '📄 Document'} • {formatFileSize(studentPendingAttachment.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudentPendingAttachment(null)}
                    className="p-1.5 text-zinc-400 hover:text-red-400 hover:bg-zinc-900 rounded-full transition cursor-pointer"
                    title="Remove attachment"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Chat Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleStudentSendMessage();
                }}
                className="p-2.5 bg-zinc-950 border-t border-zinc-800 flex items-center gap-2 shrink-0 relative"
              >
                {/* Hidden file inputs for student */}
                <input
                  type="file"
                  ref={studentImageInputRef}
                  accept="image/*"
                  className="hidden"
                  onChange={handleStudentImageSelect}
                />
                <input
                  type="file"
                  ref={studentDocInputRef}
                  accept=".pdf,.doc,.docx,.txt,.zip,.xls,.xlsx,application/pdf,text/plain"
                  className="hidden"
                  onChange={handleStudentDocSelect}
                />

                {!hasActivatedCourse && !isAdmin ? (
                  <div className="grow flex items-center justify-between bg-[#111b21] border border-amber-500/30 rounded-full px-4 py-2.5 text-xs text-amber-300">
                    <span className="flex items-center gap-2 font-semibold">
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Activate a course to send messages</span>
                    </span>
                    {onOpenActivationModal && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenActivationModal();
                        }}
                        className="bg-[#00a884] hover:bg-[#02906f] text-[#111b21] font-bold text-[11px] px-3 py-1 rounded-full cursor-pointer transition shrink-0 ml-2"
                      >
                        Enter Code
                      </button>
                    )}
                  </div>
                ) : !activeStudentTarget && !isAdmin ? (
                  <div className="grow flex items-center justify-center bg-[#111b21] border border-white/10 rounded-full px-4 py-2.5 text-xs text-[#aebac1]">
                    <span className="flex items-center gap-2 font-semibold">
                      <Lock className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                      <span>Messaging will be enabled once support is available</span>
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="grow bg-zinc-900 border border-zinc-800 rounded-full px-3 py-1.5 flex items-center gap-1.5 relative">
                      <button
                        type="button"
                        onClick={() => setShowEmojiBar(!showEmojiBar)}
                        className={`text-[#8696a0] hover:text-[#00a884] transition p-1 cursor-pointer ${showEmojiBar ? 'text-[#00a884]' : ''}`}
                        title="Emojis"
                      >
                        <Smile className="w-5 h-5" />
                      </button>

                      {/* Attachment Button & Popup Menu */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowStudentAttachMenu(!showStudentAttachMenu)}
                          disabled={isStudentAttaching}
                          className={`text-[#8696a0] hover:text-[#00a884] transition p-1 cursor-pointer ${
                            showStudentAttachMenu ? 'text-[#00a884]' : ''
                          }`}
                          title="Attach Photo or Document"
                        >
                          <Paperclip className="w-5 h-5" />
                        </button>

                        {showStudentAttachMenu && (
                          <>
                            <div
                              className="fixed inset-0 z-30"
                              onClick={() => setShowStudentAttachMenu(false)}
                            />
                            <div className="absolute left-0 bottom-full mb-3 w-52 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-1.5 z-40 text-xs text-zinc-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowStudentAttachMenu(false);
                                  studentImageInputRef.current?.click();
                                }}
                                className="w-full px-3 py-2.5 text-left hover:bg-[#111b21] rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                              >
                                <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-4 h-4" />
                                </div>
                                <div>
                                  <p className="font-semibold text-white">Photos & Images</p>
                                  <p className="text-[10px] text-[#8696a0]">Photo / Screenshot</p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowStudentAttachMenu(false);
                                  studentDocInputRef.current?.click();
                                }}
                                className="w-full px-3 py-2.5 text-left hover:bg-[#111b21] rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                              >
                                <div className="w-7 h-7 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div>
                                  <p className="font-semibold text-white">Document / PDF</p>
                                  <p className="text-[10px] text-[#8696a0]">Document / File (&lt;620KB)</p>
                                </div>
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <input
                        ref={studentInputRef}
                        type="text"
                        value={studentInputText}
                        onChange={(e) => setStudentInputText(e.target.value)}
                        placeholder={
                          studentPendingAttachment
                            ? `Add a caption for ${studentPendingAttachment.name}...`
                            : `Message ${activeStudentTarget?.subAdmin.name || brandName}...`
                        }
                        disabled={isStudentSending || isStudentAttaching}
                        className="grow bg-transparent text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none transition disabled:opacity-50 px-1"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={(!studentInputText.trim() && !studentPendingAttachment) || isStudentSending || isStudentAttaching}
                      className="w-11 h-11 rounded-full bg-[#00a884] hover:bg-[#02906f] disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0 shadow-md active:scale-95"
                      title="Send message"
                    >
                      <Send className="w-4 h-4 ml-0.5" />
                    </button>
                  </>
                )}
              </form>
            </div>
            )
          )}

        </div>

        {/* ==================================================================== */}
        {/* WHATSAPP CLEAR CHAT CONFIRMATION MODAL - STUDENT                     */}
        {/* ==================================================================== */}
        {showStudentClearConfirm && (
          <div className="fixed inset-0 z-[6000] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
            <div className="bg-[#202c33] border border-[#222d34] rounded-2xl p-5 max-w-sm w-full shadow-2xl text-[#e9edef] space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#e9edef]">Clear this chat?</h4>
                  <p className="text-[11px] text-[#8696a0]">Clear messages from your device?</p>
                </div>
              </div>

              <div className="bg-[#111b21] border border-[#222d34] rounded-xl p-3 text-xs text-[#aebac1] space-y-2">
                <p className="flex items-start gap-2">
                  <span className="text-[#00a884] font-bold">✓</span>
                  <span>
                    <strong>Only on this device:</strong> Messages will be cleared from your screen only.
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="text-[#00a884] font-bold">✓</span>
                  <span>
                    <strong>Safe Record:</strong> Conversation history stays safely stored with {brandName} support.
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowStudentClearConfirm(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#8696a0] hover:text-[#e9edef] hover:bg-[#111b21] rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleStudentClearChat}
                  className="px-4 py-2 text-xs font-bold bg-[#00a884] hover:bg-[#02906f] text-[#111b21] rounded-lg shadow-md transition cursor-pointer active:scale-95"
                >
                  Clear Chat
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* WHATSAPP CLEAR CHAT CONFIRMATION MODAL - ADMIN                       */}
        {/* ==================================================================== */}
        {showAdminClearConfirm && (
          <div className="fixed inset-0 z-[6000] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
            <div className="bg-[#202c33] border border-[#222d34] rounded-2xl p-5 max-w-sm w-full shadow-2xl text-[#e9edef] space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[#e9edef]">Clear chat for Admin?</h4>
                  <p className="text-[11px] text-[#8696a0]">Clear messages from admin view only?</p>
                </div>
              </div>

              <div className="bg-[#111b21] border border-[#222d34] rounded-xl p-3 text-xs text-[#aebac1] space-y-2">
                <p className="flex items-start gap-2">
                  <span className="text-[#00a884] font-bold">✓</span>
                  <span>
                    <strong>Admin View Only:</strong> Messages will only be hidden on your admin screen.
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="text-[#00a884] font-bold">✓</span>
                  <span>
                    <strong>Student Preserved:</strong> The student will NOT lose any messages and can still view their entire chat history.
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdminClearConfirm(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#8696a0] hover:text-[#e9edef] hover:bg-[#111b21] rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAdminClearChat}
                  className="px-4 py-2 text-xs font-bold bg-[#00a884] hover:bg-[#02906f] text-[#111b21] rounded-lg shadow-md transition cursor-pointer active:scale-95"
                >
                  Clear for Admin
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* FULLSCREEN IMAGE LIGHTBOX MODAL                                      */}
        {/* ==================================================================== */}
        {lightboxImage && (
          <div 
            className="fixed inset-0 z-[6500] bg-black/92 backdrop-blur-md flex flex-col animate-in fade-in duration-200"
            onClick={() => setLightboxImage(null)}
          >
            <div 
              className="p-3.5 bg-black/60 border-b border-white/10 flex items-center justify-between z-10 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 truncate text-white text-xs sm:text-sm font-semibold max-w-[65%]">
                <ImageIcon className="w-4 h-4 text-[#00a884] shrink-0" />
                <span className="truncate">{lightboxImage.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadFileAttachment(lightboxImage.url, lightboxImage.name)}
                  className="px-3 py-1.5 bg-[#00a884] hover:bg-[#02906f] text-black font-bold text-xs rounded-lg flex items-center gap-1.5 transition cursor-pointer shadow-md"
                  title="Download photo"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
                  title="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="grow flex items-center justify-center p-4 overflow-hidden">
              <img 
                src={lightboxImage.url} 
                alt={lightboxImage.name} 
                className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl" 
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
};

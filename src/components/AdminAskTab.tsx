import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  Trash2,
  RefreshCw,
  CheckCheck,
  AlertCircle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  FileText,
  Eye,
  Paperclip,
  X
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
  deleteDoc,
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
import { Course, SubAdminAccount, SupportConversation, SupportMessage } from '../types';
import { getSubAdminCourseIds, getSubAdminCourseTitles } from '../utils/subAdminCourses';

interface AdminAskTabProps {
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  instituteName?: string;
  instituteLogoUrl?: string;
  allActivationKeys?: any[];
  adminRole?: 'main_admin' | 'sub_admin';
  subAdminSession?: SubAdminAccount | null;
  subAdmins?: SubAdminAccount[];
  courses?: Course[];
  canUseDirectFirestore?: boolean;
}

const ADMIN_QUICK_PRESETS = [
  'Hello! How can I help you today?',
  'Your payment has been verified. Thank you!',
  'Your Activation Key is ready.',
  'Please send your payment screenshot or transaction ID.',
  'The issue has been resolved. Please try opening the video again.'
];

const SUB_ADMIN_TO_MAIN_PRESETS = [
  'Hello! I need assistance regarding the course.',
  'Please share details about the course update or settings.',
  'Thank you!'
];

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

const normTitle = (t?: string) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();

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

export const AdminAskTab: React.FC<AdminAskTabProps> = ({
  showToast,
  instituteName = 'HamroLms',
  instituteLogoUrl = '',
  allActivationKeys = [],
  adminRole = 'main_admin',
  subAdminSession = null,
  subAdmins = [],
  courses = [],
  canUseDirectFirestore = true
}) => {
  const isMainAdmin = adminRole === 'main_admin';
  const isSubAdmin = adminRole === 'sub_admin' && Boolean(subAdminSession?.code);

  const brandName = (instituteName && !/official|admin/i.test(instituteName) ? instituteName : 'HamroLms').trim() || 'HamroLms';
  const officialLogoUrl = cleanLegacyLogoUrl(instituteLogoUrl);

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoadingConvs, setIsLoadingConvs] = useState(true);
  const [isLoadingMsgs, setIsLoadingMsgs] = useState(false);
  const [convToDelete, setConvToDelete] = useState<SupportConversation | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const [adminPendingAttachment, setAdminPendingAttachment] = useState<ChatAttachment | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [isAttaching, setIsAttaching] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [convLimit, setConvLimit] = useState(25);
  const [hasMoreConvs, setHasMoreConvs] = useState(false);
  const [msgLimit, setMsgLimit] = useState(30);
  const [hasMoreMsgs, setHasMoreMsgs] = useState(false);

  // 1. Real-time role-isolated listener (zero cross-role or unbounded scans)
  useEffect(() => {
    if (!canUseDirectFirestore || isFirestoreQuotaCooldownActive()) {
      setConversations([]);
      setHasMoreConvs(false);
      setIsLoadingConvs(false);
      return;
    }
    setIsLoadingConvs(true);
    const convsRef = collection(db, 'support_conversations');

    if (isMainAdmin) {
      const q = query(convsRef, where('channelType', '==', 'subadmin_mainadmin'), limit(50));
      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const subAdminDocMap = new Map<string, any>();
          snapshot.forEach((docSnap) => {
            const d = docSnap.data();
            const code = d.subAdminCode || docSnap.id.replace('subadmin_main__', '');
            subAdminDocMap.set(code, { id: docSnap.id, ...d });
          });

          const mainContacts: SupportConversation[] = [];
          const seenCodes = new Set<string>();

          (subAdmins || []).forEach((sub) => {
            if (!sub.code) return;
            seenCodes.add(sub.code);
            const convId = `subadmin_main__${sub.code}`;
            const remote = subAdminDocMap.get(sub.code);
            const subCourseIds = getSubAdminCourseIds(sub);
            const courseNames = getSubAdminCourseTitles(sub, courses);
            const courseNameDisplay = courseNames.join(', ');
            const avatar = sub.avatarUrl || remote?.userAvatar || '';
            mainContacts.push({
              id: convId,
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
              updatedAt: remote?.updatedAt || Date.now()
            });
          });

          subAdminDocMap.forEach((remote, code) => {
            if (seenCodes.has(code)) return;
            mainContacts.push({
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
              updatedAt: remote.updatedAt || Date.now()
            });
          });

          mainContacts.sort((a, b) => {
            const uDiff = (b.unreadAdminCount > 0 ? 1 : 0) - (a.unreadAdminCount > 0 ? 1 : 0);
            if (uDiff !== 0) return uDiff;
            return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
          });

          setHasMoreConvs(false);
          setConversations(mainContacts);
          setIsLoadingConvs(false);
          if (!selectedConvId && mainContacts.length > 0) {
            setSelectedConvId(mainContacts[0].id);
          }
        },
        (err) => {
          if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
          console.warn('Could not load Main Admin conversations:', err);
          setIsLoadingConvs(false);
        }
      );
      return () => unsubscribe();
    }

    if (isSubAdmin && subAdminSession) {
      const officialThreadId = `subadmin_main__${subAdminSession.code}`;
      const subCourseIds = getSubAdminCourseIds(subAdminSession);
      const subCourseTitles = getSubAdminCourseTitles(subAdminSession, courses);
      const subTitleNorms = subCourseTitles.map(normTitle).filter(Boolean);

      let officialRemote: any = null;
      let studentDocs: { id: string; data: Record<string, any> }[] = [];

      const rebuildSubAdminContacts = () => {
        const studentContactMap = new Map<string, SupportConversation>();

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

        studentDocs.forEach(({ id: docId, data: d }) => {
          if (
            docId === officialThreadId ||
            (d.channelType === 'subadmin_mainadmin' && d.subAdminCode === subAdminSession.code)
          ) {
            officialRemote = { id: docId, ...d };
            return;
          }

          const convSubCode = String(d.subAdminCode || '').trim();
          const belongsToDifferentSub = Boolean(convSubCode && convSubCode !== subAdminSession.code);
          const belongsToSub =
            !belongsToDifferentSub &&
            ((d.channelType === 'student_subadmin' &&
              (convSubCode === subAdminSession.code ||
                (d.courseId && subCourseIds.includes(d.courseId)) ||
                (d.activeCourse && subTitleNorms.includes(normTitle(d.activeCourse))))) ||
              docId.startsWith(`substudent__${subAdminSession.code}__`) ||
              docId.startsWith('substudent_p__'));

          if (!belongsToSub) return;

          const idTail = docId.includes('__') ? docId.split('__').pop() || '' : '';
          const rawStudentId = d.userId || idTail || docId;
          const convRealName = cleanRealName(d.userName);

          const keyMatch = Array.isArray(allActivationKeys)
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
          if (!resolvedName && keyMatch) {
            resolvedName = cleanRealName(keyMatch.studentName) || cleanRealName(keyMatch.claimedByName);
          }
          if (!resolvedName && d.userEmail) {
            const ep = d.userEmail.split('@')[0];
            resolvedName = ep.charAt(0).toUpperCase() + ep.slice(1);
          }
          if (!resolvedName) resolvedName = 'Student';

          const matchedCourse = courses.find((c) => c.id === (d.courseId || keyMatch?.courseId));
          const courseTitle =
            matchedCourse?.title ||
            d.activeCourse ||
            keyMatch?.courseTitle ||
            subCourseTitles[0] ||
            'Course';
          const mergedCourses = Array.from(
            new Set([
              ...(Array.isArray(d.purchasedCourses) ? d.purchasedCourses.filter(Boolean) : []),
              ...(courseTitle ? [courseTitle] : [])
            ])
          );

          const keyAvatar = keyMatch?.studentAvatar || '';
          const convAvatar = d.userAvatar || '';
          const resolvedAvatar =
            keyMatch?.studentAvatarUpdatedAt &&
            (!d.updatedAt || keyMatch.studentAvatarUpdatedAt >= d.updatedAt)
              ? keyAvatar || convAvatar
              : convAvatar || keyAvatar;

          const sKey = getStudentKey(
            resolvedName,
            d.userEmail || keyMatch?.claimedByEmail || '',
            rawStudentId,
            keyMatch?.code || keyMatch?.id
          );

          const existing = studentContactMap.get(sKey);
          const candidate: SupportConversation = {
            id: docId,
            userId: rawStudentId,
            userName: resolvedName,
            userEmail: d.userEmail || keyMatch?.claimedByEmail || '',
            userAvatar: resolvedAvatar,
            channelType: 'student_subadmin',
            subAdminCode: subAdminSession.code,
            subAdminName: subAdminSession.name,
            courseId: d.courseId || subCourseIds[0] || subAdminSession.courseId,
            activeCourse: courseTitle,
            purchasedCourses: mergedCourses,
            lastMessage: d.lastMessage || 'No messages yet',
            lastMessageAt: d.lastMessageAt || d.updatedAt || Date.now(),
            lastSender: d.lastSender || 'user',
            unreadAdminCount: d.unreadAdminCount || 0,
            unreadUserCount: d.unreadUserCount || 0,
            createdAt: d.createdAt || Date.now(),
            updatedAt: d.updatedAt || Date.now()
          };

          if (!existing) {
            studentContactMap.set(sKey, candidate);
          } else {
            const keepNew = (candidate.lastMessageAt || 0) >= (existing.lastMessageAt || 0);
            const combinedUnread = (existing.unreadAdminCount || 0) + (candidate.unreadAdminCount || 0);
            const combinedCourses = Array.from(
              new Set([...(existing.purchasedCourses || []), ...(candidate.purchasedCourses || [])])
            );
            studentContactMap.set(sKey, {
              ...(keepNew ? candidate : existing),
              userAvatar: candidate.userAvatar || existing.userAvatar,
              unreadAdminCount: combinedUnread,
              purchasedCourses: combinedCourses,
              activeCourse: combinedCourses[0] || candidate.activeCourse || existing.activeCourse
            });
          }
        });

        if (Array.isArray(allActivationKeys)) {
          allActivationKeys.forEach((k: any) => {
            if (!isKeyForThisSubCourse(k) || k.status !== 'used') return;
            const rawUid = k.claimedByUid || `key_${k.code || k.id}`;
            const realKeyName = cleanRealName(k.studentName) || cleanRealName(k.claimedByName);
            const emailName = k.claimedByEmail ? k.claimedByEmail.split('@')[0] : '';
            const studentNameDisplay =
              realKeyName ||
              (emailName ? emailName.charAt(0).toUpperCase() + emailName.slice(1) : 'Verified Student');

            const sKey = getStudentKey(
              realKeyName || '',
              k.claimedByEmail || '',
              rawUid,
              k.code || k.id
            );

            const matchedKeyCourse = courses.find((c) => c.id === k.courseId);
            const kCourseTitle =
              matchedKeyCourse?.title || k.courseTitle || subCourseTitles[0] || 'Course';
            const existing = studentContactMap.get(sKey);
            if (!existing) {
              const canonicalConvId = subAdminSession.publicProfileId
                ? `substudent_p__${subAdminSession.publicProfileId}__${rawUid}`
                : `substudent__${subAdminSession.code}__${rawUid}`;
              studentContactMap.set(sKey, {
                id: canonicalConvId,
                userId: rawUid,
                userName: studentNameDisplay,
                userEmail: k.claimedByEmail || '',
                userAvatar: k.studentAvatar || '',
                channelType: 'student_subadmin',
                subAdminCode: subAdminSession.code,
                ...(subAdminSession.publicProfileId ? { subAdminProfileId: subAdminSession.publicProfileId } : {}),
                subAdminName: subAdminSession.name,
                courseId: k.courseId || subCourseIds[0] || subAdminSession.courseId,
                activeCourse: kCourseTitle,
                purchasedCourses: [kCourseTitle],
                lastMessage: 'Enrolled student — Tap to chat',
                lastMessageAt: k.claimedAt || k.createdAt || 0,
                lastSender: 'system',
                unreadAdminCount: 0,
                unreadUserCount: 0,
                createdAt: k.claimedAt || Date.now(),
                updatedAt: k.claimedAt || Date.now()
              });
            } else {
              const merged = Array.from(new Set([...(existing.purchasedCourses || []), kCourseTitle]));
              existing.purchasedCourses = merged;
              if (!existing.userAvatar && k.studentAvatar) {
                existing.userAvatar = k.studentAvatar;
              }
            }
          });
        }

        const officialConv: SupportConversation = {
          id: officialThreadId,
          userId: subAdminSession.code,
          userName: brandName,
          userEmail: '',
          userAvatar: officialLogoUrl,
          channelType: 'subadmin_mainadmin',
          subAdminCode: subAdminSession.code,
          subAdminName: subAdminSession.name,
          courseId: subCourseIds[0] || subAdminSession.courseId,
          activeCourse: subCourseTitles.join(', '),
          purchasedCourses: subCourseTitles,
          lastMessage: officialRemote?.lastMessage || `Direct support with ${brandName}`,
          lastMessageAt: officialRemote?.lastMessageAt || Date.now(),
          lastSender: officialRemote?.lastSender || 'system',
          unreadAdminCount: officialRemote?.unreadAdminCount || 0,
          unreadUserCount: officialRemote?.unreadUserCount || 0,
          createdAt: officialRemote?.createdAt || Date.now(),
          updatedAt: officialRemote?.updatedAt || Date.now()
        };

        const students = Array.from(studentContactMap.values()).sort((a, b) => {
          const uDiff = (b.unreadAdminCount > 0 ? 1 : 0) - (a.unreadAdminCount > 0 ? 1 : 0);
          if (uDiff !== 0) return uDiff;
          return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
        });

        const finalConvs = [officialConv, ...students];
        setConversations(finalConvs);
        setIsLoadingConvs(false);
        if (!selectedConvId) {
          setSelectedConvId(officialThreadId);
        }
      };

      const unsubOfficial = onSnapshot(
        doc(convsRef, officialThreadId),
        (docSnap) => {
          officialRemote = docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
          rebuildSubAdminContacts();
        },
        (err) => {
          if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
          rebuildSubAdminContacts();
        }
      );

      let unsubStudents: (() => void) | null = null;
      if (subCourseIds.length > 0) {
        const studentQ = query(
          convsRef,
          where('courseId', 'in', subCourseIds.slice(0, 30)),
          limit(convLimit + 1)
        );
        unsubStudents = onSnapshot(
          studentQ,
          (snapshot) => {
            setHasMoreConvs(snapshot.docs.length > convLimit);
            studentDocs = snapshot.docs.slice(0, convLimit).map((d) => ({
              id: d.id,
              data: d.data() as Record<string, any>,
            }));
            rebuildSubAdminContacts();
          },
          (err) => {
            if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
            console.warn('Could not load student conversations:', err);
            setIsLoadingConvs(false);
          }
        );
      } else {
        setHasMoreConvs(false);
        rebuildSubAdminContacts();
      }

      return () => {
        unsubOfficial();
        if (unsubStudents) unsubStudents();
      };
    }

    setIsLoadingConvs(false);
    return undefined;
  }, [
    isMainAdmin,
    isSubAdmin,
    subAdminSession?.code,
    subAdminSession?.courseId,
    subAdminSession?.courseTitle,
    subAdminSession?.courseIds?.join(','),
    subAdmins,
    courses,
    allActivationKeys,
    brandName,
    officialLogoUrl,
    convLimit,
    canUseDirectFirestore
  ]);

  // Reset message page size when switching conversations
  useEffect(() => {
    setMsgLimit(30);
    setHasMoreMsgs(false);
  }, [selectedConvId]);

  // 2. Real-time listener for latest messages in selected conversation (desc limit reversed cleanly)
  useEffect(() => {
    if (!selectedConvId || !canUseDirectFirestore) {
      setMessages([]);
      setIsLoadingMsgs(false);
      return;
    }
    if (isFirestoreQuotaCooldownActive()) {
      setIsLoadingMsgs(false);
      return;
    }

    const isSubViewingMainAdmin = isSubAdmin && selectedConvId.startsWith('subadmin_main__');

    setIsLoadingMsgs(true);
    const messagesRef = collection(db, 'support_conversations', selectedConvId, 'messages');
    const q = query(messagesRef, orderBy('timestamp', 'desc'), limit(msgLimit + 1));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setHasMoreMsgs(snapshot.docs.length > msgLimit);
        const targetDocs = snapshot.docs.slice(0, msgLimit).reverse();
        const loadedMsgs: SupportMessage[] = [];
        const seenRefs: any[] = [];

        targetDocs.forEach((docSnap) => {
          const d = docSnap.data();
          loadedMsgs.push({
            id: docSnap.id,
            conversationId: selectedConvId,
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
            ? d.sender === 'admin' && !d.isSeen
            : d.sender === 'user' && !d.isSeen;

          if (shouldMarkSeen) {
            seenRefs.push(docSnap.ref);
          }
        });
        setMessages(loadedMsgs);
        setIsLoadingMsgs(false);

        const activeConvMeta = conversations.find((c) => c.id === selectedConvId);
        const currentUnread = isSubViewingMainAdmin
          ? (activeConvMeta?.unreadUserCount || 0)
          : (activeConvMeta?.unreadAdminCount || 0);

        if (seenRefs.length > 0 || currentUnread > 0) {
          const batch = writeBatch(db);
          const nowSeen = Date.now();
          seenRefs.slice(0, 400).forEach((ref) => {
            batch.update(ref, { isSeen: true, status: 'seen', seenAt: nowSeen });
          });
          batch.update(
            doc(db, 'support_conversations', selectedConvId),
            isSubViewingMainAdmin ? { unreadUserCount: 0 } : { unreadAdminCount: 0 }
          );
          batch.commit().catch(() => {});
        }
      },
      (err) => {
        if (isFirestoreQuotaError(err)) markFirestoreQuotaExceeded();
        console.warn('Could not load conversation messages:', err);
        setIsLoadingMsgs(false);
      }
    );

    return () => unsubscribe();
  }, [selectedConvId, isSubAdmin, msgLimit, canUseDirectFirestore]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (selectedConvId) {
      replyInputRef.current?.focus();
    }
  }, [selectedConvId]);

  const handleCopyMessage = async (msg: SupportMessage) => {
    let textToCopy = msg.text || '';
    if (!textToCopy && msg.attachmentName) {
      textToCopy = `${msg.attachmentType === 'image' ? 'Photo' : 'Document'}: ${msg.attachmentName}`;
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
      showToast('Message copied to clipboard', 'success');
    } catch (e) {
      console.warn('Copy failed:', e);
      showToast('Failed to copy message', 'error');
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsAttaching(true);
      const attachment = await compressImageFile(file);
      setAdminPendingAttachment(attachment);
      setShowAttachMenu(false);
      replyInputRef.current?.focus();
    } catch (err: any) {
      showToast(err.message || 'Could not process photo', 'error');
    } finally {
      setIsAttaching(false);
      e.target.value = '';
    }
  };

  const handleDocSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsAttaching(true);
      const attachment = await readDocumentFile(file);
      setAdminPendingAttachment(attachment);
      setShowAttachMenu(false);
      replyInputRef.current?.focus();
    } catch (err: any) {
      showToast(err.message || 'Could not load document', 'error');
    } finally {
      setIsAttaching(false);
      e.target.value = '';
    }
  };

  const handleSendReply = async (textToSend?: string) => {
    const text = (textToSend !== undefined ? textToSend : replyText).trim();
    if ((!text && !adminPendingAttachment) || isSending || !selectedConvId) return;
    if (!canUseDirectFirestore) {
      showToast('Please sign in with Google (Main Admin) or a verified Firebase session to send live chat replies.', 'error');
      return;
    }

    const now = Date.now();
    const targetConv = conversations.find((c) => c.id === selectedConvId);
    const isSubViewingMainAdmin = isSubAdmin && selectedConvId.startsWith('subadmin_main__');
    const isMainViewingSubAdmin =
      isMainAdmin &&
      (targetConv?.channelType === 'subadmin_mainadmin' || selectedConvId.startsWith('subadmin_main__'));

    const msgSender: 'admin' | 'user' = isSubViewingMainAdmin ? 'user' : 'admin';
    const senderLabel = isSubAdmin && subAdminSession ? subAdminSession.name : brandName;
    const senderPhoto =
      isSubAdmin && subAdminSession
        ? subAdminSession.avatarUrl || ''
        : officialLogoUrl;

    const msgPayload: Record<string, any> = {
      conversationId: selectedConvId,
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
      showToast(sizeErr?.message || 'File is too large. Please send a smaller file.', 'error');
      return;
    }

    setIsSending(true);
    const attachmentToSend = adminPendingAttachment;
    setReplyText('');
    setAdminPendingAttachment(null);
    setShowAttachMenu(false);

    try {
      const messagesRef = collection(db, 'support_conversations', selectedConvId, 'messages');
      const msgRef = doc(messagesRef);
      const summaryText =
        text || (attachmentToSend?.type === 'image' ? 'Photo' : attachmentToSend?.name || 'Document');

      const convRef = doc(db, 'support_conversations', selectedConvId);
      const convPayload: Record<string, any> = {
        id: selectedConvId,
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
        const code = targetConv?.subAdminCode || selectedConvId.replace('subadmin_main__', '');
        convPayload.channelType = 'subadmin_mainadmin';
        convPayload.subAdminCode = code;
        convPayload.subAdminName = targetConv?.subAdminName || targetConv?.userName || code;
        convPayload.courseId = targetConv?.courseId || '';
        convPayload.activeCourse = targetConv?.activeCourse || '';
        convPayload.userId = code;
        convPayload.userName = targetConv?.userName || targetConv?.subAdminName || code;
        convPayload.unreadAdminCount = 0;
        convPayload.unreadUserCount = increment(1);
      } else if (isSubAdmin && subAdminSession) {
        const subCourseIds = getSubAdminCourseIds(subAdminSession);
        const subCourseTitles = getSubAdminCourseTitles(subAdminSession, courses);
        const resolvedUserId =
          targetConv?.userId || (selectedConvId.includes('__') ? selectedConvId.split('__').pop() || '' : selectedConvId);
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
        convPayload.userName =
          targetConv?.userName && targetConv.userName !== 'Student Learner'
            ? targetConv.userName
            : targetConv?.userEmail
            ? targetConv.userEmail.split('@')[0]
            : 'Student';
        convPayload.userEmail = targetConv?.userEmail || '';
        if (targetConv?.userAvatar && targetConv.userAvatar.length <= 200000) {
          convPayload.userAvatar = targetConv.userAvatar;
        }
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
        showToast('Offline mode: Message will be sent once internet is connected.', 'info');
      } else {
        await batch.commit();
        showToast(isSubViewingMainAdmin ? `Message sent to ${brandName}!` : 'Reply sent!', 'success');
      }
    } catch (err: any) {
      console.error('Failed to send reply:', err);
      const errMsg = String(err?.message || '');
      if (errMsg.includes('exceeds') || err?.code === 'invalid-argument' || err?.code === 'resource-exhausted') {
        showToast('File or photo size is too large. Please send a smaller file.', 'error');
      } else if (err?.code === 'permission-denied') {
        showToast('Database permission error. Please try again.', 'error');
      } else {
        showToast('Failed to send message. Please try again.', 'error');
      }
      setReplyText(text);
      setAdminPendingAttachment(attachmentToSend);
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteConversation = async () => {
    if (!convToDelete) return;
    if (!canUseDirectFirestore) {
      showToast('Please sign in with Google (Main Admin) to delete chats.', 'error');
      return;
    }
    try {
      const msgsRef = collection(db, 'support_conversations', convToDelete.id, 'messages');
      const snap = await getDocs(query(msgsRef, limit(450)));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'support_conversations', convToDelete.id));
      await batch.commit();

      if (selectedConvId === convToDelete.id) {
        setSelectedConvId(null);
      }
      setConvToDelete(null);
      showToast('Conversation deleted successfully.', 'info');
    } catch (err) {
      console.error('Failed to delete conversation:', err);
      showToast('Could not delete conversation.', 'error');
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.userName.toLowerCase().includes(q) ||
      (c.userEmail && c.userEmail.toLowerCase().includes(q)) ||
      (c.activeCourse && c.activeCourse.toLowerCase().includes(q)) ||
      (c.lastMessage && c.lastMessage.toLowerCase().includes(q))
    );
  });

  const selectedConv = conversations.find((c) => c.id === selectedConvId);
  const isSelectedMainAdminChat = Boolean(isSubAdmin && selectedConv?.channelType === 'subadmin_mainadmin');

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

  const renderContactAvatar = (conv: SupportConversation, sizeClass: string = 'w-11 h-11', clickable: boolean = false) => {
    const isSubMainRow = isSubAdmin && conv.channelType === 'subadmin_mainadmin';
    const src = isSubMainRow ? officialLogoUrl : conv.userAvatar;
    const initial = (conv.userName || 'A').charAt(0).toUpperCase();

    if (isSubMainRow || isRenderableAvatar(src)) {
      return (
        <img
          src={src || officialLogoUrl}
          alt={conv.userName}
          referrerPolicy="no-referrer"
          onClick={
            clickable && src
              ? () => setLightboxImage({ url: src || officialLogoUrl, name: conv.userName })
              : undefined
          }
          onError={(e) => {
            const img = e.currentTarget as HTMLImageElement;
            if (isSubMainRow && !img.dataset.fbApplied) {
              img.dataset.fbApplied = '1';
              img.src = '/logo.webp';
            } else {
              img.style.display = 'none';
            }
          }}
          className={`${sizeClass} rounded-full object-cover bg-zinc-900 border border-white/15 shadow-sm shrink-0 ${
            clickable ? 'cursor-pointer hover:ring-2 hover:ring-blue-500/50 transition' : ''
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

  return (
    <div className="space-y-3 text-zinc-200">
      {/* Main Split Messenger Container */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 h-[660px] max-h-[80vh]">
        {/* LEFT COLUMN: CONTACTS SIDEBAR */}
        <div className="md:col-span-5 lg:col-span-4 bg-zinc-950 border border-zinc-800/90 rounded-2xl flex flex-col overflow-hidden shadow-lg">
          <div className="p-3 border-b border-zinc-800/80 bg-zinc-950">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isMainAdmin ? 'Search name or course...' : 'Search student or chat...'}
                className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500/70 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none transition"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="grow overflow-y-auto divide-y divide-zinc-900/90 scrollbar-none">
            {isLoadingConvs ? (
              <div className="py-12 text-center text-zinc-500 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-400" />
                Loading chats...
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="py-16 text-center text-zinc-500 text-xs px-4">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30 text-zinc-400" />
                <p className="font-semibold text-zinc-300">No chats found</p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {isMainAdmin
                    ? 'Sub-Admins will appear here once created.'
                    : 'Students who activate the course and send messages will appear here.'}
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.id === selectedConvId;
                const isSubMainThread = isSubAdmin && conv.channelType === 'subadmin_mainadmin';
                const isMainViewingSub = isMainAdmin && conv.channelType === 'subadmin_mainadmin';
                const unreadNum = isSubMainThread ? (conv.unreadUserCount || 0) : (conv.unreadAdminCount || 0);
                const hasUnread = unreadNum > 0;
                const isMeLast = isSubMainThread ? conv.lastSender === 'user' : conv.lastSender === 'admin';

                return (
                  <button
                    key={conv.id}
                    onClick={() => setSelectedConvId(conv.id)}
                    className={`w-full text-left px-3.5 py-3 transition flex items-center gap-3 cursor-pointer relative group ${
                      isSelected
                        ? 'bg-zinc-900/95 border-l-4 border-blue-500'
                        : 'hover:bg-zinc-900/50 border-l-4 border-transparent'
                    }`}
                  >
                    {/* Clear Contact Logo / Photo */}
                    <div className="relative shrink-0">
                      {renderContactAvatar(conv, 'w-11 h-11')}
                      {hasUnread && (
                        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-[10px] font-bold text-zinc-950 flex items-center justify-center shadow-sm ring-2 ring-zinc-950">
                          {unreadNum > 99 ? '99+' : unreadNum}
                        </span>
                      )}
                    </div>

                    {/* Info Column */}
                    <div className="grow min-w-0">
                      {isSubMainThread ? (
                        <>
                          {/* Sub-Admin viewing Main Admin: ONLY HamroLms Name + Logo */}
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <h5 className="font-bold text-[13.5px] text-white flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{brandName}</span>
                              <VerifiedBadge variant="main_admin" className="w-4 h-4" />
                            </h5>
                            <span className="text-[10px] text-zinc-500 shrink-0 font-medium">
                              {formatRelativeTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <p className={`text-xs truncate ${hasUnread ? 'text-zinc-100 font-semibold' : 'text-zinc-400'}`}>
                            {isMeLast ? <span className="text-blue-400 font-semibold mr-1">You:</span> : null}
                            {conv.lastMessage || 'No messages yet'}
                          </p>
                        </>
                      ) : isMainViewingSub ? (
                        <>
                          {/* Main Admin viewing Sub-Admin: Course ABOVE Name, ONLY Sub-Admin's Name */}
                          {conv.activeCourse && (
                            <p className="text-[10.5px] font-semibold text-emerald-400 truncate leading-tight mb-0.5">
                              {conv.activeCourse}
                            </p>
                          )}
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <h5 className="font-bold text-[13.5px] text-white flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{conv.userName}</span>
                              <VerifiedBadge variant="sub_admin" className="w-4 h-4" />
                            </h5>
                            <span className="text-[10px] text-zinc-500 shrink-0 font-medium">
                              {formatRelativeTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <p className={`text-xs truncate ${hasUnread ? 'text-zinc-100 font-semibold' : 'text-zinc-400'}`}>
                            {isMeLast ? <span className="text-blue-400 font-semibold mr-1">You:</span> : null}
                            {conv.lastMessage || 'No messages yet'}
                          </p>
                        </>
                      ) : (
                        <>
                          {/* Sub-Admin viewing Course Student */}
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <h5 className="font-bold text-[13.5px] text-white flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{conv.userName}</span>
                              <VerifiedBadge variant="student" className="w-4 h-4" />
                            </h5>
                            <span className="text-[10px] text-zinc-500 shrink-0 font-medium">
                              {formatRelativeTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          {conv.activeCourse && (
                            <p className="text-[10.5px] text-emerald-400/90 font-medium truncate mb-0.5">
                              {conv.activeCourse}
                            </p>
                          )}
                          <p className={`text-xs truncate ${hasUnread ? 'text-zinc-100 font-semibold' : 'text-zinc-400'}`}>
                            {isMeLast ? <span className="text-blue-400 font-semibold mr-1">You:</span> : null}
                            {conv.lastMessage || 'No messages yet'}
                          </p>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
            {hasMoreConvs && (
              <div className="p-2.5 flex justify-center">
                <button
                  type="button"
                  onClick={() => setConvLimit((n) => n + 25)}
                  className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-blue-400 text-xs font-bold cursor-pointer transition"
                >
                  Load More Chats
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: ACTIVE CHAT PANE */}
        <div className="md:col-span-7 lg:col-span-8 bg-zinc-950 border border-zinc-800/90 rounded-2xl flex flex-col overflow-hidden shadow-lg">
          {selectedConv ? (
            <>
              {/* Active Chat Header */}
              <div className="px-4 py-3 border-b border-zinc-800/90 bg-zinc-900/60 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {renderContactAvatar(selectedConv, 'w-11 h-11', true)}

                  <div className="min-w-0">
                    {isSelectedMainAdminChat ? (
                      /* Sub-Admin viewing Main Admin: ONLY "HamroLms" */
                      <h4 className="font-bold text-sm sm:text-base text-white tracking-tight flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{brandName}</span>
                        <VerifiedBadge variant="main_admin" className="w-4 h-4" />
                      </h4>
                    ) : isMainAdmin ? (
                      /* Main Admin viewing Sub-Admin: Course ABOVE Sub-Admin Name */
                      <>
                        {selectedConv.activeCourse && (
                          <p className="text-[11px] font-semibold text-emerald-400 truncate leading-tight mb-0.5">
                            {selectedConv.activeCourse}
                          </p>
                        )}
                        <h4 className="font-bold text-sm sm:text-base text-white tracking-tight flex items-center gap-1.5 leading-tight min-w-0">
                          <span className="truncate">{selectedConv.userName}</span>
                          <VerifiedBadge variant="sub_admin" className="w-4 h-4" />
                        </h4>
                      </>
                    ) : (
                      /* Sub-Admin viewing Course Student */
                      <>
                        <h4 className="font-bold text-sm sm:text-base text-white tracking-tight flex items-center gap-1.5 leading-tight min-w-0">
                          <span className="truncate">{selectedConv.userName}</span>
                          <VerifiedBadge variant="student" className="w-4 h-4" />
                        </h4>
                        {selectedConv.activeCourse && (
                          <p className="text-[11px] text-emerald-400 font-medium truncate mt-0.5">
                            {selectedConv.activeCourse}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setConvToDelete(selectedConv)}
                    className="p-2 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition cursor-pointer"
                    title="Delete Conversation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Messages History Thread */}
              <div className="grow overflow-y-auto p-4 space-y-3 bg-[#0a0d12] scrollbar-none text-sm">
                {isLoadingMsgs ? (
                  <div className="py-12 text-center text-zinc-500 text-xs">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-400" />
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-zinc-500 text-xs">
                    <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No messages in this chat yet. Send a message below to get started.
                  </div>
                ) : (
                  <>
                    {hasMoreMsgs && (
                      <div className="flex justify-center pb-2">
                        <button
                          type="button"
                          onClick={() => setMsgLimit((n) => n + 30)}
                          className="px-3.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-blue-400 text-xs font-bold cursor-pointer transition"
                        >
                          Load Older Messages
                        </button>
                      </div>
                    )}
                    {messages.map((msg) => {
                    const isMyMsg = isSelectedMainAdminChat ? msg.sender === 'user' : msg.sender === 'admin';
                    const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    });
                    const isCopied = copiedMessageId === msg.id;

                    const incomingAvatar = isSelectedMainAdminChat
                      ? officialLogoUrl
                      : selectedConv.userAvatar || msg.senderAvatar || '';
                    const incomingSenderName = isSelectedMainAdminChat
                      ? brandName
                      : isMainAdmin
                      ? selectedConv.userName
                      : selectedConv.userName || msg.senderName;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col group/bubble ${isMyMsg ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-end gap-2 max-w-[85%] sm:max-w-[75%]">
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
                                className="w-7 h-7 rounded-full object-cover shrink-0 mb-1 border border-white/15 bg-zinc-900 shadow-xs"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-200 flex items-center justify-center text-xs font-bold shrink-0 mb-1 border border-zinc-700">
                                {(incomingSenderName || 'U').charAt(0).toUpperCase()}
                              </div>
                            )
                          )}

                          <div
                            className={`rounded-2xl px-3.5 py-2.5 shadow-sm break-words relative ${
                              isMyMsg
                                ? 'bg-blue-600 text-white rounded-br-xs'
                                : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-bl-xs'
                            }`}
                          >
                            {msg.attachmentType === 'image' && msg.attachmentUrl && (
                              <div className="mb-2 overflow-hidden rounded-xl bg-black/40 border border-white/10 relative group/img cursor-pointer">
                                <img
                                  src={msg.attachmentUrl}
                                  alt={msg.attachmentName || 'Photo'}
                                  onClick={() =>
                                    setLightboxImage({
                                      url: msg.attachmentUrl!,
                                      name: msg.attachmentName || 'Photo'
                                    })
                                  }
                                  className="w-full max-h-[260px] object-cover rounded-xl group-hover/img:scale-[1.02] transition"
                                />
                                <div
                                  onClick={() =>
                                    setLightboxImage({
                                      url: msg.attachmentUrl!,
                                      name: msg.attachmentName || 'Photo'
                                    })
                                  }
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
                                    className="p-1.5 bg-blue-500 text-white rounded-full hover:bg-blue-400 transition"
                                    title="Download photo"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {msg.attachmentType === 'document' && msg.attachmentUrl && (
                              <div className="mb-2 p-2.5 bg-black/30 border border-white/10 rounded-xl flex items-center gap-2.5 min-w-[200px]">
                                <div className="w-8 h-8 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 grow">
                                  <p className="text-xs font-semibold text-white truncate" title={msg.attachmentName}>
                                    {msg.attachmentName || 'Document'}
                                  </p>
                                  <p className="text-[10px] text-zinc-400">
                                    {formatFileSize(msg.attachmentSize) || 'Document'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadFileAttachment(msg.attachmentUrl!, msg.attachmentName || 'document.pdf')
                                  }
                                  className="p-1.5 bg-zinc-800 hover:bg-blue-600 rounded-lg text-zinc-300 hover:text-white transition shrink-0 cursor-pointer"
                                  title="Download document"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            {msg.text && <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.text}</p>}

                            <div
                              className={`text-[10px] mt-1.5 flex items-center justify-end gap-1.5 ${
                                isMyMsg ? 'text-blue-100/80' : 'text-zinc-500'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg)}
                                className="opacity-60 hover:opacity-100 p-0.5 rounded transition hover:text-white cursor-pointer"
                                title="Copy message"
                              >
                                {isCopied ? (
                                  <Check className="w-3 h-3 text-emerald-300" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                              <span>{timeStr}</span>
                              {isMyMsg &&
                                (msg.isSeen || msg.status === 'seen' ? (
                                  <span title="Seen" className="inline-flex items-center ml-0.5 text-sky-300">
                                    <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                                  </span>
                                ) : (
                                  <span title="Sent" className="inline-flex items-center ml-0.5 text-blue-200/70">
                                    <Check className="w-3.5 h-3.5 stroke-[2]" />
                                  </span>
                                ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick Reply Chips */}
              <div className="px-3.5 py-2 bg-zinc-900/50 border-t border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
                <span className="text-[10px] text-zinc-500 uppercase font-bold shrink-0">Quick:</span>
                {(isSelectedMainAdminChat ? SUB_ADMIN_TO_MAIN_PRESETS : ADMIN_QUICK_PRESETS).map((preset, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendReply(preset)}
                    className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-blue-500/40 text-zinc-300 text-[11px] px-2.5 py-1 rounded-full whitespace-nowrap cursor-pointer transition active:scale-95"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {/* Pending Attachment Bar */}
              {adminPendingAttachment && (
                <div className="px-3.5 py-2 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {adminPendingAttachment.type === 'image' ? (
                      <img
                        src={adminPendingAttachment.url}
                        alt={adminPendingAttachment.name}
                        className="w-10 h-10 rounded-lg object-cover border border-blue-500/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{adminPendingAttachment.name}</p>
                      <p className="text-[10px] text-blue-400">
                        {adminPendingAttachment.type === 'image' ? 'Photo' : 'Document'} •{' '}
                        {formatFileSize(adminPendingAttachment.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdminPendingAttachment(null)}
                    className="p-1.5 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 rounded-full transition cursor-pointer"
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
                  handleSendReply();
                }}
                className="p-3 bg-zinc-950 border-t border-zinc-800/90 flex items-center gap-2 shrink-0 relative"
              >
                <input
                  type="file"
                  ref={imageInputRef}
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageSelect}
                />
                <input
                  type="file"
                  ref={docInputRef}
                  accept=".pdf,.doc,.docx,.txt,.zip,.xls,.xlsx,application/pdf,text/plain"
                  className="hidden"
                  onChange={handleDocSelect}
                />

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu(!showAttachMenu)}
                    disabled={isAttaching}
                    className={`p-2.5 text-zinc-400 hover:text-blue-400 hover:bg-zinc-900 rounded-xl transition cursor-pointer ${
                      showAttachMenu ? 'text-blue-400 bg-zinc-900' : ''
                    }`}
                    title="Attach Photo or Document"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {showAttachMenu && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setShowAttachMenu(false)} />
                      <div className="absolute left-0 bottom-full mb-2 w-52 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-1.5 z-40 text-xs text-zinc-200">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            imageInputRef.current?.click();
                          }}
                          className="w-full px-3 py-2.5 text-left hover:bg-zinc-800 rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-white">Photos & Images</p>
                            <p className="text-[10px] text-zinc-400">Photo / Screenshot</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            docInputRef.current?.click();
                          }}
                          className="w-full px-3 py-2.5 text-left hover:bg-zinc-800 rounded-xl flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <div className="w-7 h-7 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-white">Document / PDF</p>
                            <p className="text-[10px] text-zinc-400">Document / File (&lt;620KB)</p>
                          </div>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <input
                  ref={replyInputRef}
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    adminPendingAttachment
                      ? `Add caption for ${adminPendingAttachment.name}...`
                      : `Message ${isSelectedMainAdminChat ? brandName : selectedConv.userName}...`
                  }
                  disabled={isSending || isAttaching}
                  className="grow bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none transition disabled:opacity-50"
                />

                <button
                  type="submit"
                  disabled={(!replyText.trim() && !adminPendingAttachment) || isSending || isAttaching}
                  className="w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0 shadow-md shadow-blue-500/20 active:scale-95"
                  title="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="grow flex flex-col items-center justify-center p-8 text-center text-zinc-500">
              <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3 text-blue-400/60">
                <MessageSquare className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-zinc-200 mb-1">Select a chat</h4>
              <p className="text-xs text-zinc-500 max-w-sm">
                Choose a contact from the left panel to send a message right away.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Delete Conversation Confirmation Dialog */}
      {convToDelete && (
        <div className="fixed inset-0 z-[2500] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="bg-zinc-950 border border-zinc-800 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-white text-sm">Delete this conversation?</h4>
                <p className="text-[11px] text-zinc-400">{convToDelete.userName}</p>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              This conversation and all of its messages will be permanently deleted from the cloud.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConvToDelete(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-zinc-900 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConversation}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 transition cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[3000] bg-black/92 backdrop-blur-md flex flex-col animate-in fade-in duration-200"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="p-3.5 bg-black/60 border-b border-white/10 flex items-center justify-between z-10 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 truncate text-white text-xs sm:text-sm font-semibold max-w-[65%]">
              <ImageIcon className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="truncate">{lightboxImage.name}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadFileAttachment(lightboxImage.url, lightboxImage.name)}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-md"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 rounded-xl transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="grow flex items-center justify-center p-4 overflow-hidden">
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
};

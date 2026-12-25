import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'qrcode';
import { 
  X, 
  Key, 
  QrCode as QrIcon, 
  HelpCircle, 
  Settings, 
  BookOpen, 
  Save, 
  Plus, 
  Trash2, 
  Edit3, 
  ArrowUp, 
  ArrowDown, 
  RotateCcw, 
  Check, 
  Copy, 
  RefreshCw, 
  LogOut, 

  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  GraduationCap,
  FileText,
  Bell,
  MessageSquare,
  CheckSquare,
  Square,
  ListChecks,
  Clock,
  UserCheck,
  Camera,
  Video
} from 'lucide-react';

import { Course, FAQItem, PaymentQrConfig, SiteSettingsConfig, PushNotificationItem, SubAdminAccount, SubAdminPublicProfile, LiveSession } from '../types';
import { DEFAULT_PAYMENT_CONFIG, DEFAULT_SITE_SETTINGS, FAQS as INITIAL_DEFAULT_FAQS, cleanLegacyLogoUrl, normalizeLegacyContactText } from '../data';
import { AdminNotificationsTab } from './AdminNotificationsTab';
import { AdminAskTab } from './AdminAskTab';
import { AdminSubAdminsTab } from './AdminSubAdminsTab';
import { copyCourseLinkToClipboard } from '../utils/courseLink';
import { LiveSessionsPanel, SaveLiveSessionInput } from './LiveSessionsPanel';
import {
  BLOGGER_URL_PLACEHOLDER,
  BLOGGER_REQUIRED_MSG,
  isDataImageUrl,
  sanitizeImageUrlForFirestore,
  validateExternalImageUrl,
} from '../utils/imageUrl';
import { getSubAdminCourseIds } from '../utils/authHelpers';
import { formatRegistrationCloseDate, isCourseRegistrationClosed } from '../utils/courseRegistration';

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  courses: Course[];
  adminRole?: 'main_admin' | 'sub_admin';
  subAdminSession?: SubAdminAccount | null;
  onLogoutAdminSession?: () => void | Promise<void>;
  subAdmins?: (SubAdminAccount | SubAdminPublicProfile)[];
  onCreateSubAdmin?: (name: string, courseId: string, customCode?: string, avatarUrl?: string) => Promise<SubAdminAccount | null>;
  onToggleSubAdminStatus?: (subAdmin: SubAdminAccount) => Promise<void>;
  onUpdateSubAdminCourse?: (subAdmin: SubAdminAccount, courseId: string) => Promise<void>;
  onUpdateSubAdminAvatar?: (subAdmin: SubAdminAccount, avatarUrl: string) => Promise<void>;
  onDeleteSubAdmin?: (code: string) => Promise<void>;
  // Keys management
  allActivationKeys: any[];
  onGenerateKey: (courseId: string, autoCopy: boolean, studentName: string, duration: '1day' | '1month' | '1year') => Promise<void>;
  onDeleteKey: (code: string) => Promise<void>;
  onDeleteAllKeys?: () => Promise<void>;
  onLogoutKey?: (code: string) => Promise<void>;
  onExpireKey?: (code: string) => Promise<void>;
  onRefreshKeys: () => Promise<void>;
  isAdminLoadingKeys: boolean;
  onOpenLogoutConfirm: () => void;
  // Payment & QR config
  paymentConfig: PaymentQrConfig;
  onSavePaymentConfig: (newConfig: PaymentQrConfig) => Promise<void>;
  // FAQs config
  faqs: FAQItem[];
  onSaveFaqs: (newFaqs: FAQItem[]) => Promise<void>;
  // Site Settings config
  siteSettings: SiteSettingsConfig;
  onSaveSiteSettings: (newSettings: SiteSettingsConfig) => Promise<void>;
  onCleanDatabaseImages?: () => Promise<{ cleanedDocs: number; clearedFields: number }>;
  // Course management actions
  onCreateCourseClick: () => void;
  onEditCourseClick: (course: Course) => void;
  onOpenCoursePage?: (courseId: string) => void;
  onDeleteCourseClick: (courseId: string) => Promise<void>;
  onBatchDeleteCourses?: (courseIds: string[]) => Promise<void>;
  onSaveCourse?: (course: Course) => Promise<void>;
  onMoveCourse?: (courseId: string, direction: 'up' | 'down') => Promise<void>;
  canRestoreAiMasterClass?: boolean;
  onRestoreAiMasterClass?: () => Promise<void>;
  // Push Notifications
  notifications?: PushNotificationItem[];
  onSendNotification?: (notif: Omit<PushNotificationItem, 'id' | 'createdAt'>) => Promise<void>;
  onDeleteNotification?: (id: string) => Promise<void>;
  // Live Sessions
  liveSessions?: LiveSession[];
  onSaveLiveSession?: (data: SaveLiveSessionInput) => Promise<void>;
  onDeleteLiveSession?: (sessionId: string) => Promise<void>;
  onUpdateLiveSessionStatus?: (session: LiveSession, nextStatus: 'live' | 'scheduled' | 'ended') => Promise<void>;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  initialTab?: 'keys' | 'subadmins' | 'qr' | 'faqs' | 'overall' | 'certificate' | 'courses' | 'live' | 'notifications' | 'ask';
  adminUnreadAskCount?: number;
  hasMoreKeys?: boolean;
  onLoadMoreKeys?: () => Promise<void>;
  isLoadingMoreKeys?: boolean;
}

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  courses,
  adminRole = 'main_admin',
  subAdminSession = null,
  onLogoutAdminSession,
  subAdmins = [],
  onCreateSubAdmin,
  onToggleSubAdminStatus,
  onUpdateSubAdminCourse,
  onUpdateSubAdminAvatar,
  onDeleteSubAdmin,
  allActivationKeys,
  onGenerateKey,
  onDeleteKey,
  onDeleteAllKeys,
  onLogoutKey,
  onExpireKey,
  onRefreshKeys,
  isAdminLoadingKeys,
  onOpenLogoutConfirm,
  paymentConfig,
  onSavePaymentConfig,
  faqs,
  onSaveFaqs,
  siteSettings,
  onSaveSiteSettings,
  onCleanDatabaseImages,
  onCreateCourseClick,
  onEditCourseClick,
  onOpenCoursePage,
  onDeleteCourseClick,
  onBatchDeleteCourses,
  onSaveCourse,
  onMoveCourse,
  canRestoreAiMasterClass = false,
  onRestoreAiMasterClass,
  notifications,
  onSendNotification,
  onDeleteNotification,
  liveSessions = [],
  onSaveLiveSession,
  onDeleteLiveSession,
  onUpdateLiveSessionStatus,
  showToast: showToastProp,
  initialTab = 'keys',
  adminUnreadAskCount = 0,
  hasMoreKeys = false,
  onLoadMoreKeys,
  isLoadingMoreKeys = false
}) => {
  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (typeof showToastProp === 'function') {
      showToastProp(message, type);
    } else {
      console.log(`[Toast ${type}]: ${message}`);
    }
  }, [showToastProp]);

  const isMainAdmin = adminRole !== 'sub_admin';
  const isSubAdmin = adminRole === 'sub_admin' && Boolean(subAdminSession);
  const assignedCourseIds = isSubAdmin ? getSubAdminCourseIds(subAdminSession) : [];
  const assignedCourseIdsKey = assignedCourseIds.join('|');
  const visibleCourses = isMainAdmin ? courses : courses.filter(c => assignedCourseIds.includes(c.id));
  const hasMultipleAssignedCourses = isSubAdmin && visibleCourses.length > 1;
  const primaryAssignedCourseId = isSubAdmin ? (visibleCourses[0]?.id || assignedCourseIds[0] || '') : '';
  const scopedActivationKeys = isMainAdmin
    ? allActivationKeys
    : allActivationKeys.filter(k => Boolean(k?.courseId && assignedCourseIds.includes(k.courseId)));
  const assignedCourse = isSubAdmin ? visibleCourses[0] : undefined;
  const subAdminHasLive = Boolean(
    isSubAdmin && visibleCourses.some(c => c.includeLive === true || c.hasLiveSessions === true)
  );
  const canAccessLiveTab = Boolean(isMainAdmin || subAdminHasLive);

  const [activeTab, setActiveTab] = useState<'keys' | 'subadmins' | 'qr' | 'faqs' | 'overall' | 'certificate' | 'courses' | 'live' | 'notifications' | 'ask'>(initialTab);
  const [showSubAvatarEditor, setShowSubAvatarEditor] = useState(false);
  const [subAvatarDraft, setSubAvatarDraft] = useState('');
  const [isSavingSubAvatar, setIsSavingSubAvatar] = useState(false);

  // Key Deletion Confirmation state
  const [keyToDelete, setKeyToDelete] = useState<any | null>(null);
  const [isDeletingKey, setIsDeletingKey] = useState(false);

  // Bulk Delete All Keys Confirmation state
  const [showDeleteAllKeysModal, setShowDeleteAllKeysModal] = useState(false);
  const [deleteAllKeysConfirmInput, setDeleteAllKeysConfirmInput] = useState('');
  const [isDeletingAllKeys, setIsDeletingAllKeys] = useState(false);

  // Security Confirmation (typed CONFIRM) for Admin/Sub-Admin Logout, User Session Logout, and Course Expire
  const [securityConfirmAction, setSecurityConfirmAction] = useState<{
    type: 'admin_logout' | 'logout_key' | 'expire_key';
    code?: string;
    studentName?: string;
    courseTitle?: string;
    isActiveSession?: boolean;
  } | null>(null);
  const [securityConfirmInput, setSecurityConfirmInput] = useState('');
  const [isExecutingSecurityAction, setIsExecutingSecurityAction] = useState(false);

  // Course Deletion Confirmation state inside Admin Dashboard
  const [courseToDeleteAdmin, setCourseToDeleteAdmin] = useState<Course | null>(null);
  const [adminDeleteConfirmText, setAdminDeleteConfirmText] = useState('');
  const [isAdminDeletingCourse, setIsAdminDeletingCourse] = useState(false);

  // Batch Select & Reorder Courses state
  const [isBatchModeCourses, setIsBatchModeCourses] = useState(false);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [showBatchDeleteModal, setShowBatchDeleteModal] = useState(false);
  const [batchDeleteConfirmText, setBatchDeleteConfirmText] = useState('');
  const [isBatchDeletingCourses, setIsBatchDeletingCourses] = useState(false);
  const [movingCourseId, setMovingCourseId] = useState<string | null>(null);
  const [isRestoringAiMasterClass, setIsRestoringAiMasterClass] = useState(false);

  // Synchronize selectedCourseIds with current courses
  useEffect(() => {
    if (selectedCourseIds.length > 0) {
      const validIds = new Set(courses.map(c => c.id));
      setSelectedCourseIds(prev => prev.filter(id => validIds.has(id)));
    }
  }, [courses]);

  const handleToggleSelectCourse = (courseId: string) => {
    setSelectedCourseIds(prev =>
      prev.includes(courseId) ? prev.filter(id => id !== courseId) : [...prev, courseId]
    );
  };

  const handleSelectAllCourses = () => {
    if (selectedCourseIds.length === courses.length) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(courses.map(c => c.id));
    }
  };

  const handleExecuteBatchDelete = async () => {
    if (selectedCourseIds.length === 0) return;
    if (batchDeleteConfirmText.trim().toUpperCase() !== 'DELETE') return;

    try {
      setIsBatchDeletingCourses(true);
      if (onBatchDeleteCourses) {
        await onBatchDeleteCourses(selectedCourseIds);
      } else {
        for (const cId of selectedCourseIds) {
          await onDeleteCourseClick(cId);
        }
      }
      setSelectedCourseIds([]);
      setShowBatchDeleteModal(false);
      setBatchDeleteConfirmText('');
      setIsBatchModeCourses(false);
    } catch (e) {
      console.error('Batch delete error:', e);
      showToast('कोर्षहरू मेटाउँदा त्रुटि भयो (Error deleting courses)', 'error');
    } finally {
      setIsBatchDeletingCourses(false);
    }
  };

  // Enforce role-based activeTab and assigned course scoping
  useEffect(() => {
    const allowedSubTabs = subAdminHasLive
      ? ['keys', 'courses', 'live', 'qr', 'ask']
      : ['keys', 'courses', 'qr', 'ask'];

    if (isSubAdmin) {
      if (initialTab && allowedSubTabs.includes(initialTab)) {
        setActiveTab(initialTab);
      } else if (!allowedSubTabs.includes(activeTab)) {
        setActiveTab('keys');
      }
      if (primaryAssignedCourseId) {
        setGenSelectedCourseId(prev => (prev && assignedCourseIds.includes(prev) ? prev : primaryAssignedCourseId));
        setSelectedPaymentScope(prev => (prev && assignedCourseIds.includes(prev) ? prev : primaryAssignedCourseId));
      }
    } else if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen, isSubAdmin, primaryAssignedCourseId, assignedCourseIdsKey, subAdminHasLive]);

  // Keys Tab states
  const [genSelectedCourseId, setGenSelectedCourseId] = useState(primaryAssignedCourseId || '');
  const [genSelectedDuration, setGenSelectedDuration] = useState<'1day' | '1month' | '1year'>('1year');
  const [genStudentName, setGenStudentName] = useState('');
  const [adminSearchKeyQuery, setAdminSearchKeyQuery] = useState('');
  const [isGeneratingKey, setIsGeneratingKey] = useState(false);

  // QR & Payment Tab states (supports 'global' for Main Admin, or specific assigned courseId)
  const [selectedPaymentScope, setSelectedPaymentScope] = useState<string>(isSubAdmin && primaryAssignedCourseId ? primaryAssignedCourseId : 'global');
  const effectiveGenCourseId = isSubAdmin
    ? (assignedCourseIds.includes(genSelectedCourseId) ? genSelectedCourseId : primaryAssignedCourseId)
    : genSelectedCourseId;
  const effectivePaymentScope = isSubAdmin
    ? (assignedCourseIds.includes(selectedPaymentScope) ? selectedPaymentScope : primaryAssignedCourseId)
    : selectedPaymentScope;
  const selectedPaymentCourse = courses.find((c) => c.id === effectivePaymentScope);
  const [qrEsewaId, setQrEsewaId] = useState(normalizeLegacyContactText(paymentConfig.esewaId || '9816689232'));
  const [qrAccountName, setQrAccountName] = useState(normalizeLegacyContactText(paymentConfig.accountName || 'Rajababu Mehta'));
  const [qrWhatsappNumber, setQrWhatsappNumber] = useState(normalizeLegacyContactText(paymentConfig.whatsappNumber || '9816689232'));
  const [qrWhatsappMessage, setQrWhatsappMessage] = useState('');
  const [qrBankName, setQrBankName] = useState(paymentConfig.bankName || 'Global IME / Nabil Bank');
  const [qrBankAccountNo, setQrBankAccountNo] = useState(paymentConfig.bankAccountNo || '');
  const [qrBankBranch, setQrBankBranch] = useState(paymentConfig.bankBranch || '');
  const [qrImageUrl, setQrImageUrl] = useState(paymentConfig.qrImageUrl || '');
  const [qrPaymentInstruction, setQrPaymentInstruction] = useState(
    paymentConfig.paymentInstruction || '📌 भुक्तानी निर्देशन: QR स्क्यान गरी वा eSewa ID मा रकम पठाएर स्क्रीनसट WhatsApp मा पठाउनुहोस्।'
  );
  const [isSavingQr, setIsSavingQr] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // FAQs Tab states
  const [localFaqs, setLocalFaqs] = useState<FAQItem[]>(faqs);
  const [editingFaqIndex, setEditingFaqIndex] = useState<number | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editAnswer, setEditAnswer] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [isSavingFaqs, setIsSavingFaqs] = useState(false);

  // Overall Settings & Institute Branding states
  const [siteTitle, setSiteTitle] = useState(siteSettings.siteTitle || 'TOP AI COURSE NEPAL 🇳🇵');
  const [siteTagline, setSiteTagline] = useState(siteSettings.siteTagline || "Nepal's #1 AI Video Editing & Learning Platform");
  const [instituteName, setInstituteName] = useState(siteSettings.instituteName || 'HAMROLMS');
  const [instituteLogoUrl, setInstituteLogoUrl] = useState(cleanLegacyLogoUrl(siteSettings.instituteLogoUrl));
  const [noticeBannerText, setNoticeBannerText] = useState(
    siteSettings.noticeBannerText || '🎉 New AI Tools Masterclasses Live! 50% Early Bird Discount.'
  );
  const [showNoticeBanner, setShowNoticeBanner] = useState(siteSettings.showNoticeBanner !== false);
  const [supportPhone, setSupportPhone] = useState(normalizeLegacyContactText(siteSettings.supportPhone || '9816689232'));
  const [supportEmail, setSupportEmail] = useState(siteSettings.supportEmail || 'support.hamrolms@gmail.com');
  const [apkDownloadUrl, setApkDownloadUrl] = useState(siteSettings.apkDownloadUrl || '');

  // Certificate Designer states (supports 'global' or courseId)
  const [selectedCertScope, setSelectedCertScope] = useState<string>('global');
  const [certCourseTitleOverride, setCertCourseTitleOverride] = useState('');
  const [certificateTitle, setCertificateTitle] = useState(siteSettings.certificateTitle || 'CERTIFICATE');
  const [certificateSubtitle, setCertificateSubtitle] = useState(siteSettings.certificateSubtitle || 'OF ACHIEVEMENT');
  const [certificateInstituteName, setCertificateInstituteName] = useState(siteSettings.certificateInstituteName || 'HAMROLMS');
  const [certificateLogoUrl, setCertificateLogoUrl] = useState(cleanLegacyLogoUrl(siteSettings.certificateLogoUrl));
  const [certificateDescription, setCertificateDescription] = useState(siteSettings.certificateDescription || '');
  const [certificateDirectorName, setCertificateDirectorName] = useState(siteSettings.certificateDirectorName || 'Director');
  const [certificateDirectorTitle, setCertificateDirectorTitle] = useState(siteSettings.certificateDirectorTitle || 'Program Director');
  const [certificateDirectorSignatureUrl, setCertificateDirectorSignatureUrl] = useState(siteSettings.certificateDirectorSignatureUrl || '');
  const [certificateCeoName, setCertificateCeoName] = useState(siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)');
  const [certificateCeoTitle, setCertificateCeoTitle] = useState(siteSettings.certificateCeoTitle || 'Founder & CEO');
  const [certificateCeoSignatureUrl, setCertificateCeoSignatureUrl] = useState(siteSettings.certificateCeoSignatureUrl || '');
  const [certificateTheme, setCertificateTheme] = useState<'blue' | 'cyber-purple' | 'emerald' | 'crimson' | 'gold'>((siteSettings.certificateTheme as any) || 'blue');
  const [certificateStampUrl, setCertificateStampUrl] = useState(siteSettings.certificateStampUrl || '');
  const [certificateSealText, setCertificateSealText] = useState(siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');

  const [isSavingSiteSettings, setIsSavingSiteSettings] = useState(false);
  const [isCleaningDbImages, setIsCleaningDbImages] = useState(false);

  // Load payment & WhatsApp fields for the active scope ('global' or specific courseId)
  const loadPaymentScopeFields = useCallback((scopeId: string) => {
    if (scopeId === 'global' && isMainAdmin) {
      setQrEsewaId(normalizeLegacyContactText(paymentConfig.esewaId || '9816689232'));
      setQrAccountName(normalizeLegacyContactText(paymentConfig.accountName || 'Rajababu Mehta'));
      setQrWhatsappNumber(normalizeLegacyContactText(paymentConfig.whatsappNumber || '9816689232'));
      setQrWhatsappMessage('');
      setQrBankName(paymentConfig.bankName || 'Global IME / Nabil Bank');
      setQrBankAccountNo(paymentConfig.bankAccountNo || '');
      setQrBankBranch(paymentConfig.bankBranch || '');
      setQrImageUrl(paymentConfig.qrImageUrl || '');
      setQrPaymentInstruction(
        paymentConfig.paymentInstruction || '📌 भुक्तानी निर्देशन: QR स्क्यान गरी वा eSewa ID मा रकम पठाएर स्क्रीनसट WhatsApp मा पठाउनुहोस्।'
      );
    } else {
      const targetId = isSubAdmin
        ? (assignedCourseIds.includes(scopeId) ? scopeId : primaryAssignedCourseId)
        : scopeId;
      const crs = courses.find((c) => c.id === targetId);
      const cp = crs?.paymentConfig;
      if (isSubAdmin) {
        setQrEsewaId('');
        setQrAccountName('');
        setQrWhatsappNumber(normalizeLegacyContactText(cp?.whatsappNumber ?? ''));
        setQrWhatsappMessage(normalizeLegacyContactText(crs?.message || (crs ? `I want to buy ${crs.title}` : '')));
        setQrBankName('');
        setQrBankAccountNo('');
        setQrBankBranch('');
        setQrImageUrl(cp?.qrImageUrl ?? '');
        setQrPaymentInstruction(normalizeLegacyContactText(cp?.paymentInstruction ?? ''));
      } else {
        setQrEsewaId(normalizeLegacyContactText(cp?.esewaId ?? ''));
        setQrAccountName(normalizeLegacyContactText(cp?.accountName ?? ''));
        setQrWhatsappNumber(normalizeLegacyContactText(cp?.whatsappNumber ?? ''));
        setQrWhatsappMessage(normalizeLegacyContactText(crs?.message || (crs ? `I want to buy ${crs.title}` : '')));
        setQrBankName(cp?.bankName ?? '');
        setQrBankAccountNo(cp?.bankAccountNo ?? '');
        setQrBankBranch(cp?.bankBranch ?? '');
        setQrImageUrl(cp?.qrImageUrl ?? '');
        setQrPaymentInstruction(
          normalizeLegacyContactText(cp?.paymentInstruction ?? '📌 भुक्तानी निर्देशन: QR स्क्यान गरी वा eSewa ID मा रकम पठाएर स्क्रीनसट WhatsApp मा पठाउनुहोस्।')
        );
      }
    }
  }, [isMainAdmin, isSubAdmin, primaryAssignedCourseId, assignedCourseIdsKey, courses, paymentConfig]);

  // Sync payment fields when props or selected scope changes
  useEffect(() => {
    loadPaymentScopeFields(effectivePaymentScope);
  }, [effectivePaymentScope, paymentConfig, courses, loadPaymentScopeFields]);

  useEffect(() => {
    setLocalFaqs(faqs);
  }, [faqs]);

  useEffect(() => {
    setSiteTitle(siteSettings.siteTitle || 'TOP AI COURSE NEPAL 🇳🇵');
    setSiteTagline(siteSettings.siteTagline || "Nepal's #1 AI Video Editing & Learning Platform");
    setInstituteName(siteSettings.instituteName || 'HAMROLMS');
    setInstituteLogoUrl(cleanLegacyLogoUrl(siteSettings.instituteLogoUrl));
    setNoticeBannerText(
      siteSettings.noticeBannerText || '🎉 New AI Tools Masterclasses Live! 50% Early Bird Discount.'
    );
    setShowNoticeBanner(siteSettings.showNoticeBanner !== false);
    setSupportPhone(normalizeLegacyContactText(siteSettings.supportPhone || '9816689232'));
    setSupportEmail(siteSettings.supportEmail || 'support.hamrolms@gmail.com');
    setCertificateTitle(siteSettings.certificateTitle || 'CERTIFICATE');
    setCertificateSubtitle(siteSettings.certificateSubtitle || 'OF ACHIEVEMENT');
    setCertificateInstituteName(siteSettings.certificateInstituteName || 'HAMROLMS');
    setCertificateLogoUrl(cleanLegacyLogoUrl(siteSettings.certificateLogoUrl));
    setCertificateDescription(siteSettings.certificateDescription || '');
    setCertificateDirectorName(siteSettings.certificateDirectorName || 'Director');
    setCertificateDirectorTitle(siteSettings.certificateDirectorTitle || 'Program Director');
    setCertificateDirectorSignatureUrl(siteSettings.certificateDirectorSignatureUrl || '');
    setCertificateCeoName(siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)');
    setCertificateCeoTitle(siteSettings.certificateCeoTitle || 'Founder & CEO');
    setCertificateCeoSignatureUrl(siteSettings.certificateCeoSignatureUrl || '');
    setCertificateTheme((siteSettings.certificateTheme as any) || 'blue');
    setCertificateStampUrl(siteSettings.certificateStampUrl || '');
    setCertificateSealText(siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');
    setApkDownloadUrl(siteSettings.apkDownloadUrl || '');
  }, [siteSettings]);

  // Render QR Canvas Preview dynamically in the QR Settings Tab
  useEffect(() => {
    if (activeTab === 'qr' && previewCanvasRef.current && !qrImageUrl) {
      const qrPayload = JSON.stringify({
        eSewa_id: qrEsewaId.trim() || '9816689232',
        name: qrAccountName.trim() || 'Rajababu Mehta'
      });
      QRCode.toCanvas(
        previewCanvasRef.current,
        qrPayload,
        {
          width: 170,
          margin: 1.5,
          color: {
            dark: '#1e1b4b',
            light: '#ffffff'
          }
        },
        (error) => {
          if (error) console.error('QR preview canvas error:', error);
        }
      );
    }
  }, [activeTab, qrEsewaId, qrAccountName, qrImageUrl]);

  if (!isOpen) return null;

  // Handle Save Payment QR Config (Global for Main Admin, or Per-Course for Main Admin / Sub-Admin)
  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveScope = effectivePaymentScope;

    if (isSubAdmin) {
      if (!qrImageUrl.trim()) {
        showToast('कृपया Blogger Payment QR URL राख्नुहोस्!', 'error');
        return;
      }
    } else if (!qrImageUrl.trim() && (!qrEsewaId.trim() || !qrAccountName.trim())) {
      showToast('Please enter a Blogger QR URL or eSewa ID and Account Name!', 'error');
      return;
    }

    const qrValidationError = validateExternalImageUrl(qrImageUrl, 'Payment QR URL');
    if (qrValidationError) {
      showToast(qrValidationError, 'error');
      return;
    }

    setIsSavingQr(true);
    try {
      if (effectiveScope === 'global' && isMainAdmin) {
        const updatedConfig: PaymentQrConfig = {
          esewaId: qrEsewaId.trim(),
          accountName: qrAccountName.trim(),
          whatsappNumber: qrWhatsappNumber.trim(),
          bankName: qrBankName.trim(),
          bankAccountNo: qrBankAccountNo.trim(),
          bankBranch: qrBankBranch.trim(),
          qrImageUrl: qrImageUrl.trim(),
          paymentInstruction: qrPaymentInstruction.trim(),
          updatedAt: Date.now()
        };
        await onSavePaymentConfig(updatedConfig);
        showToast('Global QR & Payment details saved successfully! 💳', 'success');
      } else {
        const targetCourse = courses.find((c) => c.id === effectiveScope);
        if (!targetCourse || !onSaveCourse) {
          showToast('Target course not found!', 'error');
          return;
        }
        const updatedCourse: Course = {
          ...targetCourse,
          message: qrWhatsappMessage.trim() || targetCourse.message || `I want to buy ${targetCourse.title}`,
          paymentConfig: isSubAdmin
            ? {
                esewaId: '',
                accountName: '',
                whatsappNumber: qrWhatsappNumber.trim(),
                bankName: '',
                bankAccountNo: '',
                bankBranch: '',
                qrImageUrl: qrImageUrl.trim(),
                paymentInstruction: qrPaymentInstruction.trim(),
                updatedAt: Date.now()
              }
            : {
                esewaId: qrEsewaId.trim(),
                accountName: qrAccountName.trim(),
                whatsappNumber: qrWhatsappNumber.trim(),
                bankName: qrBankName.trim(),
                bankAccountNo: qrBankAccountNo.trim(),
                bankBranch: qrBankBranch.trim(),
                qrImageUrl: qrImageUrl.trim(),
                paymentInstruction: qrPaymentInstruction.trim(),
                updatedAt: Date.now()
              }
        };
        await onSaveCourse(updatedCourse);
        showToast(`"${targetCourse.title}" को Payment र WhatsApp विवरण सुरक्षित भयो! 💳`, 'success');
      }
    } catch (err) {
      console.error('Error saving payment config:', err);
      showToast('Failed to save payment settings.', 'error');
    } finally {
      setIsSavingQr(false);
    }
  };

  // Reset per-course payment config back to Global Default (Main Admin only)
  const handleResetCoursePaymentToGlobal = async () => {
    if (!isMainAdmin || selectedPaymentScope === 'global') return;
    const targetCourse = courses.find((c) => c.id === selectedPaymentScope);
    if (!targetCourse || !onSaveCourse) return;
    setIsSavingQr(true);
    try {
      const updatedCourse: Course = {
        ...targetCourse,
        paymentConfig: undefined
      };
      await onSaveCourse(updatedCourse);
      loadPaymentScopeFields(selectedPaymentScope);
      showToast(`"${targetCourse.title}" अब Global Default Payment प्रयोग गर्नेछ!`, 'info');
    } catch (err) {
      showToast('Failed to reset course payment settings.', 'error');
    } finally {
      setIsSavingQr(false);
    }
  };

  // Handle Save FAQs
  const handleSaveFaqsToCloud = async () => {
    setIsSavingFaqs(true);
    try {
      await onSaveFaqs(localFaqs);
      showToast('FAQs saved and published live! ❓', 'success');
    } catch (err) {
      console.error('Error saving FAQs:', err);
      showToast('Failed to save FAQs to cloud.', 'error');
    } finally {
      setIsSavingFaqs(false);
    }
  };

  const handleAddNewFaq = () => {
    if (!newQuestion.trim() || !newAnswer.trim()) {
      showToast('Please enter both question and answer for FAQ!', 'error');
      return;
    }
    const updated = [
      ...localFaqs,
      {
        question: newQuestion.trim(),
        answer: newAnswer.trim()
      }
    ];
    setLocalFaqs(updated);
    setNewQuestion('');
    setNewAnswer('');
    showToast('New FAQ added to list. Click "Save FAQs to Cloud" to publish!', 'info');
  };

  const handleUpdateFaq = (index: number) => {
    if (!editQuestion.trim() || !editAnswer.trim()) {
      showToast('Question and answer cannot be empty!', 'error');
      return;
    }
    const updated = [...localFaqs];
    updated[index] = {
      question: editQuestion.trim(),
      answer: editAnswer.trim()
    };
    setLocalFaqs(updated);
    setEditingFaqIndex(null);
    showToast('FAQ updated! Click "Save FAQs to Cloud" to publish.', 'info');
  };

  const handleDeleteFaq = (index: number) => {
    const updated = localFaqs.filter((_, idx) => idx !== index);
    setLocalFaqs(updated);
    if (editingFaqIndex === index) {
      setEditingFaqIndex(null);
    }
    showToast('FAQ deleted. Click "Save FAQs to Cloud" to publish changes.', 'info');
  };

  const handleMoveFaq = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === localFaqs.length - 1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const updated = [...localFaqs];
    const item = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = item;
    setLocalFaqs(updated);
  };

  const handleResetFaqsToDefault = () => {
    setLocalFaqs(INITIAL_DEFAULT_FAQS);
    showToast('Reset FAQs to default. Click Save to publish.', 'info');
  };

  // Certificate Designer Scope Switching
  const handleSwitchCertScope = (scopeId: string) => {
    setSelectedCertScope(scopeId);
    if (scopeId === 'global') {
      setCertificateTitle(siteSettings.certificateTitle || 'CERTIFICATE');
      setCertificateSubtitle(siteSettings.certificateSubtitle || 'OF ACHIEVEMENT');
      setCertificateInstituteName(siteSettings.certificateInstituteName || 'HAMROLMS');
      setCertCourseTitleOverride('');
      setCertificateLogoUrl(siteSettings.certificateLogoUrl || '');
      setCertificateDescription(siteSettings.certificateDescription || '');
      setCertificateDirectorName(siteSettings.certificateDirectorName || 'Director');
      setCertificateDirectorTitle(siteSettings.certificateDirectorTitle || 'Program Director');
      setCertificateDirectorSignatureUrl(siteSettings.certificateDirectorSignatureUrl || '');
      setCertificateCeoName(siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)');
      setCertificateCeoTitle(siteSettings.certificateCeoTitle || 'Founder & CEO');
      setCertificateCeoSignatureUrl(siteSettings.certificateCeoSignatureUrl || '');
      setCertificateTheme((siteSettings.certificateTheme as any) || 'blue');
      setCertificateStampUrl(siteSettings.certificateStampUrl || '');
      setCertificateSealText(siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');
    } else {
      const crs = courses.find((c) => c.id === scopeId);
      if (crs) {
        setCertificateTitle(crs.certificateTitle || siteSettings.certificateTitle || 'CERTIFICATE');
        setCertificateSubtitle(crs.certificateSubtitle || siteSettings.certificateSubtitle || 'OF ACHIEVEMENT');
        setCertificateInstituteName(crs.certificateInstituteName || siteSettings.certificateInstituteName || 'HAMROLMS');
        setCertCourseTitleOverride(crs.certificateCourseTitle || crs.title || '');
        setCertificateLogoUrl(crs.certificateLogoUrl || siteSettings.certificateLogoUrl || '');
        setCertificateDescription(crs.certificateDescription || siteSettings.certificateDescription || '');
        setCertificateDirectorName(crs.certificateDirectorName || siteSettings.certificateDirectorName || 'Director');
        setCertificateDirectorTitle(crs.certificateDirectorTitle || siteSettings.certificateDirectorTitle || 'Program Director');
        setCertificateDirectorSignatureUrl(crs.certificateDirectorSignatureUrl || siteSettings.certificateDirectorSignatureUrl || '');
        setCertificateCeoName(crs.certificateCeoName || siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)');
        setCertificateCeoTitle(crs.certificateCeoTitle || siteSettings.certificateCeoTitle || 'Founder & CEO');
        setCertificateCeoSignatureUrl(crs.certificateCeoSignatureUrl || siteSettings.certificateCeoSignatureUrl || '');
        setCertificateTheme((crs.certificateTheme as any) || (siteSettings.certificateTheme as any) || 'blue');
        setCertificateStampUrl(crs.certificateStampUrl || siteSettings.certificateStampUrl || '');
        setCertificateSealText(crs.certificateSealText || siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');
      }
    }
  };

  // Handle Save Certificate (Global or Per-Course)
  const handleSaveCertificateSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const certChecks: Array<[string, string]> = [
      [certificateLogoUrl, 'Certificate Logo URL'],
      [certificateDirectorSignatureUrl, 'Director Signature URL'],
      [certificateCeoSignatureUrl, 'CEO Signature URL'],
      [certificateStampUrl, 'Official Stamp URL'],
    ];
    for (const [val, label] of certChecks) {
      const errMsg = validateExternalImageUrl(val, label);
      if (errMsg) {
        showToast(errMsg, 'error');
        return;
      }
    }
    setIsSavingSiteSettings(true);
    try {
      if (selectedCertScope === 'global') {
        const updatedSettings: SiteSettingsConfig = {
          ...siteSettings,
          certificateTitle: certificateTitle.trim() || 'CERTIFICATE',
          certificateSubtitle: certificateSubtitle.trim() || 'OF ACHIEVEMENT',
          certificateInstituteName: certificateInstituteName.trim() || 'HAMROLMS',
          certificateLogoUrl: certificateLogoUrl.trim(),
          certificateDescription: certificateDescription.trim(),
          certificateDirectorName: certificateDirectorName.trim() || 'Director',
          certificateDirectorTitle: certificateDirectorTitle.trim() || 'Program Director',
          certificateDirectorSignatureUrl: certificateDirectorSignatureUrl.trim(),
          certificateCeoName: certificateCeoName.trim() || 'Founder/CEO (HamroLms)',
          certificateCeoTitle: certificateCeoTitle.trim() || 'Founder & CEO',
          certificateCeoSignatureUrl: certificateCeoSignatureUrl.trim(),
          certificateTheme,
          certificateStampUrl: certificateStampUrl.trim(),
          certificateSealText: certificateSealText.trim() || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS',
          updatedAt: Date.now()
        };
        await onSaveSiteSettings(updatedSettings);
        showToast('Global Certificate Template saved successfully! 📜🎉', 'success');
      } else {
        const targetCourse = courses.find((c) => c.id === selectedCertScope);
        if (!targetCourse || !onSaveCourse) {
          showToast('Target course not found. Please select a valid course.', 'error');
          return;
        }
        const updatedCourse: Course = {
          ...targetCourse,
          certificateTitle: certificateTitle.trim() || undefined,
          certificateSubtitle: certificateSubtitle.trim() || undefined,
          certificateCourseTitle: certCourseTitleOverride.trim() || undefined,
          certificateInstituteName: certificateInstituteName.trim() || undefined,
          certificateLogoUrl: certificateLogoUrl.trim(),
          certificateDescription: certificateDescription.trim() || undefined,
          certificateDirectorName: certificateDirectorName.trim() || undefined,
          certificateDirectorTitle: certificateDirectorTitle.trim() || undefined,
          certificateDirectorSignatureUrl: certificateDirectorSignatureUrl.trim(),
          certificateCeoName: certificateCeoName.trim() || undefined,
          certificateCeoTitle: certificateCeoTitle.trim() || undefined,
          certificateCeoSignatureUrl: certificateCeoSignatureUrl.trim(),
          certificateTheme: certificateTheme || undefined,
          certificateStampUrl: certificateStampUrl.trim(),
          certificateSealText: certificateSealText.trim() || undefined
        };
        await onSaveCourse(updatedCourse);
        showToast(`Certificate settings saved for "${targetCourse.title}"! 📜🎉`, 'success');
      }
    } catch (err) {
      console.error('Error saving certificate settings:', err);
      let friendlyMsg = 'Failed to save certificate settings.';
      if (err instanceof Error && err.message) {
        if (err.message.startsWith('{')) {
          try {
            const parsed = JSON.parse(err.message);
            if (parsed?.error) friendlyMsg = parsed.error;
          } catch {}
        } else {
          friendlyMsg = err.message;
        }
      }
      if (/1048576|maximum size|exceeds/i.test(friendlyMsg)) {
        friendlyMsg = '⚠️ Image data exceeds Firebase 1MB limit. Please re-upload or use smaller images.';
      }
      showToast(friendlyMsg, 'error');
    } finally {
      setIsSavingSiteSettings(false);
    }
  };

  // Handle Reset Course-Level Certificate to Global Defaults
  const handleResetCourseCertificateToGlobal = async () => {
    if (selectedCertScope === 'global') return;
    const targetCourse = courses.find((c) => c.id === selectedCertScope);
    if (!targetCourse || !onSaveCourse) return;

    try {
      setIsSavingSiteSettings(true);
      const resetCourse: Course = {
        ...targetCourse,
        certificateTitle: undefined,
        certificateSubtitle: undefined,
        certificateCourseTitle: undefined,
        certificateInstituteName: undefined,
        certificateLogoUrl: '',
        certificateDescription: undefined,
        certificateDirectorName: undefined,
        certificateDirectorTitle: undefined,
        certificateDirectorSignatureUrl: '',
        certificateCeoName: undefined,
        certificateCeoTitle: undefined,
        certificateCeoSignatureUrl: '',
        certificateTheme: undefined,
        certificateStampUrl: '',
        certificateSealText: undefined
      };
      await onSaveCourse(resetCourse);

      // Reload global defaults into form
      setCertificateTitle(siteSettings.certificateTitle || 'CERTIFICATE');
      setCertificateSubtitle(siteSettings.certificateSubtitle || 'OF ACHIEVEMENT');
      setCertificateInstituteName(siteSettings.certificateInstituteName || 'HAMROLMS');
      setCertCourseTitleOverride(targetCourse.title);
      setCertificateLogoUrl(siteSettings.certificateLogoUrl || '');
      setCertificateDescription(siteSettings.certificateDescription || '');
      setCertificateDirectorName(siteSettings.certificateDirectorName || 'Director');
      setCertificateDirectorTitle(siteSettings.certificateDirectorTitle || 'Program Director');
      setCertificateDirectorSignatureUrl(siteSettings.certificateDirectorSignatureUrl || '');
      setCertificateCeoName(siteSettings.certificateCeoName || 'Founder/CEO (HamroLms)');
      setCertificateCeoTitle(siteSettings.certificateCeoTitle || 'Founder & CEO');
      setCertificateCeoSignatureUrl(siteSettings.certificateCeoSignatureUrl || '');
      setCertificateTheme((siteSettings.certificateTheme as any) || 'blue');
      setCertificateStampUrl(siteSettings.certificateStampUrl || '');
      setCertificateSealText(siteSettings.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');
      showToast(`"${targetCourse.title}" is now inheriting Global Certificate defaults!`, 'info');
    } catch (e) {
      showToast('Failed to reset course certificate.', 'error');
    } finally {
      setIsSavingSiteSettings(false);
    }
  };

  // Handle Save Overall Site Settings & Branding
  const handleSaveOverallSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const siteChecks: Array<[string, string]> = [
      [instituteLogoUrl, 'Institute Logo URL'],
      [certificateLogoUrl, 'Certificate Logo URL'],
      [certificateDirectorSignatureUrl, 'Director Signature URL'],
      [certificateCeoSignatureUrl, 'CEO Signature URL'],
      [certificateStampUrl, 'Official Stamp URL'],
    ];
    for (const [val, label] of siteChecks) {
      const errMsg = validateExternalImageUrl(val, label);
      if (errMsg) {
        showToast(errMsg, 'error');
        return;
      }
    }
    setIsSavingSiteSettings(true);
    try {
      const updatedSettings: SiteSettingsConfig = {
        siteTitle: siteTitle.trim(),
        siteTagline: siteTagline.trim(),
        instituteName: instituteName.trim(),
        instituteLogoUrl: instituteLogoUrl.trim(),
        noticeBannerText: noticeBannerText.trim(),
        showNoticeBanner,
        supportPhone: supportPhone.trim(),
        supportEmail: supportEmail.trim(),
        certificateTitle: certificateTitle.trim(),
        certificateSubtitle: certificateSubtitle.trim(),
        certificateInstituteName: certificateInstituteName.trim(),
        certificateLogoUrl: certificateLogoUrl.trim(),
        certificateDescription: certificateDescription.trim(),
        certificateDirectorName: certificateDirectorName.trim(),
        certificateDirectorTitle: certificateDirectorTitle.trim(),
        certificateDirectorSignatureUrl: certificateDirectorSignatureUrl.trim(),
        certificateCeoName: certificateCeoName.trim(),
        certificateCeoTitle: certificateCeoTitle.trim(),
        certificateCeoSignatureUrl: certificateCeoSignatureUrl.trim(),
        certificateTheme,
        certificateStampUrl: certificateStampUrl.trim(),
        certificateSealText: certificateSealText.trim(),
        apkDownloadUrl: apkDownloadUrl.trim(),
        updatedAt: Date.now()
      };
      await onSaveSiteSettings(updatedSettings);
      showToast('Branding, Certificate Design & Site settings updated live! ⚙️', 'success');
    } catch (err) {
      console.error('Error saving overall site settings:', err);
      let friendlyMsg = 'Failed to save site settings.';
      if (err instanceof Error && err.message) {
        if (err.message.startsWith('{')) {
          try {
            const parsed = JSON.parse(err.message);
            if (parsed?.error) friendlyMsg = parsed.error;
          } catch {}
        } else {
          friendlyMsg = err.message;
        }
      }
      if (/1048576|maximum size|exceeds/i.test(friendlyMsg)) {
        friendlyMsg = '⚠️ Image data exceeds Firebase 1MB limit. Please re-upload or use smaller images.';
      }
      showToast(friendlyMsg, 'error');
    } finally {
      setIsSavingSiteSettings(false);
    }
  };

  const handleSaveSubAdminAvatarUrl = async () => {
    if (!onUpdateSubAdminAvatar || !subAdminSession) return;
    const trimmed = subAvatarDraft.trim();
    const errMsg = validateExternalImageUrl(trimmed, 'Profile Image URL');
    if (errMsg) {
      showToast(errMsg, 'error');
      return;
    }
    setIsSavingSubAvatar(true);
    try {
      await onUpdateSubAdminAvatar(subAdminSession, sanitizeImageUrlForFirestore(trimmed));
      setShowSubAvatarEditor(false);
    } catch (err: any) {
      showToast(err?.message || 'फोटो URL अपडेट गर्न सकिएन', 'error');
    } finally {
      setIsSavingSubAvatar(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
      />

      {/* Main Admin Modal Window */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 15 }}
        transition={{ duration: 0.2 }}
        className="bg-black max-w-5xl w-full rounded-3xl p-4 sm:p-6 md:p-8 shadow-2xl relative z-10 max-h-[92vh] flex flex-col border border-zinc-800 overflow-hidden text-zinc-200"
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800 shrink-0 gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            {isMainAdmin ? (
              <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-zinc-700 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
                <img
                  src={cleanLegacyLogoUrl(siteSettings.instituteLogoUrl)}
                  alt={siteSettings.instituteName || 'HamroLms'}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.src.includes('/logo.png')) img.src = '/logo.png';
                  }}
                />
              </div>
            ) : (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!onUpdateSubAdminAvatar || !subAdminSession) return;
                    const currentUrl = subAdminSession.avatarUrl || '';
                    setSubAvatarDraft(isDataImageUrl(currentUrl) ? '' : currentUrl);
                    setShowSubAvatarEditor((v) => !v);
                  }}
                  className="relative w-11 h-11 rounded-2xl bg-purple-600/30 border border-purple-500/40 overflow-hidden text-white flex items-center justify-center font-black text-base shadow-md cursor-pointer group/subhead"
                  title="Blogger लोगो / फोटो URL परिवर्तन गर्नुहोस्"
                >
                  {subAdminSession?.avatarUrl ? (
                    <img
                      src={subAdminSession.avatarUrl}
                      alt={subAdminSession.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{(subAdminSession?.name || 'S').charAt(0).toUpperCase()}</span>
                  )}
                  {onUpdateSubAdminAvatar && subAdminSession && (
                    <div className="absolute inset-0 bg-black/55 opacity-0 group-hover/subhead:opacity-100 transition flex items-center justify-center">
                      <Camera className="w-4 h-4 text-white" />
                    </div>
                  )}
                </button>
                {showSubAvatarEditor && (
                  <div className="absolute left-0 top-13 z-50 w-72 sm:w-80 bg-zinc-950 border border-zinc-700 rounded-2xl p-3 shadow-2xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-white">Profile Blogger Image URL</span>
                      <button
                        type="button"
                        onClick={() => setShowSubAvatarEditor(false)}
                        className="text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="url"
                      value={subAvatarDraft}
                      onChange={(e) => setSubAvatarDraft(e.target.value)}
                      placeholder={BLOGGER_URL_PLACEHOLDER}
                      className="w-full bg-zinc-900 border border-zinc-700 focus:border-purple-500 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-hidden"
                    />
                    <p className="text-[10px] text-zinc-400">
                      Blogger मा अपलोड गरेर image URL मात्र पेस्ट गर्नुहोस्।
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingSubAvatar}
                        onClick={handleSaveSubAdminAvatarUrl}
                        className="flex-1 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold py-1.5 rounded-lg cursor-pointer transition"
                      >
                        {isSavingSubAvatar ? 'Saving...' : 'Save URL'}
                      </button>
                      {(subAdminSession?.avatarUrl || subAvatarDraft) && (
                        <button
                          type="button"
                          disabled={isSavingSubAvatar}
                          onClick={async () => {
                            if (!onUpdateSubAdminAvatar || !subAdminSession) return;
                            setIsSavingSubAvatar(true);
                            try {
                              await onUpdateSubAdminAvatar(subAdminSession, '');
                              setSubAvatarDraft('');
                              setShowSubAvatarEditor(false);
                            } finally {
                              setIsSavingSubAvatar(false);
                            }
                          }}
                          className="bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800 text-xs font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {isMainAdmin ? 'Admin Master Control' : 'Sub-Admin Course Control'}
                </h3>
                <span className="bg-emerald-950/80 text-emerald-400 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border border-emerald-500/40">
                  Live Cloud Sync
                </span>
                {isSubAdmin && subAdminSession && (
                  <span className="bg-purple-950/80 text-purple-300 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border border-purple-500/40">
                    {subAdminSession.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-medium mt-0.5">
                {isMainAdmin
                  ? 'Manage all courses, Sub-Admin codes, student activation keys, payments, FAQs, and global settings.'
                  : hasMultipleAssignedCourses
                  ? `तोकिएका ${visibleCourses.length} कोर्षहरू — Course Details, Payment/WhatsApp & Student Codes व्यवस्थापन गर्नुहोस्।`
                  : `तोकिएको कोर्ष मात्र: "${assignedCourse?.title || subAdminSession?.courseTitle || 'Assigned Course'}" — Course Details, Payment/WhatsApp & Student Codes.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {onLogoutAdminSession && (
              <button
                type="button"
                onClick={() => {
                  setSecurityConfirmInput('');
                  setSecurityConfirmAction({ type: 'admin_logout' });
                }}
                className="px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-500/30 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                title={isMainAdmin ? 'Logout Main Admin' : 'Logout Sub-Admin'}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            )}
            <button 
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 flex items-center justify-center transition cursor-pointer shrink-0"
              title="Close Admin Panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation Menu */}
        <div className="flex items-center gap-1.5 pt-3 pb-2 overflow-x-auto border-b border-zinc-800 shrink-0 scrollbar-none">
          <button
            onClick={() => setActiveTab('keys')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'keys'
                ? 'bg-blue-600 text-white shadow-md font-bold'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            {isMainAdmin ? `Activation Keys (${scopedActivationKeys.length})` : `🔑 Student Course Codes (${scopedActivationKeys.length})`}
          </button>

          {isMainAdmin && (
            <button
              onClick={() => setActiveTab('subadmins')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'subadmins'
                  ? 'bg-purple-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-purple-300" />
              🛡️ Sub-Admins ({subAdmins.length})
            </button>
          )}

          <button
            onClick={() => setActiveTab('qr')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'qr'
                ? 'bg-blue-600 text-white shadow-md font-bold'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
            }`}
          >
            <QrIcon className="w-3.5 h-3.5" />
            {isMainAdmin ? '💳 QR & Payment Details' : '💳 Course Payment & WhatsApp'}
          </button>

          {isMainAdmin && (
            <button
              onClick={() => setActiveTab('faqs')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'faqs'
                  ? 'bg-blue-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              ❓ FAQs Section ({localFaqs.length})
            </button>
          )}

          {isMainAdmin && (
            <button
              onClick={() => setActiveTab('overall')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'overall'
                  ? 'bg-blue-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              🏛️ Institute Branding & Site
            </button>
          )}

          {isMainAdmin && (
            <button
              onClick={() => setActiveTab('certificate')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'certificate'
                  ? 'bg-blue-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              📜 Certificate Designer & Signatures
            </button>
          )}

          <button
            onClick={() => setActiveTab('courses')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'courses'
                ? 'bg-blue-600 text-white shadow-md font-bold'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {isMainAdmin
              ? `📚 Course Catalog (${visibleCourses.length})`
              : hasMultipleAssignedCourses
              ? `📚 My Courses (${visibleCourses.length})`
              : '📚 My Course Details'}
          </button>

          {canAccessLiveTab && (
            <button
              onClick={() => setActiveTab('live')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'live'
                  ? 'bg-rose-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <Video className="w-3.5 h-3.5 text-rose-400" />
              🎥 Live Sessions ({(isMainAdmin ? liveSessions : liveSessions.filter(s => assignedCourseIds.includes(s.courseId))).length})
            </button>
          )}

          {isMainAdmin && (
            <button
              onClick={() => setActiveTab('notifications')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'notifications'
                  ? 'bg-blue-600 text-white shadow-md font-bold'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
              }`}
            >
              <Bell className="w-3.5 h-3.5 text-purple-400" />
              📢 Push Notifications ({notifications?.length || 0})
            </button>
          )}

          <button
            onClick={() => setActiveTab('ask')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer relative ${
              activeTab === 'ask'
                ? 'bg-blue-600 text-white shadow-md font-bold'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
            {isMainAdmin ? '💬 Ask (Sub-Admin Chats)' : '💬 Ask (Students & Admin)'}
            {adminUnreadAskCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center ring-2 ring-zinc-900 absolute -top-1.5 -right-1.5 shadow-sm animate-pulse" title="New unread messages">
                {adminUnreadAskCount > 99 ? '99+' : adminUnreadAskCount}
              </span>
            )}
          </button>
        </div>

        {/* Tab Body Scrollable Container */}
        <div className="grow overflow-y-auto py-4 space-y-6 text-left pr-1">

          {/* ========================================================================= */}
          {/* TAB 1: ACTIVATION KEYS & DEVICE SESSIONS */}
          {/* ========================================================================= */}
          {activeTab === 'keys' && (
            <div className="space-y-6">
              <div className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-800 font-semibold leading-relaxed flex items-start gap-3">
                <span className="text-base select-none">{isMainAdmin ? '✅' : '🛡️'}</span>
                <div>
                  <strong className="font-black text-emerald-900">
                    {isMainAdmin
                      ? 'Admin Mode Activated (offline-first & auto-synced)'
                      : hasMultipleAssignedCourses
                      ? `Sub-Admin Course Codes — ${visibleCourses.length} Assigned Courses`
                      : `Sub-Admin Course Codes — "${assignedCourse?.title || subAdminSession?.courseTitle || 'Assigned Course'}"`}
                  </strong>
                  <p className="mt-0.5">
                    {isMainAdmin
                      ? 'Generate unreleased secret activation codes to unlock dynamic courses. Share generated keys with students to enable high-speed learning.'
                      : hasMultipleAssignedCourses
                      ? 'तपाईंले मेन एडमिनले तोकेका सबै कोर्षहरूको Student Course Code यहाँबाट छानेर बनाउन र व्यवस्थापन गर्न सक्नुहुन्छ।'
                      : 'तपाईंले केवल मेन एडमिनले तोकेको यही एउटा कोर्षको मात्र Student Course Code बनाउन र व्यवस्थापन गर्न सक्नुहुन्छ।'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Generator tool */}
                <div className="lg:col-span-5 bg-slate-50 p-5 rounded-2xl border border-slate-200/80 self-start space-y-4">
                  <h4 className="text-xs font-black uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                    ✨ Generate New Secret Key
                  </h4>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Student Name (विद्यार्थीको पुरा नाम) *
                    </label>
                    <input 
                      type="text"
                      value={genStudentName}
                      onChange={(e) => setGenStudentName(e.target.value)}
                      placeholder="उदाहरण: Ramesh Sharma"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      {isMainAdmin
                        ? 'Select Course Catalog *'
                        : hasMultipleAssignedCourses
                        ? 'Select Assigned Course *'
                        : 'Assigned Course (Locked) *'}
                    </label>
                    {isSubAdmin && !hasMultipleAssignedCourses ? (
                      <div className="w-full bg-purple-50 border border-purple-200 rounded-xl px-3.5 py-2.5 text-xs font-black text-purple-900 flex items-center justify-between gap-2">
                        <span className="truncate">🔒 {assignedCourse?.title || subAdminSession?.courseTitle || primaryAssignedCourseId}</span>
                        <span className="text-[9px] bg-purple-200 text-purple-800 px-2 py-0.5 rounded-md uppercase shrink-0">Only This Course</span>
                      </div>
                    ) : (
                      <select 
                        value={effectiveGenCourseId}
                        onChange={(e) => setGenSelectedCourseId(e.target.value)}
                        className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-700"
                      >
                        {isMainAdmin && <option value="">-- Choose Course --</option>}
                        {visibleCourses.map(course => (
                          <option key={course.id} value={course.id}>{course.title}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Key Subscription Duration
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setGenSelectedDuration('1day')}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ${
                          genSelectedDuration === '1day' 
                            ? 'bg-purple-600 border-purple-600 text-white shadow-xs' 
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        24h Test
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenSelectedDuration('1month')}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ${
                          genSelectedDuration === '1month' 
                            ? 'bg-purple-600 border-purple-600 text-white shadow-xs' 
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        1 Month
                      </button>
                      <button
                        type="button"
                        onClick={() => setGenSelectedDuration('1year')}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer text-center ${
                          genSelectedDuration === '1year' 
                            ? 'bg-purple-600 border-purple-600 text-white shadow-xs' 
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        1 Year
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <button
                      disabled={isGeneratingKey}
                      onClick={async () => {
                        setIsGeneratingKey(true);
                        await onGenerateKey(effectiveGenCourseId, true, genStudentName, genSelectedDuration);
                        setGenStudentName('');
                        setIsGeneratingKey(false);
                      }}
                      className="w-full bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-3.5 rounded-xl text-xs shadow-md transition tracking-wider uppercase cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      ⚡ Auto-Generate & Copy To Clipboard
                    </button>

                    <button
                      disabled={isGeneratingKey}
                      onClick={async () => {
                        setIsGeneratingKey(true);
                        await onGenerateKey(effectiveGenCourseId, false, genStudentName, genSelectedDuration);
                        setGenStudentName('');
                        setIsGeneratingKey(false);
                      }}
                      className="w-full bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-extrabold py-2.5 rounded-xl text-xs transition tracking-wider uppercase cursor-pointer text-center disabled:opacity-50"
                    >
                      Generate Code Only
                    </button>
                  </div>
                </div>

                {/* Registry table */}
                <div className="lg:col-span-7 flex flex-col">
                  <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                    <h4 className="text-xs font-black uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                      📋 Active Licenses & Status ({scopedActivationKeys?.length || 0})
                    </h4>
                    <div className="flex items-center gap-2">
                      {isMainAdmin && (scopedActivationKeys?.length || 0) > 0 && onDeleteAllKeys && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteAllKeysConfirmInput('');
                            setShowDeleteAllKeysModal(true);
                          }}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition shadow-2xs"
                          title="Delete all old student course codes permanently"
                        >
                          <Trash2 className="w-3 h-3 text-rose-600" />
                          <span>Delete All ({scopedActivationKeys?.length || 0})</span>
                        </button>
                      )}
                      <button
                        onClick={onRefreshKeys}
                        className="text-purple-600 hover:text-purple-800 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isAdminLoadingKeys ? 'animate-spin' : ''}`} /> Refresh
                      </button>
                    </div>
                  </div>

                  <div className="mb-3">
                    <input 
                      type="text"
                      placeholder="Search by code, course title, or student name..."
                      value={adminSearchKeyQuery}
                      onChange={(e) => setAdminSearchKeyQuery(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-medium text-slate-700"
                    />
                  </div>

                  <div className="overflow-y-auto max-h-[380px] space-y-2.5 pr-1">
                    {scopedActivationKeys
                      .filter(k => {
                        if (!adminSearchKeyQuery) return true;
                        const q = adminSearchKeyQuery.toLowerCase();
                        return (
                          (k.code || k.id || '').toLowerCase().includes(q) ||
                          (k.courseTitle || '').toLowerCase().includes(q) ||
                          (k.studentName || '').toLowerCase().includes(q) ||
                          (k.claimedByEmail || '').toLowerCase().includes(q)
                        );
                      })
                      .map((key) => {
                        const durationMs = key.duration === '1day' ? 24 * 3600000 : key.duration === '1month' ? 30 * 86400000 : 365 * 86400000;
                        const keyExpiresAt = key.expiresAt || (key.claimedAt ? key.claimedAt + durationMs : 0);
                        const isKeyExpired = key.status === 'expired' || (keyExpiresAt > 0 && Date.now() > keyExpiresAt);

                        return (
                        <div 
                          key={key.code || key.id}
                          className={`border rounded-xl p-3 shadow-xs flex items-start justify-between gap-3 transition ${
                            isKeyExpired 
                              ? 'bg-rose-50/40 border-rose-200' 
                              : 'bg-white border-slate-200/80 hover:border-purple-300'
                          }`}
                        >
                          <div className="space-y-1.5 grow overflow-hidden">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                                {key.code || key.id}
                              </span>
                              <button
                                onClick={async () => {
                                  await navigator.clipboard.writeText(key.code || key.id);
                                  showToast(`Copied ${key.code || key.id}! 📋`, 'info');
                                }}
                                className="text-purple-600 hover:text-purple-800 transition text-[10px] font-bold cursor-pointer"
                              >
                                📋 Copy
                              </button>
                              <span className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase ${
                                isKeyExpired
                                  ? 'bg-rose-500/15 text-rose-600 border border-rose-500/30 font-black'
                                  : key.status === 'unused' 
                                    ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30' 
                                    : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              }`}>
                                {isKeyExpired ? 'EXPIRED' : key.status}
                              </span>
                              <span className="text-[9px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded font-bold">
                                {key.duration === '1day' ? '24 Hours' : key.duration === '1month' ? '30 Days' : '1 Year'}
                              </span>
                              {key.createdByRole === 'sub_admin' && (
                                <span className="text-[9px] text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded font-black border border-purple-200">
                                  🛡️ Sub-Admin: {key.createdByName || key.createdBySubAdminCode}
                                </span>
                              )}
                            </div>

                            <p className="text-[11px] font-black text-slate-800 truncate">
                              📚 {key.courseTitle || 'All Courses'}
                            </p>

                            <div className="bg-slate-50 border border-slate-100 rounded-lg p-2 space-y-1 text-[10px] font-bold text-slate-600">
                              <p className="flex items-center gap-1.5 text-purple-900 font-extrabold">
                                👤 Student Name: <span className="text-slate-900">{key.studentName || key.claimedByEmail || 'Not Assigned'}</span>
                              </p>
                              <div className="flex items-center justify-between text-[9px] text-slate-400 pt-1 border-t border-slate-100/80 flex-wrap gap-2">
                                <span>Created: {key.createdAt ? new Date(key.createdAt).toLocaleDateString() : 'N/A'}</span>
                                <span>Claimed: {key.status === 'used' && key.claimedAt ? new Date(key.claimedAt).toLocaleDateString() : 'Unclaimed'}</span>
                                <span>
                                  Expiry: {keyExpiresAt ? (isKeyExpired ? <span className="text-rose-600 font-black">Expired ({new Date(keyExpiresAt).toLocaleDateString()})</span> : new Date(keyExpiresAt).toLocaleDateString()) : 'N/A'}
                                </span>
                                <span>
                                  Session: {key.activeDeviceId ? (
                                    <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-black text-[8px] uppercase">🟢 Active</span>
                                  ) : (
                                    <span className="text-slate-500 bg-slate-200/60 px-1.5 py-0.5 rounded font-black text-[8px] uppercase">⚪ Idle</span>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5 shrink-0 items-end">
                            {/* Expire Key Immediately Button */}
                            {onExpireKey && key.status === 'used' && !isKeyExpired && (
                              <button
                                type="button"
                                onClick={() => {
                                  const code = key.code || key.id;
                                  setSecurityConfirmInput('');
                                  setSecurityConfirmAction({
                                    type: 'expire_key',
                                    code,
                                    studentName: key.studentName || key.claimedByEmail || 'Unclaimed',
                                    courseTitle: key.courseTitle || 'All Courses',
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition shrink-0 cursor-pointer flex items-center gap-1 border bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                                title="Expire this course key immediately"
                              >
                                <Clock className="w-3 h-3 text-rose-600" />
                                <span>Expire Now</span>
                              </button>
                            )}

                            {/* Logout User Session Button */}
                            <button
                              type="button"
                              onClick={() => {
                                const code = key.code || key.id;
                                setSecurityConfirmInput('');
                                setSecurityConfirmAction({
                                  type: 'logout_key',
                                  code,
                                  studentName: key.studentName || key.claimedByEmail || 'Unclaimed',
                                  courseTitle: key.courseTitle || 'All Courses',
                                  isActiveSession: Boolean(key.activeDeviceId),
                                });
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition shrink-0 cursor-pointer flex items-center gap-1 border ${
                                key.activeDeviceId 
                                  ? 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100 hover:border-amber-400 shadow-2xs' 
                                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                              }`}
                              title={key.activeDeviceId ? "Logout this student's active device session" : "Revoke session for this code"}
                            >
                              <LogOut className="w-3 h-3 text-amber-600" />
                              <span>{key.activeDeviceId ? 'Logout User' : 'Reset Session'}</span>
                            </button>

                            {/* Delete Permanently Button */}
                            <button
                              type="button"
                              onClick={() => setKeyToDelete(key)}
                              className="text-slate-500 hover:text-rose-600 px-2.5 py-1.5 rounded-xl hover:bg-rose-50 transition shrink-0 cursor-pointer flex items-center gap-1 border border-slate-200 hover:border-rose-200"
                              title="Permanently remove / delete user course code from database"
                            >
                              <Trash2 className="w-3 h-3 text-rose-500" />
                              <span className="text-[10px] font-black uppercase text-rose-600">Delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {hasMoreKeys && onLoadMoreKeys && (
                      <div className="pt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={onLoadMoreKeys}
                          disabled={isLoadingMoreKeys}
                          className="px-4 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-black transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMoreKeys ? 'animate-spin' : ''}`} />
                          <span>{isLoadingMoreKeys ? 'Loading More Keys...' : 'Load More Keys'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Emergency Session Reset (Main Admin Only) */}
              {isMainAdmin && (
                <div className="bg-gradient-to-r from-rose-950 via-slate-900 to-red-950 rounded-2xl p-5 border border-rose-500/30 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center font-black text-xs border border-rose-500/40 shrink-0">
                        🚨
                      </span>
                      <h4 className="text-sm font-black text-white">
                        Logout All User Devices (सबै डिभाइस सेसन लगआउट)
                      </h4>
                    </div>
                    <p className="text-xs text-rose-200/80 font-medium">
                      वेबसाइटमा समस्या आउँदा वा नयाँ अपडेट पछि सबै युजर/विद्यार्थीहरुका Active Devices र Sessions एकैपटक स्वतः लगआउट गराउनुहोस्।
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenLogoutConfirm}
                    className="bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black px-5 py-3 rounded-xl text-xs uppercase tracking-wider transition shadow-lg cursor-pointer shrink-0 active:scale-95 border border-rose-400/30 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    Logout All User Devices 🚀
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 1B: SUB-ADMIN ACCOUNTS & COURSE ACCESS (MAIN ADMIN ONLY) */}
          {/* ========================================================================= */}
          {isMainAdmin && activeTab === 'subadmins' && onCreateSubAdmin && onToggleSubAdminStatus && onUpdateSubAdminCourse && onDeleteSubAdmin && (
            <AdminSubAdminsTab
              courses={courses}
              subAdmins={subAdmins.filter((s): s is SubAdminAccount => 'code' in s)}
              allActivationKeys={allActivationKeys}
              onCreateSubAdmin={(name, courseIds, customCode, avatarUrl) =>
                onCreateSubAdmin(name, Array.isArray(courseIds) ? courseIds[0] || '' : String(courseIds || ''), customCode, avatarUrl)
              }
              onToggleStatus={onToggleSubAdminStatus}
              onUpdateCourse={(subAdmin, courseIds) =>
                onUpdateSubAdminCourse(subAdmin, Array.isArray(courseIds) ? courseIds[0] || '' : String(courseIds || ''))
              }
              onUpdateAvatar={onUpdateSubAdminAvatar}
              onDeleteSubAdmin={onDeleteSubAdmin}
              showToast={showToast}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 2: QR & PAYMENT DETAILS CONFIGURATION */}
          {/* ========================================================================= */}
          {activeTab === 'qr' && (
            <form onSubmit={handleSavePayment} className="space-y-6">
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-900 font-semibold leading-relaxed flex items-start gap-3">
                <span className="text-base select-none">💳</span>
                <div className="grow">
                  <strong className="font-black text-indigo-950">
                    {isMainAdmin
                      ? 'Dynamic Payment, QR & Per-Course WhatsApp Configuration'
                      : `Course Payment & WhatsApp Settings — "${selectedPaymentCourse?.title || assignedCourse?.title || subAdminSession?.courseTitle || 'Assigned Course'}"`}
                  </strong>
                  <p className="mt-0.5 text-indigo-800">
                    {isMainAdmin
                      ? 'Global Default वा कुनै पनि कोर्षको व्यक्तिगत eSewa ID, खातावालाको नाम, WhatsApp नम्बर, QR Code र WhatsApp म्यासेज यहाँबाट फेर्न सक्नुहुन्छ।'
                      : hasMultipleAssignedCourses
                      ? 'आफ्नो तोकिएको कोर्ष छानेर त्यसको Payment QR फोटो, WhatsApp नम्बर र म्यासेज सेट गर्नुहोस्।'
                      : 'तपाईंले सिधै आफ्नो कोर्षको Payment QR फोटो अपलोड र WhatsApp नम्बर/म्यासेज सेट गर्न सक्नुहुन्छ।'}
                  </p>
                </div>
              </div>

              {/* Payment Scope Selector (Main Admin can pick Global or any Course; Sub-Admin locked to Assigned Course) */}
              {isMainAdmin ? (
                <div className="bg-zinc-950 text-white p-4 rounded-2xl border border-zinc-800 space-y-2.5 shadow-md">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="block text-[11px] font-black uppercase text-blue-400 tracking-wider">
                      🎯 Select Payment & WhatsApp Target (Global वा कुन कोर्षको लागि?):
                    </label>
                    {selectedPaymentScope !== 'global' && (
                      <button
                        type="button"
                        onClick={handleResetCoursePaymentToGlobal}
                        className="text-[11px] bg-rose-950 hover:bg-rose-900 text-rose-300 hover:text-rose-100 font-bold px-3 py-1 rounded-lg border border-rose-800 transition cursor-pointer self-start sm:self-auto"
                      >
                        ⚡ Reset Course to Global Default
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPaymentScope('global');
                        loadPaymentScopeFields('global');
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        selectedPaymentScope === 'global'
                          ? 'bg-blue-600 text-white shadow-md'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                      }`}
                    >
                      🌐 Global Default Payment
                    </button>
                    {courses.map((c) => {
                      const hasCustom = Boolean(c.paymentConfig?.esewaId || c.paymentConfig?.whatsappNumber || c.paymentConfig?.qrImageUrl);
                      const isSelected = selectedPaymentScope === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedPaymentScope(c.id);
                            loadPaymentScopeFields(c.id);
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-purple-600 text-white shadow-md font-black ring-2 ring-purple-400'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                          }`}
                        >
                          <span>💳 {c.title.slice(0, 26)}{c.title.length > 26 ? '...' : ''}</span>
                          {hasCustom && (
                            <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-mono px-1.5 py-0.2 rounded border border-emerald-400/40">
                              Custom
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : hasMultipleAssignedCourses ? (
                <div className="bg-zinc-950 text-white p-4 rounded-2xl border border-purple-500/40 space-y-2.5 shadow-md">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="block text-[11px] font-black uppercase text-purple-300 tracking-wider">
                      🎯 Select Your Assigned Course ({visibleCourses.length}):
                    </label>
                    <span className="text-[10px] bg-purple-600 text-white px-2.5 py-0.5 rounded-full font-black uppercase">
                      Assigned Courses Only
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    {visibleCourses.map((c) => {
                      const hasCustom = Boolean(c.paymentConfig?.whatsappNumber || c.paymentConfig?.qrImageUrl);
                      const isSelected = effectivePaymentScope === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedPaymentScope(c.id);
                            loadPaymentScopeFields(c.id);
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-purple-600 text-white shadow-md font-black ring-2 ring-purple-400'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                          }`}
                        >
                          <span>💳 {c.title.slice(0, 26)}{c.title.length > 26 ? '...' : ''}</span>
                          {hasCustom && (
                            <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-mono px-1.5 py-0.2 rounded border border-emerald-400/40">
                              Saved
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-purple-950/60 text-purple-100 p-3.5 rounded-2xl border border-purple-500/40 flex items-center justify-between gap-2 text-xs">
                  <span className="font-black">
                    🔒 Course Payment Scope: <span className="text-white">{assignedCourse?.title || subAdminSession?.courseTitle}</span>
                  </span>
                  <span className="text-[10px] bg-purple-600 text-white px-2.5 py-0.5 rounded-full font-black uppercase">
                    Course Only
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Form Fields Column */}
                <div className="lg:col-span-7 space-y-4">
                  {isMainAdmin && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                            eSewa ID / Mobile Number *
                          </label>
                          <input 
                            type="text"
                            value={qrEsewaId}
                            onChange={(e) => setQrEsewaId(e.target.value)}
                            placeholder="उदा: 9816689232"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                            Account Holder Name *
                          </label>
                          <input 
                            type="text"
                            value={qrAccountName}
                            onChange={(e) => setQrAccountName(e.target.value)}
                            placeholder="उदा: Rajababu Mehta"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {isSubAdmin ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-purple-700 mb-1.5">
                          Payment QR Blogger Image URL *
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={isDataImageUrl(qrImageUrl) ? '' : qrImageUrl}
                            onChange={(e) => setQrImageUrl(e.target.value)}
                            placeholder={BLOGGER_URL_PLACEHOLDER}
                            className="grow bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs font-mono transition outline-hidden font-medium text-slate-800"
                          />
                          {qrImageUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setQrImageUrl('');
                                showToast('QR URL हटाइयो। नयाँ Blogger image URL राख्नुहोस्।', 'info');
                              }}
                              className="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold px-3 py-2 rounded-xl text-xs transition cursor-pointer border border-rose-200 shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {isDataImageUrl(qrImageUrl) ? (
                          <p className="text-[10.5px] text-amber-700 font-semibold mt-1.5">
                            ⚠️ पुरानो अपलोड गरिएको QR इमेज भेटियो। {BLOGGER_REQUIRED_MSG}
                          </p>
                        ) : (
                          <p className="text-[10px] text-slate-500 mt-1">
                            इमेज यहाँ अपलोड गर्न मिल्दैन। Blogger मा QR अपलोड गरेर image URL मात्र राख्नुहोस्।
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                          WhatsApp Number (विद्यार्थीले Submit / WhatsApp थिच्दा जाने नम्बर) *
                        </label>
                        <input 
                          type="text"
                          required
                          value={qrWhatsappNumber}
                          onChange={(e) => setQrWhatsappNumber(e.target.value)}
                          placeholder="उदा: 9816689232 वा 9779816689232"
                          className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5 flex items-center justify-between">
                            <span>WhatsApp Number (WhatsApp बाट किन्नुहोस् / Support) *</span>
                          </label>
                          <input 
                            type="text"
                            required
                            value={qrWhatsappNumber}
                            onChange={(e) => setQrWhatsappNumber(e.target.value)}
                            placeholder="उदा: 9816689232 वा 9779816689232"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                          <span className="text-[9.5px] text-slate-400 mt-1 block font-medium">
                            यो नम्बर "WhatsApp" र "Submit" बटनमा प्रयोग हुन्छ।
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                            Bank Name (वैकल्पिक बैंक ट्रान्सफर)
                          </label>
                          <input 
                            type="text"
                            value={qrBankName}
                            onChange={(e) => setQrBankName(e.target.value)}
                            placeholder="उदा: Global IME Bank / Nabil Bank"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                            Bank Account Number (वैकल्पिक)
                          </label>
                          <input 
                            type="text"
                            value={qrBankAccountNo}
                            onChange={(e) => setQrBankAccountNo(e.target.value)}
                            placeholder="उदा: 01234567890123"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                            Bank Branch (वैकल्पिक)
                          </label>
                          <input 
                            type="text"
                            value={qrBankBranch}
                            onChange={(e) => setQrBankBranch(e.target.value)}
                            placeholder="उदा: Kathmandu Branch"
                            className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                          Custom QR Code Blogger Image URL
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={isDataImageUrl(qrImageUrl) ? '' : qrImageUrl}
                            onChange={(e) => setQrImageUrl(e.target.value)}
                            placeholder={`${BLOGGER_URL_PLACEHOLDER} (खाली छाडेमा स्वतः eSewa QR बन्छ)`}
                            className="grow bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2 text-xs font-mono transition outline-hidden font-medium text-slate-800"
                          />
                          {qrImageUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setQrImageUrl('');
                                showToast('Custom QR removed. Using dynamic eSewa QR.', 'info');
                              }}
                              className="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold px-2.5 py-2 rounded-xl text-xs transition cursor-pointer border border-rose-200 shrink-0"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        {isDataImageUrl(qrImageUrl) ? (
                          <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                            ⚠️ पुरानो अपलोड गरिएको QR इमेज भेटियो। {BLOGGER_REQUIRED_MSG}
                          </p>
                        ) : (
                          <p className="text-[10px] text-slate-400 mt-1">
                            Blogger मा QR अपलोड गरेर image URL मात्र राख्नुहोस्।
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Payment Instruction Note (भुक्तानी निर्देशन सन्देश)
                    </label>
                    <textarea 
                      rows={2}
                      value={qrPaymentInstruction}
                      onChange={(e) => setQrPaymentInstruction(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2 text-xs transition outline-hidden font-medium text-slate-800"
                    />
                  </div>

                  {(isSubAdmin || selectedPaymentScope !== 'global') && (
                    <div>
                      <label className="block text-[10px] font-black uppercase text-purple-700 mb-1.5">
                        WhatsApp Purchase Message (विद्यार्थीले पठाउने म्यासेज)
                      </label>
                      <textarea 
                        rows={2}
                        value={qrWhatsappMessage}
                        onChange={(e) => setQrWhatsappMessage(e.target.value)}
                        placeholder={`उदा: I want to buy ${assignedCourse?.title || 'this course'}`}
                        className="w-full bg-purple-50/50 border border-purple-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2 text-xs transition outline-hidden font-bold text-slate-800"
                      />
                    </div>
                  )}
                </div>

                {/* Live Preview Box Column */}
                <div className="lg:col-span-5 bg-gradient-to-br from-slate-50 to-purple-50/40 p-5 rounded-2xl border border-slate-200 flex flex-col items-center justify-center text-center self-start">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 bg-purple-100 px-3 py-0.5 rounded-full border border-purple-200 mb-3">
                    🔍 Live Checkout Preview
                  </span>

                  <div className="bg-white p-4 rounded-2xl shadow-md border border-slate-200/80 w-full max-w-[240px]">
                    {qrImageUrl ? (
                      <img 
                        src={qrImageUrl} 
                        alt="Custom QR Preview" 
                        className="w-full h-44 object-contain rounded-xl shadow-xs mx-auto"
                      />
                    ) : isSubAdmin ? (
                      <div className="w-full h-44 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-4 text-slate-500 text-xs font-semibold gap-2">
                        <QrIcon className="w-8 h-8 text-slate-400" />
                        <span>QR अपलोड गरिएको छैन</span>
                      </div>
                    ) : (
                      <canvas ref={previewCanvasRef} className="mx-auto rounded-lg shadow-xs" />
                    )}

                    {isMainAdmin && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 text-center">
                        <span className="inline-block text-[9px] font-black uppercase tracking-wider text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                          eSewa Official
                        </span>
                        <h4 className="text-xs font-black text-slate-900 mt-1 truncate">
                          👤 {qrAccountName || 'Rajababu Mehta'}
                        </h4>
                        <p className="text-[11px] font-black text-slate-700 mt-0.5">
                          📱 eSewa ID: <span className="font-mono text-purple-900 bg-purple-100 px-1.5 py-0.2 rounded text-[10px]">{qrEsewaId || '9816689232'}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="text-[10px] text-slate-400 mt-3 font-medium px-2">
                    विद्यार्थीहरूले "Enroll & Activate Course" थिच्दा ठ्याक्कै यही QR कोड देख्नेछन्।
                  </p>
                </div>
              </div>

              {/* Save Buttons */}
              <div className="pt-3 border-t border-slate-100 flex gap-3 flex-wrap">
                <button
                  type="submit"
                  disabled={isSavingQr}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-3.5 px-6 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSavingQr
                    ? 'Saving to Firebase...'
                    : isSubAdmin || selectedPaymentScope !== 'global'
                    ? '💾 Save Course Payment & WhatsApp'
                    : '💾 Save Global QR & Payment Settings'}
                </button>
                {isMainAdmin && selectedPaymentScope === 'global' && (
                  <button
                    type="button"
                    onClick={() => {
                      setQrEsewaId(DEFAULT_PAYMENT_CONFIG.esewaId);
                      setQrAccountName(DEFAULT_PAYMENT_CONFIG.accountName);
                      setQrWhatsappNumber(DEFAULT_PAYMENT_CONFIG.whatsappNumber);
                      setQrBankName(DEFAULT_PAYMENT_CONFIG.bankName || '');
                      setQrBankAccountNo('');
                      setQrBankBranch('');
                      setQrImageUrl('');
                      setQrPaymentInstruction(DEFAULT_PAYMENT_CONFIG.paymentInstruction || '');
                      showToast('Reset form to initial defaults. Click Save to apply.', 'info');
                    }}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 px-4 rounded-xl text-xs transition cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                )}
              </div>
            </form>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: FAQ SECTION MANAGER (MAIN ADMIN ONLY) */}
          {/* ========================================================================= */}
          {isMainAdmin && activeTab === 'faqs' && (
            <div className="space-y-6">
              <div className="bg-zinc-900 border border-blue-500/30 rounded-2xl p-4 text-xs text-zinc-300 font-semibold leading-relaxed flex items-start gap-3">
                <span className="text-base select-none">❓</span>
                <div>
                  <strong className="font-black text-white">Dynamic FAQ Management System</strong>
                  <p className="mt-0.5 text-zinc-400">
                    यहाँबाट FAQ (बारम्बार सोधिने प्रश्नहरू) थप्न, सम्पादन गर्न, क्रम मिलाउन वा हटाउन सक्नुहुन्छ। परिमार्जन गरिसकेपछि तल रहेको <strong>"Save FAQs to Cloud"</strong> बटन थिच्नुहोस्।
                  </p>
                </div>
              </div>

              {/* Add New FAQ Form */}
              <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
                  ➕ Add New FAQ Question & Answer
                </h4>
                <div>
                  <input 
                    type="text"
                    placeholder="प्रश्न लेख्नुहोस् (उदा: Course सुरु गरेपछि कति समयमा सर्टिफिकेट पाइन्छ?)..."
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>
                <div>
                  <textarea 
                    rows={2}
                    placeholder="विस्तृत उत्तर यहाँ लेख्नुहोस्..."
                    value={newAnswer}
                    onChange={(e) => setNewAnswer(e.target.value)}
                    className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2 text-xs transition outline-hidden font-medium text-slate-800"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddNewFaq}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer flex items-center gap-1.5 uppercase tracking-wider"
                >
                  <Plus className="w-4 h-4" /> Add FAQ To List
                </button>
              </div>

              {/* Current FAQs List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-slate-500 tracking-wider">
                    📋 Current FAQs on Website ({localFaqs.length})
                  </h4>
                  <button
                    type="button"
                    onClick={handleResetFaqsToDefault}
                    className="text-slate-500 hover:text-purple-700 text-xs font-bold transition cursor-pointer flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
                  </button>
                </div>

                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {localFaqs.map((faq, idx) => (
                    <div 
                      key={idx}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs hover:border-purple-300 transition space-y-2"
                    >
                      {editingFaqIndex === idx ? (
                        /* Editing Form */
                        <div className="space-y-3 bg-purple-50/50 p-3 rounded-xl border border-purple-200">
                          <div>
                            <label className="block text-[9px] font-black uppercase text-purple-800 mb-1">Edit Question:</label>
                            <input 
                              type="text"
                              value={editQuestion}
                              onChange={(e) => setEditQuestion(e.target.value)}
                              className="w-full bg-white border border-purple-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 outline-hidden"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] font-black uppercase text-purple-800 mb-1">Edit Answer:</label>
                            <textarea 
                              rows={3}
                              value={editAnswer}
                              onChange={(e) => setEditAnswer(e.target.value)}
                              className="w-full bg-white border border-purple-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-hidden"
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdateFaq(idx)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer"
                            >
                              Save FAQ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingFaqIndex(null)}
                              className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold px-3 py-1.5 rounded-lg text-xs transition cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Display View */
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 grow">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-black flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <h5 className="text-xs sm:text-sm font-black text-slate-900">
                                {faq.question}
                              </h5>
                            </div>
                            <p className="text-xs text-slate-600 font-medium leading-relaxed pl-7">
                              {faq.answer}
                            </p>
                          </div>

                          {/* Action tools */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveFaq(idx, 'up')}
                              disabled={idx === 0}
                              className="p-1 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition disabled:opacity-30 cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveFaq(idx, 'down')}
                              disabled={idx === localFaqs.length - 1}
                              className="p-1 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition disabled:opacity-30 cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFaqIndex(idx);
                                setEditQuestion(faq.question);
                                setEditAnswer(faq.answer);
                              }}
                              className="p-1 text-zinc-400 hover:text-blue-400 hover:bg-zinc-800 rounded-lg transition cursor-pointer"
                              title="Edit Question"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteFaq(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="Delete Question"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Save All FAQs to Firebase Button */}
              <div className="pt-3 border-t border-slate-100 flex gap-3">
                <button
                  type="button"
                  disabled={isSavingFaqs}
                  onClick={handleSaveFaqsToCloud}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-3.5 px-6 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSavingFaqs ? 'Publishing to Cloud...' : '💾 Save FAQs to Cloud'}
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 4: INSTITUTE BRANDING & OVERALL SITE SETTINGS (MAIN ADMIN ONLY) */}
          {/* ========================================================================= */}
          {isMainAdmin && activeTab === 'overall' && (
            <form onSubmit={handleSaveOverallSettings} className="space-y-6">
              <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 text-xs text-purple-950 font-semibold leading-relaxed flex items-start gap-3">
                <span className="text-base select-none">🏛️</span>
                <div>
                  <strong className="font-black text-purple-900">Institute Branding & Global Website Settings</strong>
                  <p className="mt-0.5 text-purple-800">
                    यहाँबाट सम्पूर्ण वेबसाइट र प्लेटफर्मभरिको Institute को नाम (HamroLms Institute Name), Institute Logo URL, ब्यानर शीर्षक (Headline), सबटाइटल, Notice Announcement Banner, र सपोर्ट सम्पर्क विवरणहरू प्रत्यक्ष रूपमा फेर्न सक्नुहुन्छ।
                  </p>
                </div>
              </div>

              {/* Institute Core Identity Card */}
              <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <h4 className="text-xs font-black uppercase text-purple-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  Institute Identity & Official Logo
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Institute / Platform Name *
                    </label>
                    <input 
                      type="text"
                      required
                      value={instituteName}
                      onChange={(e) => setInstituteName(e.target.value)}
                      placeholder="उदा: HamroLms"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      यो नाम सम्पूर्ण साइट हेडर, फुटर, लगइन, र सर्टिफिकेटहरूमा देखा पर्नेछ।
                    </p>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Institute Official Logo (Blogger Image URL)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={isDataImageUrl(instituteLogoUrl) ? '' : instituteLogoUrl}
                        onChange={(e) => setInstituteLogoUrl(e.target.value)}
                        placeholder={BLOGGER_URL_PLACEHOLDER}
                        className="grow bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-mono text-slate-800"
                      />
                      {instituteLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setInstituteLogoUrl('')}
                          className="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold px-3 py-2 rounded-xl text-xs cursor-pointer transition"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {isDataImageUrl(instituteLogoUrl) && (
                      <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                        ⚠️ पुरानो अपलोड गरिएको लोगो भेटियो। {BLOGGER_REQUIRED_MSG}
                      </p>
                    )}

                    {/* Logo Preview */}
                    {instituteLogoUrl && (
                      <div className="mt-2.5 flex items-center gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
                        <img 
                          src={instituteLogoUrl} 
                          alt="Institute Logo Preview" 
                          className="w-10 h-10 object-contain rounded-lg bg-slate-50 p-1 border border-slate-100"
                          onError={(e) => {
                            const img = e.currentTarget as HTMLImageElement;
                            if (!img.src.includes('/logo.png')) {
                              img.src = '/logo.png';
                            }
                          }}
                        />
                        <div className="text-[11px] overflow-hidden">
                          <span className="font-bold text-slate-700 block truncate">Logo Preview Loaded</span>
                          <button 
                            type="button" 
                            onClick={() => setInstituteLogoUrl('')}
                            className="text-[10px] text-red-500 hover:underline font-bold"
                          >
                            Remove Logo
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {onCleanDatabaseImages && (
                  <div className="mt-4 pt-3.5 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="text-[11px] text-slate-600 leading-snug">
                      <span className="font-bold text-slate-800 block">Remove Database Base64 / Non-Blogger Images</span>
                      Firestore मा पहिले सेभ भएका सबै base64/गैर-Blogger इमेज एक क्लिकमै हटाएर Blogger URL मात्र राख्नुहोस्।
                    </div>
                    <button
                      type="button"
                      disabled={isCleaningDbImages}
                      onClick={async () => {
                        setIsCleaningDbImages(true);
                        try {
                          await onCleanDatabaseImages();
                        } catch (err: any) {
                          showToast(err?.message || 'Database इमेज सफा गर्न सकिएन।', 'error');
                        } finally {
                          setIsCleaningDbImages(false);
                        }
                      }}
                      className="shrink-0 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold px-3.5 py-2 rounded-xl text-xs cursor-pointer transition shadow-sm"
                    >
                      {isCleaningDbImages ? 'Cleaning...' : 'Clean Database Images'}
                    </button>
                  </div>
                )}
              </div>

              {/* Website Text & Banners */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Website Top Headline (मुख्य ब्यानर शीर्षक) *
                  </label>
                  <input 
                    type="text"
                    required
                    value={siteTitle}
                    onChange={(e) => setSiteTitle(e.target.value)}
                    placeholder="उदा: TOP AI COURSE NEPAL 🇳🇵"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Website Tagline / Subtitle (उप-शीर्षक) *
                  </label>
                  <input 
                    type="text"
                    required
                    value={siteTagline}
                    onChange={(e) => setSiteTagline(e.target.value)}
                    placeholder="उदा: Nepal's #1 AI Video Editing & Learning Platform"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-black uppercase text-slate-500">
                      Top Announcement Notice Banner Text
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 select-none">
                      <input 
                        type="checkbox"
                        checked={showNoticeBanner}
                        onChange={(e) => setShowNoticeBanner(e.target.checked)}
                        className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                      />
                      <span>Show Notice Banner on Website</span>
                    </label>
                  </div>
                  <input 
                    type="text"
                    value={noticeBannerText}
                    onChange={(e) => setNoticeBannerText(e.target.value)}
                    placeholder="उदा: 🎉 New AI Tools Masterclasses Live! 50% Early Bird Discount."
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Support Email Address *
                  </label>
                  <input 
                    type="email"
                    required
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    placeholder="उदा: support.hamrolms@gmail.com"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Support Phone Number *
                  </label>
                  <input 
                    type="text"
                    required
                    value={supportPhone}
                    onChange={(e) => setSupportPhone(e.target.value)}
                    placeholder="उदा: 9816689232"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Web Browser Only: Direct APK Download Link (Play Store को लागि खाली राख्नुहोस्)
                  </label>
                  <input 
                    type="text"
                    value={apkDownloadUrl}
                    onChange={(e) => setApkDownloadUrl(e.target.value)}
                    placeholder="खाली राख्नुहोस् (Play Store / PWA Instant Installer को लागि)"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                  <p className="text-[10px] text-amber-700 font-semibold mt-1">
                    Play Store पोलिसी अनुसार यो लिङ्क एप मोडमा स्वतः लुक्छ। Google Play मा पठाउँदा यो खाली राख्नु राम्रो हुन्छ।
                  </p>
                </div>
              </div>

              {/* Live Header & Branding Preview Box */}
              <div className="bg-zinc-950 text-white p-4 sm:p-5 rounded-2xl border border-blue-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" /> Live Website Header & Brand Preview
                  </span>
                  <span className="text-[9px] bg-blue-950 text-blue-300 font-mono px-2 py-0.5 rounded border border-blue-800">
                    Real-time
                  </span>
                </div>

                <div className="bg-black p-3 sm:p-4 rounded-xl border border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3 text-left w-full sm:w-auto">
                    <img 
                      src={instituteLogoUrl || "/logo.png"} 
                      alt="Logo Preview" 
                      className="w-12 h-12 object-contain rounded-xl bg-black border border-blue-500/40 p-1 shrink-0 shadow-md"
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (!img.src.includes('/logo.png')) {
                          img.src = '/logo.png';
                        }
                      }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-black tracking-tight text-white flex items-center gap-2">
                        <span>{instituteName || 'HAMROLMS'}</span>
                        <span className="text-blue-400 text-xs">🇳🇵</span>
                      </div>
                      <p className="text-[10px] text-zinc-300 font-medium truncate max-w-xs">
                        {siteTagline || "Nepal's #1 AI Video Editing & Learning Platform"}
                      </p>
                    </div>
                  </div>

                  <div className="w-full sm:w-auto text-right">
                    <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block font-mono">
                      {siteTitle || 'TOP AI COURSE NEPAL'}
                    </span>
                    <span className="text-[9px] text-zinc-400">
                      {supportEmail} • {supportPhone}
                    </span>
                  </div>
                </div>

                {showNoticeBanner && noticeBannerText && (
                  <div className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold text-center tracking-tight truncate">
                    {noticeBannerText}
                  </div>
                )}
              </div>

              {/* Save Button */}
              <div className="pt-3 border-t border-slate-100 flex gap-3">
                <button
                  type="submit"
                  disabled={isSavingSiteSettings}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-3.5 px-6 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSavingSiteSettings ? 'Saving to Firebase...' : '💾 Save Institute & Site Settings'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInstituteName(DEFAULT_SITE_SETTINGS.instituteName || 'HAMROLMS');
                    setInstituteLogoUrl(DEFAULT_SITE_SETTINGS.instituteLogoUrl || '');
                    setSiteTitle(DEFAULT_SITE_SETTINGS.siteTitle || 'TOP AI COURSE NEPAL 🇳🇵');
                    setSiteTagline(DEFAULT_SITE_SETTINGS.siteTagline || "Nepal's #1 AI Video Editing & Learning Platform");
                    setNoticeBannerText(DEFAULT_SITE_SETTINGS.noticeBannerText || '');
                    setShowNoticeBanner(true);
                    setSupportPhone(DEFAULT_SITE_SETTINGS.supportPhone || '9816689232');
                    setSupportEmail(DEFAULT_SITE_SETTINGS.supportEmail || 'support.hamrolms@gmail.com');
                    showToast('Reset site settings form to default values. Click Save to apply.', 'info');
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 px-4 rounded-xl text-xs transition cursor-pointer"
                >
                  Reset Defaults
                </button>
              </div>
            </form>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: CERTIFICATE DESIGNER & SIGNATURES (MAIN ADMIN ONLY) */}
          {/* ========================================================================= */}
          {isMainAdmin && activeTab === 'certificate' && (
            <form onSubmit={handleSaveCertificateSettings} className="space-y-6">
              <div className="bg-zinc-900 border border-blue-500/30 rounded-2xl p-4 text-xs text-zinc-200 font-semibold leading-relaxed flex items-start gap-3">
                <span className="text-base select-none">📜</span>
                <div className="grow">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <strong className="font-black text-white text-sm">
                      Certificate Designer & Authority Signatures
                    </strong>
                    {selectedCertScope === 'global' ? (
                      <span className="inline-flex items-center gap-1 bg-blue-500/20 text-blue-300 px-2.5 py-0.5 rounded-full text-[10px] font-black border border-blue-500/30 self-start sm:self-auto">
                        🌐 Editing Global Default Template
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-purple-500/20 text-purple-300 px-2.5 py-0.5 rounded-full text-[10px] font-black border border-purple-500/30 self-start sm:self-auto">
                        🎓 Editing Course: {courses.find(c => c.id === selectedCertScope)?.title.slice(0, 30)}...
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-zinc-400 text-xs">
                    यहाँबाट सम्पूर्ण कोर्सको साझा <b>Global Template</b> अथवा <b>प्रत्येक कोर्षको आफ्नै व्यक्तिगत Certificate</b> (Title, Institute Logo, Theme Color, Signatures, Course Name, Stamp) पूर्ण रूपमा परिमार्जन गर्न सकिन्छ।
                  </p>
                </div>
              </div>

              {/* Scope Selector: Global Template vs Specific Course */}
              <div className="bg-zinc-950 text-white p-4 rounded-2xl border border-zinc-800 space-y-2.5 shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="block text-[11px] font-black uppercase text-blue-400 tracking-wider">
                    🎯 Select Certificate Target (कुन कोर्षको सर्टिफिकेट मिलाउने?):
                  </label>
                  {selectedCertScope !== 'global' && (
                    <button
                      type="button"
                      onClick={handleResetCourseCertificateToGlobal}
                      className="text-[11px] bg-rose-950 hover:bg-rose-900 text-rose-300 hover:text-rose-100 font-bold px-3 py-1 rounded-lg border border-rose-800 transition cursor-pointer self-start sm:self-auto"
                    >
                      ⚡ Reset this Course to Global Template
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchCertScope('global')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                      selectedCertScope === 'global'
                        ? 'bg-blue-600 text-white shadow-md font-bold'
                        : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                    }`}
                  >
                    🌐 Global Default Template
                  </button>

                  {courses.map((c) => {
                    const hasCustom = !!c.certificateTitle || !!c.certificateCourseTitle || !!c.certificateTheme || !!c.certificateDirectorName || !!c.certificateCeoName || !!c.certificateLogoUrl;
                    const isSelected = selectedCertScope === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSwitchCertScope(c.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-purple-600 text-white shadow-md font-black ring-2 ring-purple-400'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                        }`}
                      >
                        <span>🎓 {c.title.replace(/by Dhruv Rathee/gi, 'by HamroLms').slice(0, 26)}...</span>
                        {hasCustom && (
                          <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-mono px-1.5 py-0.2 rounded border border-emerald-400/40">
                            Customized
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Realtime Certificate Mockup Preview */}
              <div className="bg-zinc-950 text-white p-4 sm:p-5 rounded-2xl border border-blue-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" /> Interactive Live Certificate Preview
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedCertScope !== 'global' && (
                      <span className="text-[9px] bg-blue-950 text-blue-300 font-mono px-2 py-0.5 rounded border border-blue-800">
                        Course Override Active
                      </span>
                    )}
                    <span className="text-[9px] bg-blue-950 text-blue-300 font-mono px-2 py-0.5 rounded border border-blue-800">
                      Theme: {certificateTheme.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Scaled-down realistic certificate render */}
                <div className={`p-5 rounded-xl border-4 transition-all text-center relative overflow-hidden ${
                  certificateTheme === 'blue' || certificateTheme === 'gold'
                    ? 'bg-blue-50/95 text-slate-900 border-blue-600 shadow-blue-900/40' 
                    : certificateTheme === 'cyber-purple'
                    ? 'bg-purple-50/95 text-slate-900 border-purple-600 shadow-purple-900/40'
                    : certificateTheme === 'emerald'
                    ? 'bg-emerald-50/95 text-slate-900 border-emerald-600 shadow-emerald-900/40'
                    : 'bg-rose-50/95 text-slate-900 border-rose-600 shadow-rose-900/40'
                }`}>
                  {/* Watermark Logo */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-5 pointer-events-none">
                    <GraduationCap className="w-64 h-64 text-slate-900" />
                  </div>

                  <div className="flex justify-between items-center px-4 mb-2">
                    {certificateLogoUrl || instituteLogoUrl ? (
                      <img 
                        src={certificateLogoUrl || instituteLogoUrl || "/logo.png"} 
                        alt="Logo" 
                        className="h-9 object-contain rounded"
                        onError={(e) => {
                          const img = e.currentTarget as HTMLImageElement;
                          if (!img.src.includes('/logo.png')) {
                            img.src = '/logo.png';
                          }
                        }}
                      />
                    ) : (
                      <div className="font-black text-xs uppercase tracking-widest text-slate-800">
                        {certificateInstituteName || 'HAMROLMS'}
                      </div>
                    )}
                    <span className="text-[9px] font-mono font-black text-slate-500 tracking-wider">
                      CERT-PREVIEW-2026
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-serif font-black tracking-widest uppercase text-slate-900 mt-1">
                    {certificateTitle || 'CERTIFICATE'}
                  </h3>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-600">
                    {certificateSubtitle || 'OF ACHIEVEMENT'}
                  </p>

                  <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-2 font-bold">
                    This is proudly presented to
                  </p>
                  <h4 className="text-lg sm:text-xl font-serif font-black text-purple-900 italic my-1">
                    Student Full Name
                  </h4>
                  <p className="text-[11px] text-slate-700 font-semibold mb-0.5">
                    For successfully mastering & completing the verified curriculum of:
                  </p>
                  <h5 className="text-xs sm:text-sm font-black text-purple-900 uppercase tracking-wide max-w-lg mx-auto">
                    {certCourseTitleOverride || (selectedCertScope !== 'global' ? courses.find(c => c.id === selectedCertScope)?.title.replace(/by Dhruv Rathee/gi, 'by HamroLms') : 'Master Course Curriculum')}
                  </h5>
                  <p className="text-[10px] text-slate-600 max-w-md mx-auto font-medium leading-relaxed mt-1">
                    {certificateDescription || 'has successfully completed all modules and practical requirements of the course with outstanding performance.'}
                  </p>

                  {/* Signatories & Seal in Certificate Preview */}
                  <div className="mt-4 pt-3 border-t border-slate-300/80 flex items-center justify-between px-2 sm:px-6">
                    {/* Left Authority */}
                    <div className="text-center w-28 sm:w-36">
                      <div className="h-8 flex items-center justify-center">
                        {certificateDirectorSignatureUrl ? (
                          <img 
                            src={certificateDirectorSignatureUrl} 
                            alt="Director Signature" 
                            className="h-7 object-contain mx-auto"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                          />
                        ) : (
                          <span className="font-serif italic text-sm text-slate-700 font-bold">
                            {certificateDirectorName}
                          </span>
                        )}
                      </div>
                      <div className="border-t border-slate-400 mt-1 pt-0.5">
                        <strong className="text-[10px] font-black text-slate-800 block leading-tight">
                          {certificateDirectorName}
                        </strong>
                        <span className="text-[8px] text-slate-500 block leading-tight font-medium">
                          {certificateDirectorTitle}
                        </span>
                      </div>
                    </div>

                    {/* Seal */}
                    <div className="w-12 h-12 rounded-full border-2 border-dashed border-blue-600 flex flex-col items-center justify-center p-1 bg-blue-100/50 shadow-inner">
                      <ShieldCheck className="w-4 h-4 text-blue-700" />
                      <span className="text-[6px] font-black text-blue-900 uppercase">SEAL</span>
                    </div>

                    {/* Right Authority */}
                    <div className="text-center w-28 sm:w-36">
                      <div className="h-8 flex items-center justify-center">
                        {certificateCeoSignatureUrl ? (
                          <img 
                            src={certificateCeoSignatureUrl} 
                            alt="CEO Signature" 
                            className="h-7 object-contain mx-auto"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                          />
                        ) : (
                          <span className="font-serif italic text-sm text-slate-700 font-bold">
                            {certificateCeoName}
                          </span>
                        )}
                      </div>
                      <div className="border-t border-slate-400 mt-1 pt-0.5">
                        <strong className="text-[10px] font-black text-slate-800 block leading-tight">
                          {certificateCeoName}
                        </strong>
                        <span className="text-[8px] text-slate-500 block leading-tight font-medium">
                          {certificateCeoTitle}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Certificate Theme Selection */}
              <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
                <label className="block text-[10px] font-black uppercase text-slate-600">
                  🎨 Certificate Visual Theme ({selectedCertScope === 'global' ? 'Global Default' : 'Course Override'})
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { id: 'blue', name: 'Sapphire Blue', border: 'border-blue-500', bg: 'bg-blue-50', badge: 'bg-blue-600' },
                    { id: 'cyber-purple', name: 'Cyber Purple', border: 'border-purple-400', bg: 'bg-purple-50', badge: 'bg-purple-600' },
                    { id: 'emerald', name: 'Emerald Green', border: 'border-emerald-400', bg: 'bg-emerald-50', badge: 'bg-emerald-600' },
                    { id: 'crimson', name: 'Crimson Red', border: 'border-rose-400', bg: 'bg-rose-50', badge: 'bg-rose-600' }
                  ].map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setCertificateTheme(theme.id as any)}
                      className={`p-3 rounded-xl border-2 text-left transition flex flex-col gap-1.5 cursor-pointer ${
                        certificateTheme === theme.id
                          ? `${theme.border} ${theme.bg} shadow-sm ring-2 ring-purple-400`
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`w-3.5 h-3.5 rounded-full ${theme.badge}`} />
                        {certificateTheme === theme.id && (
                          <span className="text-[10px] font-black text-purple-700">ACTIVE</span>
                        )}
                      </div>
                      <span className="text-xs font-black text-slate-800">{theme.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Certificate Text & Titles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Certificate Main Heading *
                  </label>
                  <input 
                    type="text"
                    required
                    value={certificateTitle}
                    onChange={(e) => setCertificateTitle(e.target.value)}
                    placeholder="CERTIFICATE"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800 tracking-wider"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Certificate Sub-Heading *
                  </label>
                  <input 
                    type="text"
                    required
                    value={certificateSubtitle}
                    onChange={(e) => setCertificateSubtitle(e.target.value)}
                    placeholder="OF ACHIEVEMENT"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800 tracking-wider"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Institute Name on Certificate *
                  </label>
                  <input 
                    type="text"
                    required
                    value={certificateInstituteName}
                    onChange={(e) => setCertificateInstituteName(e.target.value)}
                    placeholder="HAMROLMS"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Course Title Printed on Certificate {selectedCertScope !== 'global' ? '(Override for this course)' : '(Default)'}
                  </label>
                  <input 
                    type="text"
                    value={certCourseTitleOverride}
                    onChange={(e) => setCertCourseTitleOverride(e.target.value)}
                    placeholder="e.g. AI Video Editing & Digital Skills Masterclass"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 font-medium">
                    {selectedCertScope === 'global'
                      ? '* Global template मा यो खाली छोडेमा प्रत्येक विद्यार्थीको सम्बन्धित कोर्षको नाम स्वतः प्रयोग हुनेछ।'
                      : `* यस कोर्षको सर्टिफिकेटमा देखिने नाम यहाँबाट परिवर्तन गर्न सक्नुहुन्छ।`}
                  </p>
                </div>

                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-black uppercase text-slate-500">
                      Certificate Logo (Blogger Image URL)
                    </label>
                    {instituteLogoUrl && !isDataImageUrl(instituteLogoUrl) && (
                      <button
                        type="button"
                        onClick={() => setCertificateLogoUrl(instituteLogoUrl)}
                        className="text-[10px] text-purple-700 hover:underline font-bold"
                      >
                        ⚡ Use Institute Logo
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={isDataImageUrl(certificateLogoUrl) ? '' : certificateLogoUrl}
                      onChange={(e) => setCertificateLogoUrl(e.target.value)}
                      placeholder={BLOGGER_URL_PLACEHOLDER}
                      className="grow bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-mono text-slate-800"
                    />
                    {certificateLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setCertificateLogoUrl('')}
                        className="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold px-3 py-2 rounded-xl text-xs cursor-pointer transition"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {isDataImageUrl(certificateLogoUrl) && (
                    <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                      ⚠️ पुरानो अपलोड गरिएको इमेज भेटियो। {BLOGGER_REQUIRED_MSG}
                    </p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Custom Certificate Body Text (Leave empty to use automatic course description)
                  </label>
                  <textarea 
                    rows={2}
                    value={certificateDescription}
                    onChange={(e) => setCertificateDescription(e.target.value)}
                    placeholder="has successfully completed all modules, practical assignments, and verified requirements of the course..."
                    className="w-full bg-slate-50 border border-slate-200 focus:border-purple-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-medium text-slate-800"
                  />
                </div>
              </div>

              {/* Signatures Authority Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
                {/* Director Authority */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-black text-slate-800 uppercase flex items-center gap-1.5">
                      ✍️ Left Signatory (Director)
                    </h5>
                  </div>
                  
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Authority Name *
                    </label>
                    <input 
                      type="text"
                      value={certificateDirectorName}
                      onChange={(e) => setCertificateDirectorName(e.target.value)}
                      placeholder="उदा: Director"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-bold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Authority Title / Designation
                    </label>
                    <input 
                      type="text"
                      value={certificateDirectorTitle}
                      onChange={(e) => setCertificateDirectorTitle(e.target.value)}
                      placeholder="Program Director / Academic Head"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Director Digital Signature (Blogger Image URL)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={isDataImageUrl(certificateDirectorSignatureUrl) ? '' : certificateDirectorSignatureUrl}
                        onChange={(e) => setCertificateDirectorSignatureUrl(e.target.value)}
                        placeholder={BLOGGER_URL_PLACEHOLDER}
                        className="grow bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-mono text-slate-800"
                      />
                      {certificateDirectorSignatureUrl && (
                        <button
                          type="button"
                          onClick={() => setCertificateDirectorSignatureUrl('')}
                          className="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {isDataImageUrl(certificateDirectorSignatureUrl) && (
                      <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                        ⚠️ पुरानो अपलोड गरिएको हस्ताक्षर भेटियो। {BLOGGER_REQUIRED_MSG}
                      </p>
                    )}

                    {/* Signature Preview */}
                    {certificateDirectorSignatureUrl ? (
                      <div className="mt-2 bg-white p-2 rounded-xl border border-slate-200 flex items-center justify-between">
                        <img 
                          src={certificateDirectorSignatureUrl} 
                          alt="Director Signature" 
                          className="h-9 object-contain max-w-[120px]"
                        />
                        <button 
                          type="button" 
                          onClick={() => setCertificateDirectorSignatureUrl('')}
                          className="text-[10px] text-red-500 hover:underline font-bold"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400 mt-1 italic">
                        * यदि signature image खाली राखियो भने सुरुवाती stylised digital script प्रयोग हुनेछ।
                      </p>
                    )}
                  </div>
                </div>

                {/* Founder/CEO Authority */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-black text-slate-800 uppercase flex items-center gap-1.5">
                      ✍️ Right Signatory (Founder & CEO)
                    </h5>
                  </div>
                  
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Authority Name *
                    </label>
                    <input 
                      type="text"
                      value={certificateCeoName}
                      onChange={(e) => setCertificateCeoName(e.target.value)}
                      placeholder="उदा: Founder/CEO (HamroLms)"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-bold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Authority Title / Designation
                    </label>
                    <input 
                      type="text"
                      value={certificateCeoTitle}
                      onChange={(e) => setCertificateCeoTitle(e.target.value)}
                      placeholder="Founder & CEO (HamroLms)"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      CEO Digital Signature (Blogger Image URL)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={isDataImageUrl(certificateCeoSignatureUrl) ? '' : certificateCeoSignatureUrl}
                        onChange={(e) => setCertificateCeoSignatureUrl(e.target.value)}
                        placeholder={BLOGGER_URL_PLACEHOLDER}
                        className="grow bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3 py-2 text-xs transition outline-hidden font-mono text-slate-800"
                      />
                      {certificateCeoSignatureUrl && (
                        <button
                          type="button"
                          onClick={() => setCertificateCeoSignatureUrl('')}
                          className="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {isDataImageUrl(certificateCeoSignatureUrl) && (
                      <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                        ⚠️ पुरानो अपलोड गरिएको हस्ताक्षर भेटियो। {BLOGGER_REQUIRED_MSG}
                      </p>
                    )}

                    {/* Signature Preview */}
                    {certificateCeoSignatureUrl ? (
                      <div className="mt-2 bg-white p-2 rounded-xl border border-slate-200 flex items-center justify-between">
                        <img 
                          src={certificateCeoSignatureUrl} 
                          alt="CEO Signature" 
                          className="h-9 object-contain max-w-[120px]"
                        />
                        <button 
                          type="button" 
                          onClick={() => setCertificateCeoSignatureUrl('')}
                          className="text-[10px] text-red-500 hover:underline font-bold"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400 mt-1 italic">
                        * यदि signature image खाली राखियो भने सुरुवाती stylised digital script प्रयोग हुनेछ।
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Official Seal / Stamp Details */}
              <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <h4 className="text-xs font-black uppercase text-purple-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                  Official Stamp & Security Seal Text
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Certificate Stamp Blogger Image URL (Optional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={isDataImageUrl(certificateStampUrl) ? '' : certificateStampUrl}
                        onChange={(e) => setCertificateStampUrl(e.target.value)}
                        placeholder={BLOGGER_URL_PLACEHOLDER}
                        className="grow bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-mono text-slate-800"
                      />
                      {certificateStampUrl && (
                        <button
                          type="button"
                          onClick={() => setCertificateStampUrl('')}
                          className="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold px-3 py-2 rounded-xl text-xs cursor-pointer transition"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {isDataImageUrl(certificateStampUrl) && (
                      <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                        ⚠️ पुरानो अपलोड गरिएको छाप भेटियो। {BLOGGER_REQUIRED_MSG}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Seal Perimeter Verification Text
                    </label>
                    <input 
                      type="text"
                      value={certificateSealText}
                      onChange={(e) => setCertificateSealText(e.target.value)}
                      placeholder="OFFICIAL VERIFIED CERTIFICATE • HAMROLMS"
                      className="w-full bg-white border border-slate-200 focus:border-purple-500 rounded-xl px-3.5 py-2.5 text-xs transition outline-hidden font-bold text-slate-800 text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Save Certificate Design Button */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={isSavingSiteSettings}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-3.5 px-6 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSavingSiteSettings 
                    ? 'Saving Certificate Settings...' 
                    : selectedCertScope === 'global'
                    ? '💾 Save Global Certificate Template'
                    : `💾 Save Certificate for "${courses.find(c => c.id === selectedCertScope)?.title.slice(0, 20)}..."`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCertificateTitle(DEFAULT_SITE_SETTINGS.certificateTitle || 'CERTIFICATE');
                    setCertificateSubtitle(DEFAULT_SITE_SETTINGS.certificateSubtitle || 'OF ACHIEVEMENT');
                    setCertificateInstituteName(DEFAULT_SITE_SETTINGS.certificateInstituteName || 'HAMROLMS');
                    setCertificateLogoUrl(DEFAULT_SITE_SETTINGS.certificateLogoUrl || '');
                    setCertificateDescription(DEFAULT_SITE_SETTINGS.certificateDescription || '');
                    setCertificateDirectorName(DEFAULT_SITE_SETTINGS.certificateDirectorName || 'Director');
                    setCertificateDirectorTitle(DEFAULT_SITE_SETTINGS.certificateDirectorTitle || 'Program Director');
                    setCertificateDirectorSignatureUrl(DEFAULT_SITE_SETTINGS.certificateDirectorSignatureUrl || '');
                    setCertificateCeoName(DEFAULT_SITE_SETTINGS.certificateCeoName || 'Founder/CEO (HamroLms)');
                    setCertificateCeoTitle(DEFAULT_SITE_SETTINGS.certificateCeoTitle || 'Founder & CEO');
                    setCertificateCeoSignatureUrl(DEFAULT_SITE_SETTINGS.certificateCeoSignatureUrl || '');
                    setCertificateTheme((DEFAULT_SITE_SETTINGS.certificateTheme as any) || 'blue');
                    setCertificateStampUrl(DEFAULT_SITE_SETTINGS.certificateStampUrl || '');
                    setCertificateSealText(DEFAULT_SITE_SETTINGS.certificateSealText || 'OFFICIAL VERIFIED CERTIFICATE • HAMROLMS');
                    showToast('Reset certificate design parameters to defaults. Click Save to apply.', 'info');
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 px-4 rounded-xl text-xs transition cursor-pointer"
                >
                  Reset Form to Defaults
                </button>
              </div>
            </form>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: COURSE CATALOG MANAGER */}
          {/* ========================================================================= */}
          {activeTab === 'courses' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <span>
                      {isMainAdmin
                        ? '📚 Dynamic Course Catalog'
                        : hasMultipleAssignedCourses
                        ? '📚 My Assigned Courses'
                        : '🔒 My Assigned Course Only'}
                    </span>
                    <span className="bg-purple-100 text-purple-700 text-xs px-2 py-0.5 rounded-full font-bold">
                      {visibleCourses?.length || 0}
                    </span>
                  </h4>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    {isMainAdmin
                      ? 'Add new courses with custom chapters, Drive/YouTube videos, price tags, and thumbnail graphics.'
                      : hasMultipleAssignedCourses
                      ? 'तपाईंले मेन एडमिनले तोकेका सबै कोर्षहरूको विवरण, भिडियो, PDF र WhatsApp म्यासेज व्यवस्थापन गर्न सक्नुहुन्छ।'
                      : 'तपाईंले केवल मेन एडमिनले तोकेको यही एउटा कोर्षको विवरण, भिडियो, PDF र WhatsApp म्यासेज मात्र परिवर्तन गर्न सक्नुहुन्छ।'}
                  </p>
                </div>
                {isMainAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsBatchModeCourses(prev => !prev);
                        if (isBatchModeCourses) {
                          setSelectedCourseIds([]);
                        }
                      }}
                      className={`font-extrabold py-2.5 px-3.5 rounded-xl text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 uppercase tracking-wider ${
                        isBatchModeCourses 
                          ? 'bg-purple-100 text-purple-800 border border-purple-300 hover:bg-purple-200' 
                          : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      <ListChecks className="w-4 h-4 text-purple-600" />
                      {isBatchModeCourses ? 'Exit Batch Select' : 'Batch Select'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onCreateCourseClick();
                      }}
                      className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center gap-1.5 uppercase tracking-wider shrink-0"
                    >
                      <Plus className="w-4 h-4" /> Add New Course
                    </button>
                  </div>
                )}
              </div>

              {/* One-Click Restore Banner for deleted AI Master Class Course (Main Admin Only) */}
              {isMainAdmin && canRestoreAiMasterClass && onRestoreAiMasterClass && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h5 className="text-sm font-black text-amber-950 flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-amber-700 shrink-0" />
                      Undo Deleted Course: AI Master Class Course by HamroLms
                    </h5>
                    <p className="text-xs text-amber-800 font-medium">
                      यो कोर्ष डिलिट लिस्टमा छ। तल क्लिक गर्दा Rs. 449, थम्बनेल, दुवै YouTube भिडियो र दुवै PDF नोट्स सहित Firestore मा तुरुन्त Restore हुन्छ।
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isRestoringAiMasterClass}
                    onClick={async () => {
                      setIsRestoringAiMasterClass(true);
                      try {
                        await onRestoreAiMasterClass();
                      } finally {
                        setIsRestoringAiMasterClass(false);
                      }
                    }}
                    className="bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-black py-2.5 px-4 rounded-xl text-xs shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {isRestoringAiMasterClass ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <RotateCcw className="w-4 h-4" />
                    )}
                    <span>{isRestoringAiMasterClass ? 'Restoring...' : 'Restore Course'}</span>
                  </button>
                </div>
              )}

              {/* Batch Selection Action Bar (Main Admin Only) */}
              {isMainAdmin && isBatchModeCourses && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-purple-900 text-white p-3.5 rounded-2xl shadow-lg border border-purple-700 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSelectAllCourses}
                      className="flex items-center gap-1.5 text-xs font-black bg-purple-800 hover:bg-purple-700 px-3 py-1.5 rounded-xl border border-purple-600 transition cursor-pointer"
                    >
                      {selectedCourseIds.length === courses.length && courses.length > 0 ? (
                        <>
                          <CheckSquare className="w-4 h-4 text-amber-300" /> Deselect All
                        </>
                      ) : (
                        <>
                          <Square className="w-4 h-4 text-purple-300" /> Select All ({courses.length})
                        </>
                      )}
                    </button>

                    <span className="text-xs font-extrabold text-purple-200">
                      <span className="text-white font-black text-sm bg-purple-800 px-2 py-0.5 rounded-lg border border-purple-600 mr-1.5">
                        {selectedCourseIds.length}
                      </span> 
                      of {courses.length} courses selected
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedCourseIds.length === 0}
                      onClick={() => {
                        setBatchDeleteConfirmText('');
                        setShowBatchDeleteModal(true);
                      }}
                      className="bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs px-4 py-2 rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      Bulk Delete ({selectedCourseIds.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCourseIds([]);
                        setIsBatchModeCourses(false);
                      }}
                      className="text-xs text-purple-300 hover:text-white px-2.5 py-2 font-bold cursor-pointer transition"
                    >
                      Cancel
                    </button>
                  </div>
                </motion.div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleCourses.map((course, idx) => {
                  const isSelected = selectedCourseIds.includes(course.id);
                  const isMoving = movingCourseId === course.id;
                  return (
                    <div 
                      key={course.id}
                      onClick={() => {
                        if (isMainAdmin && isBatchModeCourses) {
                          handleToggleSelectCourse(course.id);
                        }
                      }}
                      className={`relative bg-white border rounded-2xl p-4 shadow-xs flex items-start gap-3 transition ${
                        isMainAdmin && isBatchModeCourses ? 'cursor-pointer select-none' : ''
                      } ${
                        isSelected 
                          ? 'border-purple-500 bg-purple-50/50 ring-2 ring-purple-500/50 shadow-md' 
                          : 'border-slate-200 hover:border-purple-300'
                      }`}
                    >
                      {/* Checkbox button */}
                      {isMainAdmin && isBatchModeCourses && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSelectCourse(course.id);
                          }}
                          className="absolute top-3 right-3 p-1 rounded-lg text-purple-600 hover:bg-purple-100 transition z-10 cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-5 h-5 text-purple-600 fill-purple-100" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-400 hover:text-purple-600" />
                          )}
                        </button>
                      )}

                      <img 
                        src={course.image} 
                        alt={course.title} 
                        className="w-20 h-20 rounded-xl object-cover border border-slate-100 shrink-0 bg-slate-100"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400';
                        }}
                      />
                      <div className={`grow space-y-1 overflow-hidden ${isMainAdmin && isBatchModeCourses ? 'pr-6' : ''}`}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isMainAdmin && (
                            <span className="text-slate-700 bg-slate-100 text-[10px] font-black px-1.5 py-0.5 rounded border border-slate-200">
                              #{idx + 1}
                            </span>
                          )}
                          <span className="text-purple-700 bg-purple-50 text-[10px] font-black px-2 py-0.5 rounded border border-purple-200">
                            {course.price}
                          </span>
                          <span className="text-slate-500 text-[10px] font-bold">
                            🎬 {course.videos?.length || 0} Videos
                          </span>
                          <span className="text-rose-600 bg-rose-50 text-[10px] font-bold px-1.5 py-0.5 rounded border border-rose-200">
                            📕 {course.pdfs?.length || 0} PDFs
                          </span>
                          {course.includeLive ? (
                            <span className="text-rose-700 bg-rose-100 text-[10px] font-black px-1.5 py-0.5 rounded border border-rose-300">
                              🎥 Live Class
                            </span>
                          ) : course.includeCertificate !== false ? (
                            <span className="text-blue-700 bg-blue-50 text-[10px] font-bold px-1.5 py-0.5 rounded border border-blue-200">
                              📜 Certificate
                            </span>
                          ) : null}
                          {course.registrationCloseDate && (
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${
                                isCourseRegistrationClosed(course.registrationCloseDate)
                                  ? 'text-rose-700 bg-rose-100 border-rose-300'
                                  : 'text-amber-700 bg-amber-50 border-amber-200'
                              }`}
                            >
                              {isCourseRegistrationClosed(course.registrationCloseDate)
                                ? `🔒 Reg. Closed (${formatRegistrationCloseDate(course.registrationCloseDate)})`
                                : `📅 Closes ${formatRegistrationCloseDate(course.registrationCloseDate)}`}
                            </span>
                          )}
                        </div>
                        <h5 className="text-xs font-black text-slate-900 truncate">
                          {course.title}
                        </h5>
                        <p className="text-[10px] text-slate-400 font-medium line-clamp-1">
                          ID: {course.id}
                        </p>
                        
                        <div className="flex items-center flex-wrap gap-1.5 pt-2" onClick={(e) => e.stopPropagation()}>
                          {isMainAdmin && onMoveCourse && visibleCourses.length > 1 && (
                            <div className="flex items-center gap-1 mr-0.5">
                              <button
                                type="button"
                                disabled={idx === 0 || Boolean(movingCourseId)}
                                onClick={async () => {
                                  if (movingCourseId) return;
                                  setMovingCourseId(course.id);
                                  try {
                                    await onMoveCourse(course.id, 'up');
                                  } finally {
                                    setMovingCourseId(null);
                                  }
                                }}
                                className="bg-emerald-50 hover:bg-emerald-100 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-700 border border-emerald-200 font-bold p-1.5 rounded-lg text-[10px] transition cursor-pointer flex items-center"
                                title="माथि सार्नुहोस् (Move Up)"
                                aria-label="Move course up"
                              >
                                <ArrowUp className={`w-3.5 h-3.5 ${isMoving ? 'animate-pulse' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === visibleCourses.length - 1 || Boolean(movingCourseId)}
                                onClick={async () => {
                                  if (movingCourseId) return;
                                  setMovingCourseId(course.id);
                                  try {
                                    await onMoveCourse(course.id, 'down');
                                  } finally {
                                    setMovingCourseId(null);
                                  }
                                }}
                                className="bg-emerald-50 hover:bg-emerald-100 disabled:opacity-35 disabled:cursor-not-allowed text-emerald-700 border border-emerald-200 font-bold p-1.5 rounded-lg text-[10px] transition cursor-pointer flex items-center"
                                title="तल सार्नुहोस् (Move Down)"
                                aria-label="Move course down"
                              >
                                <ArrowDown className={`w-3.5 h-3.5 ${isMoving ? 'animate-pulse' : ''}`} />
                              </button>
                            </div>
                          )}
                          {isSubAdmin && onOpenCoursePage && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenCoursePage(course.id);
                              }}
                              className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-2.5 py-1 rounded-lg text-[10px] transition cursor-pointer flex items-center gap-1"
                            >
                              <BookOpen className="w-3 h-3" /> Course Page (Videos &amp; PDFs)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const copied = await copyCourseLinkToClipboard(course);
                              if (copied) {
                                showToast('Course link copied! यो कोर्सको लिंक कपी भयो।', 'success');
                              } else {
                                showToast('लिंक कपी गर्न सकिएन।', 'error');
                              }
                            }}
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold px-2.5 py-1 rounded-lg text-[10px] transition cursor-pointer flex items-center gap-1"
                            title="Copy direct course link"
                          >
                            <Copy className="w-3 h-3" /> Copy Link
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEditCourseClick(course);
                            }}
                            className="bg-slate-100 hover:bg-purple-100 text-purple-700 font-bold px-2.5 py-1 rounded-lg text-[10px] transition cursor-pointer flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" /> {isMainAdmin ? 'Edit Course Details' : 'Course Info'}
                          </button>
                          {isMainAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setCourseToDeleteAdmin(course);
                                setAdminDeleteConfirmText('');
                              }}
                              className="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold px-2.5 py-1 rounded-lg text-[10px] transition cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {visibleCourses.length === 0 && (
                  <div className="md:col-span-2 bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500 font-bold">
                    Assigned course not found in catalog. Please contact Main Admin.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: LIVE SESSIONS (MAIN ADMIN OR LIVE-ENABLED SUB-ADMIN ONLY) */}
          {/* ========================================================================= */}
          {canAccessLiveTab && activeTab === 'live' && (
            <LiveSessionsPanel
              mode="manager"
              courses={courses}
              sessions={liveSessions}
              adminRole={isMainAdmin ? 'main_admin' : 'sub_admin'}
              subAdminSession={isMainAdmin ? null : subAdminSession}
              onSaveSession={onSaveLiveSession}
              onDeleteSession={onDeleteLiveSession}
              onUpdateStatus={onUpdateLiveSessionStatus}
              showToast={showToast}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 7: PUSH NOTIFICATIONS & BROADCASTS (MAIN ADMIN ONLY) */}
          {/* ========================================================================= */}
          {isMainAdmin && activeTab === 'notifications' && (
            <AdminNotificationsTab
              notifications={notifications || []}
              onSendNotification={onSendNotification || (async () => {})}
              onDeleteNotification={onDeleteNotification || (async () => {})}
              showToast={showToast}
              instituteName={siteSettings.instituteName || 'HamroLms'}
              instituteLogoUrl={siteSettings.instituteLogoUrl || ''}
            />
          )}

          {/* ========================================================================= */}
          {/* TAB 8: ASK & LIVE SUPPORT (MAIN ADMIN: SUB-ADMINS | SUB-ADMIN: STUDENTS + OFFICIAL ADMIN) */}
          {/* ========================================================================= */}
          {activeTab === 'ask' && (
            <AdminAskTab
              showToast={showToast}
              instituteName={siteSettings.instituteName || 'HamroLms'}
              instituteLogoUrl={cleanLegacyLogoUrl(siteSettings.instituteLogoUrl)}
              allActivationKeys={allActivationKeys}
              adminRole={isMainAdmin ? 'main_admin' : 'sub_admin'}
              subAdminSession={isMainAdmin ? null : subAdminSession}
              subAdmins={(subAdmins || []).filter(
                (s): s is SubAdminAccount => 'code' in s && typeof s.code === 'string'
              )}
              courses={courses}
            />
          )}

        </div>

        {/* Bottom Modal Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between shrink-0 text-xs text-slate-400 font-medium">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            {isMainAdmin ? 'HamroLms Main Admin Console' : `Sub-Admin Course Console (${subAdminSession?.name})`}
          </span>
          <button
            onClick={onClose}
            className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-5 py-2 rounded-xl transition cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Key / User Course Code Permanent Delete Confirmation Dialog */}
        <AnimatePresence>
          {keyToDelete && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-rose-100 text-left space-y-4"
              >
                <div className="flex items-center gap-3 text-rose-600">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center border border-rose-200 shrink-0">
                    <Trash2 className="w-5 h-5 text-rose-600" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Permanently Remove User Course Code?
                    </h3>
                    <p className="text-xs text-rose-600 font-bold">
                      यो कोड र विद्यार्थीको पहुँच स्थायी रूपमा हटाइनेछ (Cannot be undone)
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">Secret Code:</span>
                    <span className="font-mono font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                      {keyToDelete.code || keyToDelete.id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">Student Name:</span>
                    <span className="font-extrabold text-slate-900">
                      {keyToDelete.studentName || keyToDelete.claimedByEmail || 'Not Assigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">Course:</span>
                    <span className="font-bold text-slate-800 text-right truncate max-w-[200px]">
                      {keyToDelete.courseTitle || 'All Courses'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">Status:</span>
                    <span className="font-extrabold uppercase text-[10px] text-slate-700">
                      {keyToDelete.status || 'Active'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isDeletingKey}
                    onClick={() => setKeyToDelete(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
                  >
                    Cancel (रद्द गर्नुहोस्)
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingKey}
                    onClick={async () => {
                      try {
                        setIsDeletingKey(true);
                        await onDeleteKey(keyToDelete.code || keyToDelete.id);
                        setKeyToDelete(null);
                      } catch (e) {
                        console.error('Delete error:', e);
                      } finally {
                        setIsDeletingKey(false);
                      }
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isDeletingKey ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    Confirm Permanent Delete (स्थायी हटाउनुहोस्)
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
        {/* Course Permanent Delete Confirmation Dialog in Admin Dashboard */}
        <AnimatePresence>
          {courseToDeleteAdmin && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-rose-200 text-left space-y-4 font-sans"
              >
                <div className="flex items-center gap-3 text-rose-600">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 flex items-center justify-center border border-rose-200 shrink-0">
                    <Trash2 className="w-6 h-6 text-rose-600" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Confirm Course Deletion
                    </h3>
                    <p className="text-xs text-rose-600 font-bold">
                      कोर्ष मेटाउनु अघि कृपया पुष्टि गर्नुहोस्
                    </p>
                  </div>
                </div>

                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl space-y-1.5 text-xs text-rose-900">
                  <p className="font-extrabold text-slate-900">
                    मेटाउन लागेको कोर्ष (Target Course):
                  </p>
                  <p className="font-black text-sm text-rose-700 bg-white px-3 py-2 rounded-xl border border-rose-200">
                    {courseToDeleteAdmin.title}
                  </p>
                  <p className="text-[11px] text-rose-700 pt-1 leading-relaxed font-medium">
                    यो कोर्ष र यससँग सम्बन्धित सबै भिडियो तथा पिडिएफ सामग्रीहरू हटाइनेछ। दुर्घटनावश मेटाउनबाट बच्न तल <span className="font-black text-rose-900 underline">DELETE</span> टाइप गर्नुहोस्।
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Type <span className="text-rose-600 font-mono font-black">DELETE</span> to confirm:
                  </label>
                  <input
                    type="text"
                    value={adminDeleteConfirmText}
                    onChange={(e) => setAdminDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE here..."
                    autoFocus
                    disabled={isAdminDeletingCourse}
                    className="w-full bg-slate-50 border border-slate-300 focus:border-rose-500 rounded-xl px-4 py-2.5 text-sm font-mono font-black tracking-widest text-rose-600 placeholder-slate-400 outline-hidden text-center"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isAdminDeletingCourse}
                    onClick={() => {
                      setCourseToDeleteAdmin(null);
                      setAdminDeleteConfirmText('');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
                  >
                    Cancel (रद्द गर्नुहोस्)
                  </button>
                  <button
                    type="button"
                    disabled={adminDeleteConfirmText.trim().toUpperCase() !== 'DELETE' || isAdminDeletingCourse}
                    onClick={async () => {
                      if (!courseToDeleteAdmin) return;
                      try {
                        setIsAdminDeletingCourse(true);
                        await onDeleteCourseClick(courseToDeleteAdmin.id);
                        setCourseToDeleteAdmin(null);
                        setAdminDeleteConfirmText('');
                      } catch (e) {
                        console.error('Delete course error:', e);
                      } finally {
                        setIsAdminDeletingCourse(false);
                      }
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
                  >
                    {isAdminDeletingCourse ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    {isAdminDeletingCourse ? 'Deleting...' : 'Confirm Delete (मेटाउनुहोस्)'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Bulk Course Permanent Delete Confirmation Dialog */}
        <AnimatePresence>
          {showBatchDeleteModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-rose-200 text-left space-y-4 font-sans max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center gap-3 text-rose-600">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 flex items-center justify-center border border-rose-200 shrink-0">
                    <Trash2 className="w-6 h-6 text-rose-600" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Confirm Bulk Course Deletion
                    </h3>
                    <p className="text-xs text-rose-600 font-bold">
                      एकैपटक {selectedCourseIds.length} वटा कोर्षहरू मेटाउन पुष्टि गर्नुहोस्
                    </p>
                  </div>
                </div>

                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl space-y-2 text-xs text-rose-900">
                  <p className="font-extrabold text-slate-900 flex items-center justify-between">
                    <span>मेटाउन लागिएका कोर्षहरू ({selectedCourseIds.length} Selected):</span>
                  </p>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {courses
                      .filter(c => selectedCourseIds.includes(c.id))
                      .map((course) => (
                        <div 
                          key={course.id} 
                          className="flex items-center justify-between bg-white px-3 py-1.5 rounded-xl border border-rose-200 text-xs font-bold text-slate-800"
                        >
                          <span className="truncate mr-2 font-black text-rose-900">{course.title}</span>
                          <span className="text-[10px] text-slate-500 font-mono shrink-0">{course.price}</span>
                        </div>
                      ))}
                  </div>
                  <p className="text-[11px] text-rose-700 pt-1 leading-relaxed font-medium">
                    ⚠️ यी सबै कोर्षहरू, तिनका भिडियो/पिडिएफ सामग्रीहरू तथा सम्बन्धित एक्टिभेसन किहरू स्थायी रूपमा हटाइनेछ। दुर्घटनावश मेटाउनबाट बच्न तल <span className="font-black text-rose-900 underline">DELETE</span> टाइप गर्नुहोस्।
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Type <span className="text-rose-600 font-mono font-black">DELETE</span> to confirm bulk delete:
                  </label>
                  <input
                    type="text"
                    value={batchDeleteConfirmText}
                    onChange={(e) => setBatchDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE here..."
                    autoFocus
                    disabled={isBatchDeletingCourses}
                    className="w-full bg-slate-50 border border-slate-300 focus:border-rose-500 rounded-xl px-4 py-2.5 text-sm font-mono font-black tracking-widest text-rose-600 placeholder-slate-400 outline-hidden text-center"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isBatchDeletingCourses}
                    onClick={() => {
                      setShowBatchDeleteModal(false);
                      setBatchDeleteConfirmText('');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
                  >
                    Cancel (रद्द गर्नुहोस्)
                  </button>
                  <button
                    type="button"
                    disabled={batchDeleteConfirmText.trim().toUpperCase() !== 'DELETE' || isBatchDeletingCourses}
                    onClick={handleExecuteBatchDelete}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
                  >
                    {isBatchDeletingCourses ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    {isBatchDeletingCourses 
                      ? `Deleting ${selectedCourseIds.length} Courses...` 
                      : `Delete ${selectedCourseIds.length} Courses`}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
        {/* CONFIRM DELETE ALL KEYS BULK MODAL */}
        <AnimatePresence>
          {showDeleteAllKeysModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-slate-900 border border-rose-500/40 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4"
              >
                <div className="flex items-center gap-3 text-rose-500">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">Delete All Student Course Codes?</h3>
                    <p className="text-xs text-rose-400 font-bold uppercase tracking-wider">स्थायी रूपमा सबै कोड मेटाउने</p>
                  </div>
                </div>

                <div className="bg-rose-950/40 border border-rose-500/30 rounded-2xl p-4 text-xs text-rose-200/90 space-y-2">
                  <p className="font-medium leading-relaxed">
                    यो कार्य स्थायी छ। डाटाबेसमा रहेका सबै पुराना <strong className="text-white font-black">विद्यार्थी कोर्ष कोडहरू ({allActivationKeys?.length || 0})</strong> पूर्ण रूपमा मेटिनेछन्।
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    पुष्टि गर्न तल <strong className="text-rose-400 font-black">DELETE</strong> टाइप गर्नुहोस्:
                  </p>
                  <input
                    type="text"
                    value={deleteAllKeysConfirmInput}
                    onChange={(e) => setDeleteAllKeysConfirmInput(e.target.value)}
                    placeholder="Type DELETE to confirm"
                    className="w-full bg-black/60 border border-rose-500/40 rounded-xl px-3 py-2 text-sm text-white font-mono focus:border-rose-400 outline-hidden tracking-widest text-center"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isDeletingAllKeys}
                    onClick={() => {
                      setShowDeleteAllKeysModal(false);
                      setDeleteAllKeysConfirmInput('');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition cursor-pointer"
                  >
                    रद्द गर्नुहोस् (Cancel)
                  </button>
                  <button
                    type="button"
                    disabled={deleteAllKeysConfirmInput.trim().toUpperCase() !== 'DELETE' || isDeletingAllKeys}
                    onClick={async () => {
                      if (!onDeleteAllKeys) return;
                      try {
                        setIsDeletingAllKeys(true);
                        await onDeleteAllKeys();
                        setShowDeleteAllKeysModal(false);
                        setDeleteAllKeysConfirmInput('');
                      } catch (e) {
                        console.error('Delete all keys error:', e);
                      } finally {
                        setIsDeletingAllKeys(false);
                      }
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
                  >
                    {isDeletingAllKeys ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    {isDeletingAllKeys ? 'Deleting All...' : 'सबै मेटाउनुहोस् (Delete All)'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Mandatory Typed CONFIRM Modal for Admin/Sub-Admin Logout, User Session Logout & Course Expire */}
        <AnimatePresence>
          {securityConfirmAction && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-slate-900 rounded-2xl p-6 max-w-md w-full shadow-2xl border border-rose-500/40 text-left space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${
                    securityConfirmAction.type === 'expire_key'
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                      : securityConfirmAction.type === 'logout_key'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  }`}>
                    {securityConfirmAction.type === 'expire_key' ? (
                      <Clock className="w-5 h-5" />
                    ) : (
                      <LogOut className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">
                      {securityConfirmAction.type === 'admin_logout'
                        ? (isMainAdmin ? 'Logout Main Admin Account?' : 'Logout Sub-Admin Account?')
                        : securityConfirmAction.type === 'expire_key'
                        ? 'Expire User Course Immediately?'
                        : securityConfirmAction.isActiveSession
                        ? 'Logout User Active Session?'
                        : 'Reset User Session?'}
                    </h3>
                    <p className="text-xs font-bold text-rose-300 mt-0.5">
                      {securityConfirmAction.type === 'admin_logout'
                        ? 'सुरक्षाको लागि Admin/Sub-Admin लगआउट गर्न CONFIRM टाइप गर्नुहोस्।'
                        : securityConfirmAction.type === 'expire_key'
                        ? 'विद्यार्थीको कोर्ष पहुँच तुरुन्तै बन्द (Expire) हुनेछ।'
                        : 'विद्यार्थीको डिभाइस सेसन तुरुन्तै लगआउट (Logout) हुनेछ।'}
                    </p>
                  </div>
                </div>

                {securityConfirmAction.type !== 'admin_logout' ? (
                  <div className="bg-black/40 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-bold">Student:</span>
                      <span className="text-white font-extrabold truncate max-w-[220px]">
                        {securityConfirmAction.studentName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-bold">License Code:</span>
                      <span className="font-mono font-black text-purple-300">
                        {securityConfirmAction.code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-bold">Course:</span>
                      <span className="text-slate-200 font-bold truncate max-w-[220px]">
                        {securityConfirmAction.courseTitle}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="bg-black/40 border border-slate-700/80 rounded-xl p-3.5 text-xs text-slate-300 font-medium leading-relaxed">
                    {isMainAdmin
                      ? 'Main Admin Panel बाट लगआउट हुनेछ। पुनः प्रवेश गर्न Admin Secret Code आवश्यक पर्नेछ।'
                      : `Sub-Admin (${subAdminSession?.name || 'Staff'}) खाता लगआउट हुनेछ। पुनः प्रवेश गर्न Sub-Admin Code आवश्यक पर्नेछ।`}
                  </div>
                )}

                <div className="bg-slate-800/70 border border-slate-700 rounded-xl p-3 space-y-2">
                  <label className="block text-[11px] font-extrabold text-slate-200">
                    पक्का गर्न तल <span className="text-rose-400 font-mono font-black">CONFIRM</span> टाइप गर्नुहोस्:
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={securityConfirmInput}
                    onChange={(e) => setSecurityConfirmInput(e.target.value)}
                    placeholder="Type CONFIRM"
                    className="w-full bg-black/70 border border-rose-500/40 rounded-xl px-3 py-2.5 text-sm text-white font-mono font-bold focus:border-rose-400 outline-hidden tracking-widest text-center uppercase"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isExecutingSecurityAction}
                    onClick={() => {
                      setSecurityConfirmAction(null);
                      setSecurityConfirmInput('');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition cursor-pointer"
                  >
                    रद्द गर्नुहोस् (Cancel)
                  </button>
                  <button
                    type="button"
                    disabled={securityConfirmInput.trim().toUpperCase() !== 'CONFIRM' || isExecutingSecurityAction}
                    onClick={async () => {
                      if (!securityConfirmAction) return;
                      if (securityConfirmInput.trim().toUpperCase() !== 'CONFIRM') return;
                      try {
                        setIsExecutingSecurityAction(true);
                        if (securityConfirmAction.type === 'admin_logout') {
                          await onLogoutAdminSession?.();
                        } else if (securityConfirmAction.type === 'expire_key' && securityConfirmAction.code && onExpireKey) {
                          await onExpireKey(securityConfirmAction.code);
                        } else if (securityConfirmAction.type === 'logout_key' && securityConfirmAction.code && onLogoutKey) {
                          await onLogoutKey(securityConfirmAction.code);
                        }
                        setSecurityConfirmAction(null);
                        setSecurityConfirmInput('');
                      } catch (e) {
                        console.error('Security action error:', e);
                      } finally {
                        setIsExecutingSecurityAction(false);
                      }
                    }}
                    className={`px-5 py-2.5 rounded-xl text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
                      securityConfirmAction.type === 'logout_key'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {isExecutingSecurityAction ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : securityConfirmAction.type === 'expire_key' ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {securityConfirmAction.type === 'admin_logout'
                        ? 'Confirm Logout'
                        : securityConfirmAction.type === 'expire_key'
                        ? 'Confirm Expire Now'
                        : 'Confirm Session Logout'}
                    </span>
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};

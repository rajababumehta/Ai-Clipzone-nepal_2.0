import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Video,
  Plus,
  ExternalLink,
  Calendar,
  Clock,
  Users,
  Trash2,
  Edit3,
  Radio,
  CheckCircle2,
  Bell,
  Lock,
  Play,
  RefreshCw,
  X,
  Settings,
  ShieldCheck,
  Copy,
  Check,
  LogOut,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, reportFirestoreNonFatal, OperationType } from '../firebase';
import { Course, LiveSession, SubAdminAccount } from '../types';
import { getSubAdminCourseIds } from '../utils/subAdminCourses';
import { createGoogleMeetSpaceApi } from '../utils/liveClassApi';
import {
  disconnectGoogleMeet,
  getMeetAccessToken,
  getMeetConnectedEmail,
  initGoogleMeetAuth,
  signInWithGoogleForMeet,
} from '../utils/googleMeetOAuth';
import { formatGoogleSignInErrorMessage } from '../utils/authHelpers';
import { GoogleMeetSpaceModal, GoogleSignInButton } from './GoogleMeetControlsModal';

function toBase64Utf8(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin);
  } catch {
    return btoa(unescape(encodeURIComponent(str)));
  }
}

function buildClientZoomUrls(rawUrl: string, studentName: string): { webUrl: string; embedUrl: string } | null {
  try {
    const trimmed = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(trimmed)) return null;
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;

    const cleanName = String(studentName || 'Student').trim().slice(0, 60) || 'Student';
    const base64Name = toBase64Utf8(cleanName);
    const idMatch =
      parsed.pathname.match(/\/(?:j|wc\/join|s)\/(\d{9,12})/i) ||
      parsed.pathname.match(/\/wc\/(\d{9,12})\/join/i);
    const meetingId = idMatch?.[1] || '';
    const pwd = parsed.searchParams.get('pwd') || '';
    const tk = parsed.searchParams.get('tk') || '';

    if (parsed.hostname.toLowerCase().includes('zoom.')) {
      parsed.searchParams.set('uname', cleanName);
    }

    const webUrl = parsed.toString();
    let embedUrl = webUrl;
    if (meetingId) {
      const wc = new URL(`https://app.zoom.us/wc/${meetingId}/join`);
      wc.searchParams.set('prefer', '1');
      wc.searchParams.set('un', base64Name);
      wc.searchParams.set('uname', cleanName);
      if (pwd) wc.searchParams.set('pwd', pwd);
      if (tk) wc.searchParams.set('tk', tk);
      embedUrl = wc.toString();
    }

    return { webUrl, embedUrl };
  } catch {
    return null;
  }
}

export interface SaveLiveSessionInput {
  id?: string;
  courseId: string;
  courseTitle: string;
  title: string;
  description?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  durationMinutes?: string;
  status: 'live' | 'scheduled' | 'ended';
  hostName: string;
  zoomLink: string;
  provider?: 'google_meet' | 'zoom' | 'custom';
  meetCode?: string;
  meetSpaceName?: string;
  meetAccessType?: 'OPEN' | 'TRUSTED' | 'RESTRICTED';
  meetEntryPointAccess?: 'ALL' | 'CREATOR_APP_ONLY';
  notifyStudents: boolean;
}

interface LiveSessionsPanelProps {
  mode: 'manager' | 'student';
  courses: Course[];
  sessions: LiveSession[];
  // Student props
  course?: Course;
  studentName?: string;
  // Manager props
  adminRole?: 'main_admin' | 'sub_admin';
  subAdminSession?: SubAdminAccount | null;
  onSaveSession?: (data: SaveLiveSessionInput) => Promise<void>;
  onDeleteSession?: (sessionId: string) => Promise<void>;
  onUpdateStatus?: (session: LiveSession, nextStatus: 'live' | 'scheduled' | 'ended') => Promise<void>;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void | Promise<void>;
}

export const LiveSessionsPanel: React.FC<LiveSessionsPanelProps> = ({
  mode,
  courses,
  sessions,
  course,
  studentName = 'Student',
  adminRole = 'main_admin',
  subAdminSession = null,
  onSaveSession,
  onDeleteSession,
  onUpdateStatus,
  showToast,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore
}) => {
  const notify = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
      if (typeof showToast === 'function') {
        showToast(msg, type);
      }
    },
    [showToast]
  );

  // =========================
  // STUDENT MODE STATE & TOKEN RESOLUTION (ZERO LINK EXPOSURE)
  // =========================
  interface ResolvedJoinPass {
    embedUrl: string;
    directUrl: string;
    provider: 'google_meet' | 'zoom';
    meetCode?: string;
  }
  const [launchPasses, setLaunchPasses] = useState<Record<string, ResolvedJoinPass>>({});
  const [resolvingIds, setResolvingIds] = useState<Record<string, boolean>>({});
  const [activeClassroom, setActiveClassroom] = useState<{
    session: LiveSession;
    embedSrc: string;
    nonce: number;
  } | null>(null);
  const [activeMeetJoin, setActiveMeetJoin] = useState<{
    session: LiveSession;
    directUrl: string;
    meetCode?: string;
  } | null>(null);
  const [studentCopiedCode, setStudentCopiedCode] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(false);
  const inFlightRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeClassroom) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activeClassroom]);

  const studentCourseSessions = useMemo(() => {
    if (mode !== 'student' || !course) return [];
    const statusRank: Record<string, number> = { live: 0, scheduled: 1, ended: 2 };
    return sessions
      .filter((s) => s.courseId === course.id)
      .slice()
      .sort((a, b) => {
        const rankDiff = (statusRank[a.status] ?? 3) - (statusRank[b.status] ?? 3);
        if (rankDiff !== 0) return rankDiff;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }, [mode, course, sessions]);

  const resolveOpaqueJoinPass = useCallback(
    async (session: LiveSession): Promise<ResolvedJoinPass | null> => {
      if (inFlightRef.current[session.id]) return null;
      inFlightRef.current[session.id] = true;
      try {
        setResolvingIds((prev) => ({ ...prev, [session.id]: true }));
        const cleanStudentName = (studentName || 'Student').trim() || 'Student';
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';
        let activeCodesHeader = '';
        let deviceIdHeader = '';
        let studentUidHeader = '';
        let adminSessionId = '';
        let subAdminToken = '';
        let subAdminCode = '';
        try {
          const codes = JSON.parse(localStorage.getItem('clipzone_active_codes') || '[]');
          if (Array.isArray(codes)) activeCodesHeader = codes.join(',');
          deviceIdHeader = localStorage.getItem('clipzone_device_id') || '';
          studentUidHeader = localStorage.getItem('clipzone_student_uid') || '';
          adminSessionId = localStorage.getItem('clipzone_admin_session_id') || '';
          subAdminToken = localStorage.getItem('clipzone_subadmin_token') || '';
          subAdminCode = localStorage.getItem('clipzone_subadmin_code') || '';
        } catch {}

        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
        if (activeCodesHeader) headers['x-activation-codes'] = activeCodesHeader;
        if (deviceIdHeader) headers['x-device-id'] = deviceIdHeader;
        if (studentUidHeader) headers['x-student-uid'] = studentUidHeader;
        if (adminSessionId) headers['x-admin-session-id'] = adminSessionId;
        if (subAdminToken) headers['x-subadmin-token'] = subAdminToken;
        if (subAdminCode) headers['x-subadmin-code'] = subAdminCode;

        const resp = await fetch('/api/live-join-token', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            sessionId: session.id,
            courseId: session.courseId,
            studentName: cleanStudentName,
            sessionTitle: session.title,
            courseTitle: session.courseTitle,
          }),
        });

        if (resp.ok) {
          const respData = await resp.json().catch(() => null);
          const resolvedEmbed = respData?.embedUrl || respData?.launchUrl;
          const resolvedDirect = respData?.directUrl || respData?.embedUrl || respData?.launchUrl;
          if (resolvedEmbed && resolvedDirect) {
            const pass: ResolvedJoinPass = {
              embedUrl: resolvedEmbed,
              directUrl: resolvedDirect,
              provider:
                respData?.provider === 'google_meet' || session.provider === 'google_meet'
                  ? 'google_meet'
                  : 'zoom',
              meetCode: respData?.meetCode || session.meetCode,
            };
            setLaunchPasses((prev) => ({ ...prev, [session.id]: pass }));
            return pass;
          }
        }
        return null;
      } catch (err) {
        reportFirestoreNonFatal(err, OperationType.GET, `live_session_secrets/${session.id}`);
        return null;
      } finally {
        delete inFlightRef.current[session.id];
        setResolvingIds((prev) => ({ ...prev, [session.id]: false }));
      }
    },
    [studentName]
  );

  // Clear cached opaque join URLs every 10 minutes so expired tokens regenerate cleanly on next Join click
  useEffect(() => {
    if (mode !== 'student') return;
    const interval = setInterval(() => {
      setLaunchPasses({});
    }, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [mode]);

  const handleJoinInsideWebsite = async (session: LiveSession) => {
    let pass: ResolvedJoinPass | undefined = launchPasses[session.id];
    if (!pass) {
      const resolved = await resolveOpaqueJoinPass(session);
      pass = resolved || undefined;
    }
    if (pass) {
      if (pass.provider === 'google_meet' || session.provider === 'google_meet') {
        setStudentCopiedCode(false);
        setActiveMeetJoin({
          session,
          directUrl: pass.directUrl,
          meetCode: pass.meetCode || session.meetCode,
        });
      } else {
        setIframeLoading(true);
        setActiveClassroom({ session, embedSrc: pass.embedUrl, nonce: Date.now() });
      }
    } else {
      notify('Live session link is not ready yet. Please contact your instructor.', 'error');
    }
  };

  // =========================
  // MANAGER MODE STATE (SUB-ADMIN / MAIN ADMIN)
  // =========================
  const isMainAdmin = adminRole === 'main_admin';
  const subAdminCourseIds = useMemo(
    () => getSubAdminCourseIds(subAdminSession),
    [subAdminSession]
  );
  const liveEnabledCourses = useMemo(() => {
    if (isMainAdmin) {
      return courses.filter((c) => c.includeLive === true);
    }
    if (subAdminCourseIds.length > 0) {
      return courses.filter((c) => subAdminCourseIds.includes(c.id) && c.includeLive === true);
    }
    return [];
  }, [courses, isMainAdmin, subAdminCourseIds]);

  const managerSessions = useMemo(() => {
    if (mode !== 'manager') return [];
    const scoped = isMainAdmin
      ? sessions
      : sessions.filter((s) => subAdminCourseIds.includes(s.courseId));
    const statusRank: Record<string, number> = { live: 0, scheduled: 1, ended: 2 };
    return scoped.slice().sort((a, b) => {
      const rankDiff = (statusRank[a.status] ?? 3) - (statusRank[b.status] ?? 3);
      if (rankDiff !== 0) return rankDiff;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [mode, sessions, isMainAdmin, subAdminCourseIds]);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [editingSession, setEditingSession] = useState<LiveSession | null>(null);
  const [formCourseId, setFormCourseId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formProvider, setFormProvider] = useState<'google_meet' | 'zoom'>('google_meet');
  const [formMeetAccessType, setFormMeetAccessType] = useState<'OPEN' | 'TRUSTED' | 'RESTRICTED'>('OPEN');
  const [formMeetCode, setFormMeetCode] = useState('');
  const [formMeetSpaceName, setFormMeetSpaceName] = useState('');
  const [formZoomLink, setFormZoomLink] = useState('');
  const [formStatus, setFormStatus] = useState<'live' | 'scheduled' | 'ended'>('live');
  const [formScheduledDate, setFormScheduledDate] = useState('');
  const [formScheduledTime, setFormScheduledTime] = useState('');
  const [formDuration, setFormDuration] = useState('60 mins');
  const [formDescription, setFormDescription] = useState('');
  const [formNotifyStudents, setFormNotifyStudents] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Google Meet OAuth + Space Management State
  const [meetConnected, setMeetConnected] = useState(() => Boolean(getMeetAccessToken()));
  const [meetUserEmail, setMeetUserEmail] = useState(() => getMeetConnectedEmail() || '');
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [isCreatingMeetSpace, setIsCreatingMeetSpace] = useState(false);
  const [inspectMeetSession, setInspectMeetSession] = useState<LiveSession | null>(null);
  const [managerCopiedId, setManagerCopiedId] = useState<string | null>(null);
  const [hostDirectLinkModal, setHostDirectLinkModal] = useState<{
    session: LiveSession;
    url: string;
  } | null>(null);
  const [openingHostId, setOpeningHostId] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'manager') return;
    return initGoogleMeetAuth(
      (user) => {
        setMeetConnected(true);
        setMeetUserEmail(user.email || user.displayName || 'Google Account');
      },
      () => {
        setMeetConnected(false);
        setMeetUserEmail('');
      }
    );
  }, [mode]);

  useEffect(() => {
    if (mode === 'manager' && !formCourseId && liveEnabledCourses.length > 0) {
      setFormCourseId(liveEnabledCourses[0].id);
    }
  }, [mode, formCourseId, liveEnabledCourses]);

  const handleConnectGoogleMeet = useCallback(async (): Promise<boolean> => {
    setIsConnectingGoogle(true);
    try {
      const { user } = await signInWithGoogleForMeet();
      setMeetConnected(true);
      setMeetUserEmail(user.email || user.displayName || 'Google Account');
      notify('Google Meet connected! You can now create and manage Meet links.', 'success');
      return true;
    } catch (err: any) {
      notify(formatGoogleSignInErrorMessage(err), 'error');
      return false;
    } finally {
      setIsConnectingGoogle(false);
    }
  }, [notify]);

  const handleDisconnectGoogleMeet = useCallback(async () => {
    await disconnectGoogleMeet();
    setMeetConnected(false);
    setMeetUserEmail('');
    notify('Google Meet disconnected.', 'info');
  }, [notify]);

  const handleGenerateGoogleMeetSpace = useCallback(async () => {
    if (!getMeetAccessToken()) {
      const ok = await handleConnectGoogleMeet();
      if (!ok) return;
    }
    setIsCreatingMeetSpace(true);
    try {
      const res = await createGoogleMeetSpaceApi({ accessType: formMeetAccessType });
      setFormZoomLink(res.space.meetingUri);
      setFormMeetCode(res.space.meetingCode);
      setFormMeetSpaceName(res.space.spaceName);
      notify(`Google Meet created (${res.space.meetingCode})!`, 'success');
    } catch (err: any) {
      if (err?.code === 'GOOGLE_MEET_REAUTH') {
        setMeetConnected(false);
      }
      notify(err?.message || 'Failed to create Google Meet link.', 'error');
    } finally {
      setIsCreatingMeetSpace(false);
    }
  }, [formMeetAccessType, handleConnectGoogleMeet, notify]);

  const resetForm = useCallback(() => {
    setEditingSession(null);
    setShowOptionalFields(false);
    setFormCourseId(liveEnabledCourses[0]?.id || subAdminSession?.courseId || '');
    setFormTitle('');
    setFormProvider('google_meet');
    setFormMeetAccessType('OPEN');
    setFormMeetCode('');
    setFormMeetSpaceName('');
    setFormZoomLink('');
    setFormStatus('live');
    setFormScheduledDate('');
    setFormScheduledTime('');
    setFormDuration('60 mins');
    setFormDescription('');
    setFormNotifyStudents(true);
  }, [liveEnabledCourses, subAdminSession?.courseId]);

  const handleOpenCreate = () => {
    resetForm();
    setShowCreateForm(true);
  };

  const fetchDecryptedSessionUrl = useCallback(
    async (session: LiveSession): Promise<string | null> => {
      try {
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
        try {
          const adminSessId = localStorage.getItem('clipzone_admin_session_id') || '';
          const subTok = localStorage.getItem('clipzone_subadmin_token') || '';
          const devId = localStorage.getItem('clipzone_device_id') || '';
          if (adminSessId) headers['x-admin-session-id'] = adminSessId;
          if (subTok) headers['x-subadmin-token'] = subTok;
          if (subAdminSession?.code) headers['x-subadmin-code'] = subAdminSession.code;
          if (devId) headers['x-device-id'] = devId;
        } catch {}

        let encryptedZoomLink = '';
        const canClientReadSecret = Boolean(
          auth.currentUser && !auth.currentUser.isAnonymous && adminRole !== 'sub_admin'
        );
        if (canClientReadSecret) {
          const secretSnap = await getDoc(doc(db, 'live_session_secrets', session.id)).catch(() => null);
          if (secretSnap?.exists()) {
            const sData = secretSnap.data() || {};
            if (sData.encryptedZoomLink) encryptedZoomLink = String(sData.encryptedZoomLink);
          }
        }

        const decResp = await fetch('/api/live-decrypt-admin', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            sessionId: session.id,
            courseId: session.courseId,
            ...(encryptedZoomLink ? { encryptedZoomLink } : {}),
          }),
        }).catch(() => null);
        if (decResp && decResp.ok) {
          const decJson = await decResp.json().catch(() => null);
          if (decJson?.zoomLink) {
            return String(decJson.zoomLink);
          }
        }
      } catch {}
      return null;
    },
    [adminRole, subAdminSession?.code]
  );

  const handleOpenEdit = async (session: LiveSession) => {
    setEditingSession(session);
    setFormCourseId(session.courseId);
    setFormTitle(session.title);
    setFormProvider(session.provider === 'google_meet' || session.meetCode || session.meetSpaceName ? 'google_meet' : 'zoom');
    setFormMeetAccessType(session.meetAccessType || 'OPEN');
    setFormMeetCode(session.meetCode || '');
    setFormMeetSpaceName(session.meetSpaceName || '');
    setFormStatus(session.status);
    setFormScheduledDate(session.scheduledDate || '');
    setFormScheduledTime(session.scheduledTime || '');
    setFormDuration(session.durationMinutes || '60 mins');
    setFormDescription(session.description || '');
    setShowOptionalFields(
      Boolean(session.scheduledDate || session.scheduledTime || session.description || session.status === 'scheduled')
    );
    setFormNotifyStudents(false);
    setFormZoomLink('');
    setShowCreateForm(true);

    const decUrl = await fetchDecryptedSessionUrl(session);
    if (decUrl) {
      setFormZoomLink(decUrl);
      if (/meet\.google\.com/i.test(decUrl)) {
        setFormProvider('google_meet');
      }
    }
  };

  const handleOpenHostMeetLink = async (session: LiveSession) => {
    setOpeningHostId(session.id);
    try {
      const decUrl = await fetchDecryptedSessionUrl(session);
      if (decUrl) {
        setHostDirectLinkModal({ session, url: decUrl });
      } else if (session.meetCode) {
        setHostDirectLinkModal({ session, url: `https://meet.google.com/${session.meetCode}` });
      } else {
        notify('Could not unlock meeting link right now. Please sign in or edit the session.', 'error');
      }
    } finally {
      setOpeningHostId(null);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSession) return;

    const targetCourse = courses.find((c) => c.id === formCourseId) || liveEnabledCourses[0];
    if (!targetCourse) {
      notify('Live-enabled course not found.', 'error');
      return;
    }

    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      notify('Please enter a Live Session title.', 'error');
      return;
    }

    let rawLinkInput = formZoomLink.trim();
    let finalMeetCode = formMeetCode.trim();
    let finalMeetSpaceName = formMeetSpaceName.trim();

    if (formProvider === 'google_meet' && !rawLinkInput) {
      if (!getMeetAccessToken()) {
        const ok = await handleConnectGoogleMeet();
        if (!ok) return;
      }
      setIsCreatingMeetSpace(true);
      try {
        const created = await createGoogleMeetSpaceApi({ accessType: formMeetAccessType });
        rawLinkInput = created.space.meetingUri;
        finalMeetCode = created.space.meetingCode;
        finalMeetSpaceName = created.space.spaceName;
        setFormZoomLink(rawLinkInput);
        setFormMeetCode(finalMeetCode);
        setFormMeetSpaceName(finalMeetSpaceName);
      } catch (err: any) {
        if (err?.code === 'GOOGLE_MEET_REAUTH') {
          setMeetConnected(false);
        }
        notify(err?.message || 'Failed to auto-create Google Meet space.', 'error');
        return;
      } finally {
        setIsCreatingMeetSpace(false);
      }
    }

    const matchedUrl = rawLinkInput.match(/https?:\/\/\S+/i);
    const cleanLink = matchedUrl ? matchedUrl[0] : rawLinkInput;
    if (!/^https?:\/\/.+/i.test(cleanLink)) {
      notify(
        formProvider === 'google_meet'
          ? 'Please generate or paste a valid Google Meet link (https://meet.google.com/...).'
          : 'Please enter a valid Zoom / Live Meeting Link (https://...).',
        'error'
      );
      return;
    }

    const isMeetUrl = /meet\.google\.com/i.test(cleanLink);
    const resolvedProvider: 'google_meet' | 'zoom' =
      formProvider === 'google_meet' || isMeetUrl ? 'google_meet' : 'zoom';
    if (resolvedProvider === 'google_meet' && !finalMeetCode && isMeetUrl) {
      try {
        finalMeetCode = new URL(cleanLink).pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
      } catch {}
    }

    try {
      setIsSaving(true);
      await onSaveSession({
        id: editingSession?.id,
        courseId: targetCourse.id,
        courseTitle: targetCourse.title,
        title: cleanTitle,
        description: formDescription.trim() || undefined,
        scheduledDate: formScheduledDate.trim() || undefined,
        scheduledTime: formScheduledTime.trim() || undefined,
        durationMinutes: formDuration.trim() || undefined,
        status: formStatus,
        hostName: isMainAdmin
          ? 'Main Instructor'
          : subAdminSession?.name || 'Course Instructor',
        zoomLink: cleanLink,
        provider: resolvedProvider,
        meetCode: resolvedProvider === 'google_meet' ? finalMeetCode || undefined : undefined,
        meetSpaceName: resolvedProvider === 'google_meet' ? finalMeetSpaceName || undefined : undefined,
        meetAccessType: resolvedProvider === 'google_meet' ? formMeetAccessType : undefined,
        notifyStudents: formNotifyStudents
      });
      setShowCreateForm(false);
      resetForm();
    } catch (err: any) {
      notify(err?.message || 'Failed to save live meeting.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // =========================
  // RENDER: STUDENT MODE (LIVE SECTION & FULL SESSION INFORMATION)
  // =========================
  if (mode === 'student') {
    const lockedStudentName = (studentName || 'Student').trim() || 'Student';
    const liveNowCount = studentCourseSessions.filter((s) => s.status === 'live').length;
    const scheduledCount = studentCourseSessions.filter((s) => s.status === 'scheduled').length;
    const endedCount = studentCourseSessions.filter((s) => s.status === 'ended').length;

    const formatAccessLabel = (accessType?: string) => {
      if (accessType === 'RESTRICTED') return 'Restricted (Invited Only)';
      if (accessType === 'TRUSTED') return 'Trusted Google Account';
      return 'Open Course Access';
    };

    return (
      <div className="space-y-4 text-left">
        {/* Live Section Overview Strip */}
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-black uppercase tracking-wider">
              <Radio className={`w-3.5 h-3.5 ${liveNowCount > 0 ? 'animate-pulse text-emerald-400' : 'text-rose-400'}`} />
              Live Sessions ({studentCourseSessions.length})
            </span>
            {liveNowCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {liveNowCount} Live Now
              </span>
            )}
            {scheduledCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] font-bold">
                <Calendar className="w-3 h-3" />
                {scheduledCount} Upcoming
              </span>
            )}
            {endedCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 text-[11px] font-semibold">
                {endedCount} Completed
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 bg-zinc-900/90 border border-zinc-800 px-3 py-1.5 rounded-xl self-start sm:self-auto">
            <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>Joined As:</span>
            <span className="font-bold text-zinc-100 truncate max-w-[180px]">{lockedStudentName}</span>
          </div>
        </div>

        {/* Sessions List */}
        {studentCourseSessions.length > 0 ? (
          <div className="space-y-3">
            {studentCourseSessions.map((session) => {
              const isLive = session.status === 'live';
              const isScheduled = session.status === 'scheduled';
              const isEnded = session.status === 'ended';
              const isResolving = Boolean(resolvingIds[session.id]);
              const isMeetSession =
                session.provider === 'google_meet' ||
                Boolean(session.meetCode || session.meetSpaceName);
              const dateDisplay =
                session.scheduledDate || (isLive ? 'Today (Live Now)' : 'To be announced');
              const timeDisplay =
                session.scheduledTime || (isLive ? 'In Progress' : 'Check instructor update');
              const durationDisplay = session.durationMinutes || '60 mins';
              const hostDisplay = session.hostName || 'Course Instructor';

              return (
                <div
                  key={session.id}
                  className={`rounded-2xl p-4 sm:p-5 border transition space-y-4 ${
                    isLive
                      ? 'bg-zinc-950 border-emerald-500/50 shadow-lg shadow-emerald-950/20'
                      : isScheduled
                      ? 'bg-zinc-950/90 border-zinc-800 hover:border-blue-500/40'
                      : 'bg-zinc-950/50 border-zinc-900 opacity-80'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isLive && (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            <Radio className="w-3 h-3 animate-pulse" />
                            Live Now
                          </span>
                        )}
                        {isScheduled && (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            <Calendar className="w-3 h-3" />
                            Scheduled
                          </span>
                        )}
                        {isEnded && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">
                            <CheckCircle2 className="w-3 h-3" />
                            Ended
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                            isMeetSession
                              ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                          }`}
                        >
                          <Video className="w-3 h-3" />
                          {isMeetSession ? 'Google Meet' : 'Zoom Live'}
                        </span>
                        {isMeetSession && session.meetAccessType && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-300 border border-zinc-700">
                            <ShieldCheck className="w-3 h-3 text-teal-400" />
                            {formatAccessLabel(session.meetAccessType)}
                          </span>
                        )}
                      </div>

                      <h6 className="text-base sm:text-lg font-black text-white leading-snug">
                        {session.title}
                      </h6>

                      {session.description && (
                        <p className="text-xs sm:text-[13px] text-zinc-300 leading-relaxed whitespace-pre-line">
                          {session.description}
                        </p>
                      )}
                    </div>

                    {/* Primary Join Action */}
                    <div className="shrink-0 flex items-center justify-end">
                      {isEnded ? (
                        <span className="px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-500 text-xs font-bold">
                          Session Ended
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isResolving}
                          onClick={() => handleJoinInsideWebsite(session)}
                          title={isMeetSession ? 'Join Google Meet' : 'Join Live Session'}
                          className={`w-full sm:w-auto px-6 py-3 rounded-xl font-black text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-lg cursor-pointer select-none active:scale-95 disabled:opacity-60 ${
                            isLive
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/25'
                              : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/25'
                          }`}
                        >
                          {isResolving ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4 fill-current" />
                          )}
                          <span>
                            {isResolving
                              ? 'Joining...'
                              : isMeetSession
                              ? 'Join Google Meet'
                              : 'Join Class'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Detailed Live Session Information Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-zinc-800/80 text-xs">
                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-xl px-3 py-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-blue-400" />
                        Date
                      </span>
                      <p className="text-zinc-100 font-bold mt-0.5 truncate">{dateDisplay}</p>
                    </div>

                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-xl px-3 py-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-400" />
                        Time
                      </span>
                      <p className="text-zinc-100 font-bold mt-0.5 truncate">{timeDisplay}</p>
                    </div>

                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-xl px-3 py-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-emerald-400" />
                        Duration
                      </span>
                      <p className="text-zinc-100 font-bold mt-0.5 truncate">{durationDisplay}</p>
                    </div>

                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-xl px-3 py-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                        <Users className="w-3 h-3 text-purple-400" />
                        Instructor
                      </span>
                      <p className="text-zinc-100 font-bold mt-0.5 truncate">{hostDisplay}</p>
                    </div>
                  </div>
                </div>
              );
            })}
            {hasMore && onLoadMore && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={isLoadingMore}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-blue-300 text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMore ? 'animate-spin' : ''}`} />
                  <span>{isLoadingMore ? 'Loading more sessions...' : 'Load More Sessions'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-10 bg-zinc-950/80 rounded-2xl border border-zinc-800 p-6 space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 text-blue-400 flex items-center justify-center mx-auto">
              <Video className="w-5 h-5" />
            </div>
            <h5 className="text-sm font-bold text-zinc-200">
              No Live Session Scheduled Yet
            </h5>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto leading-relaxed">
              This course includes Live Classes. As soon as your instructor schedules or starts a session, its schedule, topic, instructor details, and Join button will appear here.
            </p>
          </div>
        )}

        {/* IN-WEBSITE EMBEDDED ZOOM CLASSROOM MODAL */}
        {activeClassroom && (
          <div
            className="fixed inset-0 z-[9999] bg-black flex flex-col"
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Slim Classroom Top Bar */}
            <div className="h-12 px-3 sm:px-5 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live
                </span>
                <p className="text-xs sm:text-sm font-black text-white truncate">
                  {activeClassroom.session.title}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-zinc-300 bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-lg max-w-[180px] truncate">
                  <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="truncate">{lockedStudentName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIframeLoading(true);
                    setActiveClassroom((prev) =>
                      prev ? { ...prev, nonce: Date.now() } : null
                    );
                  }}
                  title="Reload Live Classroom"
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveClassroom(null)}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition flex items-center gap-1 cursor-pointer shadow-md shadow-rose-600/25 active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>

            {/* Embedded Live Meeting Frame */}
            <div className="flex-1 relative w-full h-full bg-black overflow-hidden">
              {iframeLoading && (
                <div className="absolute inset-0 z-10 bg-zinc-950 flex flex-col items-center justify-center gap-2.5 p-6 text-center pointer-events-none">
                  <RefreshCw className="w-7 h-7 animate-spin text-blue-400" />
                  <p className="text-sm font-black text-white">
                    Opening Live Class...
                  </p>
                  <p className="text-xs text-zinc-400 max-w-xs">
                    Name: <strong className="text-white">{lockedStudentName}</strong>
                  </p>
                </div>
              )}

              <iframe
                key={`${activeClassroom.session.id}-${activeClassroom.nonce}`}
                src={activeClassroom.embedSrc}
                title={activeClassroom.session.title}
                onLoad={() => setIframeLoading(false)}
                allow="camera *; microphone *; display-capture *; autoplay *; clipboard-write *; fullscreen *"
                allowFullScreen
                referrerPolicy="no-referrer"
                className="w-full h-full border-0 bg-black"
              />
            </div>
          </div>
        )}
        {/* STUDENT GOOGLE MEET LAUNCH MODAL */}
        {activeMeetJoin && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="bg-zinc-950 border border-emerald-500/40 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Enrollment Verified • Google Meet
                  </span>
                  <h3 className="text-lg font-black text-white pt-1">{activeMeetJoin.session.title}</h3>
                  <p className="text-xs text-zinc-400">{activeMeetJoin.session.courseTitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMeetJoin(null)}
                  className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400 font-semibold">Student Name</span>
                  <span className="font-bold text-white truncate max-w-[200px]">{lockedStudentName}</span>
                </div>
                {activeMeetJoin.meetCode && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400 font-semibold">Google Meet Code</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(activeMeetJoin.meetCode || '').then(() => {
                          setStudentCopiedCode(true);
                          setTimeout(() => setStudentCopiedCode(false), 1800);
                        });
                      }}
                      className="font-mono font-black text-emerald-300 hover:text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{activeMeetJoin.meetCode}</span>
                      {studentCopiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Click <strong>Open Google Meet</strong> below to launch your live class in Google Meet or your browser.
              </p>

              <div className="flex flex-col gap-2">
                <a
                  href={activeMeetJoin.directUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black flex items-center justify-center gap-2 shadow-xl shadow-emerald-900/30 transition"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Google Meet</span>
                </a>
                <button
                  type="button"
                  onClick={() => setActiveMeetJoin(null)}
                  className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================
  // RENDER: MANAGER MODE (SUB-ADMIN / MAIN ADMIN)
  // =========================
  return (
    <div className="space-y-6 text-left">
      {/* Top Action Header + Google Meet Connection Status */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Video className="w-3 h-3" />
                Google Meet &amp; Live Classroom
              </span>
              {!isMainAdmin && subAdminSession && (
                <span className="text-[11px] font-bold text-zinc-400">
                  {liveEnabledCourses.length > 1 ? (
                    <>
                      Live Courses: <strong className="text-white">{liveEnabledCourses.length}</strong>
                    </>
                  ) : (
                    <>
                      Course: <strong className="text-white">{liveEnabledCourses[0]?.title || subAdminSession.courseTitle}</strong>
                    </>
                  )}
                </span>
              )}
            </div>
            <h4 className="text-base sm:text-lg font-black text-white">
              Live Sessions Management ({managerSessions.length})
            </h4>
            <p className="text-xs text-zinc-400">
              Generate a Google Meet link in one click or paste any Zoom / Live URL — enrolled students get notified automatically and can join cleanly.
            </p>
          </div>

          {liveEnabledCourses.length > 0 && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xs sm:text-sm px-5 py-3 rounded-xl shadow-lg shadow-blue-600/20 transition flex items-center gap-2 cursor-pointer shrink-0 active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Create Session</span>
            </button>
          )}
        </div>

        {/* Google Meet OAuth Banner */}
        <div className="pt-3 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {meetConnected ? (
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Google Meet connected as <strong className="text-white">{meetUserEmail || 'Google Account'}</strong>
              </span>
            </div>
          ) : (
            <div className="text-xs text-zinc-300">
              <strong className="text-white">Google Meet Account Not Connected:</strong> Sign in with Google to auto-create Meet links, inspect active calls, and manage room access settings.
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <GoogleSignInButton
              compact
              onClick={handleConnectGoogleMeet}
              disabled={isConnectingGoogle}
              label={
                isConnectingGoogle
                  ? 'Connecting...'
                  : meetConnected
                  ? 'Switch Account'
                  : 'Sign in with Google'
              }
            />
            {meetConnected && (
              <button
                type="button"
                onClick={handleDisconnectGoogleMeet}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span>Disconnect</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty live-enabled course warning for Main Admin */}
      {liveEnabledCourses.length === 0 && (
        <div className="bg-zinc-950 border border-amber-500/30 rounded-2xl p-6 text-center space-y-2">
          <Video className="w-8 h-8 text-amber-400 mx-auto" />
          <h5 className="text-sm font-black text-white">
            Live Class is not enabled on any course
          </h5>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            First turn on &quot;Include Live Session&quot; when creating or editing a course from Main Admin.
          </p>
        </div>
      )}

      {/* Simplified Create / Edit Meeting Form */}
      {showCreateForm && liveEnabledCourses.length > 0 && (
        <div className="bg-zinc-950 border border-blue-500/40 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h5 className="text-sm sm:text-base font-black text-white">
              {editingSession ? 'Update Live Meeting' : 'Create Live Session'}
            </h5>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                resetForm();
              }}
              className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step 1: Provider Switcher (Google Meet / Zoom Link) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setFormProvider('google_meet')}
              className={`text-left px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                formProvider === 'google_meet'
                  ? 'bg-emerald-600/15 border-emerald-500 text-white'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="text-xs font-black flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-emerald-400" />
                <span>Google Meet (Auto-Create &amp; Settings)</span>
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                Generate Meet link automatically &amp; control who can join
              </div>
            </button>
            <button
              type="button"
              onClick={() => setFormProvider('zoom')}
              className={`text-left px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                formProvider === 'zoom'
                  ? 'bg-blue-600/15 border-blue-500 text-white'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="text-xs font-black flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-blue-400" />
                <span>Zoom / Custom Link</span>
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                Start a Zoom meeting or paste any custom meeting URL
              </div>
            </button>
          </div>

          {formProvider === 'google_meet' ? (
            <div className="bg-zinc-900/90 border border-emerald-500/30 rounded-xl px-3.5 py-3 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-black text-white">
                    1. Google Meet Space Generator
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Choose room access type and click Generate, or submit directly to auto-create.
                  </p>
                </div>

                {!meetConnected ? (
                  <GoogleSignInButton
                    compact
                    onClick={handleConnectGoogleMeet}
                    disabled={isConnectingGoogle}
                    label={isConnectingGoogle ? 'Connecting...' : 'Sign in with Google'}
                  />
                ) : (
                  <button
                    type="button"
                    disabled={isCreatingMeetSpace}
                    onClick={handleGenerateGoogleMeetSpace}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-black px-3.5 py-2 rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCreatingMeetSpace ? 'animate-spin' : ''}`} />
                    <span>{isCreatingMeetSpace ? 'Generating...' : formMeetCode ? 'Regenerate Meet Link' : 'Generate Google Meet Link'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                    Room Access Setting
                  </label>
                  <select
                    value={formMeetAccessType}
                    onChange={(e) => setFormMeetAccessType(e.target.value as 'OPEN' | 'TRUSTED' | 'RESTRICTED')}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-500"
                  >
                    <option value="OPEN">OPEN — Students join directly</option>
                    <option value="TRUSTED">TRUSTED — Invited / Workspace</option>
                    <option value="RESTRICTED">RESTRICTED — Host must admit</option>
                  </select>
                </div>
                {formMeetCode && (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[9px] font-black uppercase text-zinc-500">Generated Code</div>
                      <div className="text-xs font-mono font-black text-emerald-300">{formMeetCode}</div>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                      Ready
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl px-3.5 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-zinc-300 font-semibold">
                  1. Start a Zoom meeting and copy the link:
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <a
                    href="https://zoom.us/start/videomeeting"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1"
                  >
                    <Radio className="w-3 h-3" />
                    <span>Start Zoom</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://zoom.us/meeting/schedule"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1"
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Schedule</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://zoom.us/profile/setting?tab=meeting"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition inline-flex items-center gap-1"
                    title="Turn off Waiting Room once in Zoom Settings so students enter directly without Admit"
                  >
                    <span>Zoom Settings</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <p className="text-[11px] text-amber-300/90 leading-snug">
                For Direct Join (without waiting for host approval), keep <strong>Waiting Room OFF</strong> in Zoom (inside the meeting: uncheck <em>Security → Enable Waiting Room</em>).
              </p>
            </div>
          )}

          {/* Step 2: Essential Fields */}
          <form onSubmit={handleSubmitForm} className="space-y-3.5">
            {/* Session Title */}
            <div>
              <label className="block text-[10px] font-black uppercase text-blue-400 mb-1">
                Session Title *
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Live Class 1: AI Workflow Q&A"
                className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white outline-hidden placeholder-zinc-500"
              />
            </div>

            {/* Meeting Link (Protected) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[10px] font-black uppercase text-blue-400">
                  {formProvider === 'google_meet'
                    ? '2. Google Meet Link (Auto-filled or Paste)'
                    : '2. Paste Zoom / Meeting Link *'}
                </label>
                <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Hidden from students
                </span>
              </div>
              <input
                type="url"
                required={formProvider !== 'google_meet'}
                value={formZoomLink}
                onChange={(e) => setFormZoomLink(e.target.value)}
                placeholder={
                  formProvider === 'google_meet'
                    ? 'Click "Generate Google Meet Link" above or leave blank to auto-create on save'
                    : 'https://us02web.zoom.us/j/1234567890?pwd=...'
                }
                className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white outline-hidden placeholder-zinc-500"
              />
            </div>

            <div className={`grid grid-cols-1 ${(isMainAdmin || liveEnabledCourses.length > 1) ? 'sm:grid-cols-2' : ''} gap-3`}>
              {(isMainAdmin || liveEnabledCourses.length > 1) && (
                <div>
                  <label className="block text-[10px] font-black uppercase text-blue-400 mb-1">
                    Course *
                  </label>
                  <select
                    value={formCourseId}
                    onChange={(e) => setFormCourseId(e.target.value)}
                    required
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-hidden"
                  >
                    {liveEnabledCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-black uppercase text-blue-400 mb-1">
                  Status *
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => {
                    const val = e.target.value as 'live' | 'scheduled' | 'ended';
                    setFormStatus(val);
                    if (val === 'scheduled') setShowOptionalFields(true);
                  }}
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white outline-hidden"
                >
                  <option value="live">Live Now</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="ended">Ended</option>
                </select>
              </div>
            </div>

            {/* Collapsible Optional Schedule & Notes */}
            <div>
              <button
                type="button"
                onClick={() => setShowOptionalFields((v) => !v)}
                className="text-[11px] font-bold text-zinc-400 hover:text-blue-400 transition cursor-pointer"
              >
                {showOptionalFields ? '− Hide Date / Time / Notes' : '+ Add Date, Time or Notes (Optional)'}
              </button>

              {showOptionalFields && (
                <div className="mt-2.5 space-y-3 bg-zinc-900/60 border border-zinc-800 rounded-xl p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={formScheduledDate}
                        onChange={(e) => setFormScheduledDate(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                        Time
                      </label>
                      <input
                        type="time"
                        value={formScheduledTime}
                        onChange={(e) => setFormScheduledTime(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                        Duration
                      </label>
                      <input
                        type="text"
                        value={formDuration}
                        onChange={(e) => setFormDuration(e.target.value)}
                        placeholder="60 mins"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3 py-2 text-xs text-white outline-hidden"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="Topics covered in this live class..."
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-white outline-hidden placeholder-zinc-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Notify Course Students Checkbox */}
            <label className="flex items-center gap-2.5 bg-zinc-900/90 border border-zinc-800 rounded-xl px-3.5 py-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formNotifyStudents}
                onChange={(e) => setFormNotifyStudents(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-700 text-blue-600 focus:ring-blue-500 bg-black"
              />
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                Send notification to course students
              </span>
            </label>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black text-xs sm:text-sm py-3 px-4 rounded-xl shadow-lg shadow-blue-600/20 transition cursor-pointer flex items-center justify-center gap-2"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingSession ? 'Update Meeting' : 'Create Meeting'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setShowCreateForm(false);
                  resetForm();
                }}
                className="px-4 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sessions List for Manager */}
      {managerSessions.length > 0 ? (
        <div className="space-y-3">
          {managerSessions.map((session) => {
            const isLive = session.status === 'live';
            const isScheduled = session.status === 'scheduled';
            const isEnded = session.status === 'ended';
            const isMeetSession =
              session.provider === 'google_meet' ||
              Boolean(session.meetCode || session.meetSpaceName);

            return (
              <div
                key={session.id}
                className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {isLive && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <Radio className="w-3 h-3 animate-pulse" />
                          Live Now
                        </span>
                      )}
                      {isScheduled && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30">
                          <Calendar className="w-3 h-3" />
                          Scheduled
                        </span>
                      )}
                      {isEnded && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">
                          Ended
                        </span>
                      )}
                      {isMeetSession && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-teal-500/15 text-teal-300 border border-teal-500/30">
                          <Video className="w-3 h-3" />
                          Google Meet
                        </span>
                      )}
                      {session.meetAccessType && (
                        <span className="inline-flex items-center text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-300 border border-zinc-700">
                          {session.meetAccessType}
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-zinc-400 truncate">
                        {session.courseTitle}
                      </span>
                    </div>
                    <h5 className="text-sm sm:text-base font-black text-white truncate">
                      {session.title}
                    </h5>
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400 flex-wrap">
                      {session.meetCode && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(session.meetCode || '').then(() => {
                              setManagerCopiedId(session.id);
                              setTimeout(() => setManagerCopiedId(null), 1600);
                            });
                          }}
                          className="font-mono font-bold text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Code: {session.meetCode}</span>
                          {managerCopiedId === session.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        </button>
                      )}
                      {session.scheduledDate && <span>📅 {session.scheduledDate}</span>}
                      {session.scheduledTime && <span>⏰ {session.scheduledTime}</span>}
                      {session.durationMinutes && <span>⏱️ {session.durationMinutes}</span>}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {isMeetSession && (
                      <>
                        <button
                          type="button"
                          disabled={openingHostId === session.id}
                          onClick={() => handleOpenHostMeetLink(session)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black px-3 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1 disabled:opacity-60"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{openingHostId === session.id ? 'Opening...' : 'Open Meet'}</span>
                        </button>
                        {(session.meetSpaceName || session.meetCode) && (
                          <button
                            type="button"
                            onClick={() => setInspectMeetSession(session)}
                            className="bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                          >
                            <Settings className="w-3 h-3" />
                            <span>Meet Settings</span>
                          </button>
                        )}
                      </>
                    )}

                    {onUpdateStatus && (
                      <>
                        {!isLive && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(session, 'live')}
                            className="bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer"
                          >
                            Set Live
                          </button>
                        )}
                        {!isEnded && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(session, 'ended')}
                            className="bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer"
                          >
                            End
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(session)}
                      className="bg-zinc-900 hover:bg-zinc-800 text-blue-300 border border-zinc-700 text-[11px] font-bold px-3 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>

                    {onDeleteSession && (
                      confirmDeleteId === session.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === session.id}
                            onClick={async () => {
                              try {
                                setDeletingId(session.id);
                                await onDeleteSession(session.id);
                                setConfirmDeleteId(null);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            className="bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black px-2.5 py-1.5 rounded-xl cursor-pointer"
                          >
                            {deletingId === session.id ? '...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="bg-zinc-800 text-zinc-300 text-[11px] font-bold px-2.5 py-1.5 rounded-xl cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(session.id)}
                          className="bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800/60 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {hasMore && onLoadMore && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-blue-300 text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMore ? 'animate-spin' : ''}`} />
                <span>{isLoadingMore ? 'Loading more sessions...' : 'Load More Live Sessions'}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        liveEnabledCourses.length > 0 && !showCreateForm && (
          <div className="bg-zinc-950 border border-dashed border-zinc-800 rounded-2xl p-8 text-center space-y-3">
            <Users className="w-8 h-8 text-zinc-600 mx-auto" />
            <p className="text-xs font-bold text-zinc-300">
              No Live Sessions created yet
            </p>
            <p className="text-[11px] text-zinc-500 max-w-sm mx-auto">
              Click the &quot;Create Session&quot; button above to generate a Google Meet link or paste a custom meeting URL.
            </p>
          </div>
        )
      )}

      {/* Host Direct Google Meet Launch Modal */}
      {hostDirectLinkModal && (
        <div className="fixed inset-0 z-[5400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-zinc-950 border border-emerald-500/40 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-black uppercase text-emerald-400">Host Launch</span>
                <h5 className="text-base font-black text-white mt-0.5">{hostDirectLinkModal.session.title}</h5>
              </div>
              <button
                type="button"
                onClick={() => setHostDirectLinkModal(null)}
                className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-200 break-all">
              {hostDirectLinkModal.url}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={hostDirectLinkModal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Launch Google Meet</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(hostDirectLinkModal.url).then(() => {
                    notify('Meeting link copied!', 'success');
                  });
                }}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Google Meet Space Inspector & Settings Modal */}
      {inspectMeetSession && (
        <GoogleMeetSpaceModal
          title={inspectMeetSession.title}
          spaceIdentifier={
            inspectMeetSession.meetSpaceName || inspectMeetSession.meetCode || ''
          }
          onClose={() => setInspectMeetSession(null)}
          showToast={notify}
        />
      )}
    </div>
  );
};

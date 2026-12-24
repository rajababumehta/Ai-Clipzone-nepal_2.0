import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Video,
  Plus,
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
  ShieldCheck,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isFirestoreQuotaCooldownActive, reportFirestoreNonFatal, OperationType } from '../firebase';
import { Course, LiveClassJoinResponse, LiveSession, SubAdminAccount } from '../types';
import { getSubAdminCourseIds } from '../utils/subAdminCourses';
import { LiveClassroomModal } from './LiveClassroomModal';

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
  provider?: 'builtin' | 'google_meet' | 'zoom' | 'custom';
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
  // LIVE ROOM STATE & TOKEN RESOLUTION (100% IN-APP, ZERO EXTERNAL REDIRECTS)
  // =========================
  interface ResolvedJoinPass {
    liveClassId: string;
    roomToken: string;
    participantName: string;
    participantRole: 'mentor' | 'student';
    instructorName: string;
    title: string;
    courseTitle: string;
    provider: 'builtin' | 'zoom';
    embedUrl?: string;
    directUrl?: string;
    meetCode?: string;
  }
  const [launchPasses, setLaunchPasses] = useState<Record<string, ResolvedJoinPass>>({});
  const [resolvingIds, setResolvingIds] = useState<Record<string, boolean>>({});
  const [activeClassroom, setActiveClassroom] = useState<{
    session: LiveSession;
    embedSrc: string;
    nonce: number;
  } | null>(null);
  const [activeLiveRoom, setActiveLiveRoom] = useState<LiveClassJoinResponse | null>(null);
  const [iframeLoading, setIframeLoading] = useState(false);
  const inFlightRef = useRef<Record<string, boolean>>({});
  const decryptedUrlCacheRef = useRef<Record<string, { url: string; at: number }>>({});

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

  const isMainAdmin = adminRole === 'main_admin';

  const resolveOpaqueJoinPass = useCallback(
    async (session: LiveSession): Promise<ResolvedJoinPass | null> => {
      if (inFlightRef.current[session.id]) return null;
      inFlightRef.current[session.id] = true;
      try {
        setResolvingIds((prev) => ({ ...prev, [session.id]: true }));
        const fallbackDisplayName =
          mode === 'manager'
            ? isMainAdmin
              ? session.hostName || 'Main Instructor'
              : subAdminSession?.name || session.hostName || 'Course Instructor'
            : (studentName || 'Student').trim() || 'Student';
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
          subAdminCode = localStorage.getItem('clipzone_subadmin_code') || subAdminSession?.code || '';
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
            studentName: fallbackDisplayName,
            sessionTitle: session.title,
            courseTitle: session.courseTitle,
            provider: session.provider,
          }),
        });

        if (resp.ok) {
          const respData = await resp.json().catch(() => null);
          const resolvedEmbed = respData?.embedUrl || respData?.launchUrl || '';
          const resolvedDirect = respData?.directUrl || resolvedEmbed;
          const resolvedToken = String(respData?.roomToken || '');
          if (resolvedToken || resolvedEmbed) {
            const pass: ResolvedJoinPass = {
              liveClassId: String(respData?.liveClassId || session.id),
              roomToken: resolvedToken,
              participantName: String(respData?.participantName || fallbackDisplayName),
              participantRole: respData?.participantRole === 'mentor' ? 'mentor' : 'student',
              instructorName: String(respData?.instructorName || session.hostName || 'HamroLms Mentor'),
              title: String(respData?.title || session.title),
              courseTitle: String(respData?.courseTitle || session.courseTitle),
              provider: respData?.provider === 'zoom' && resolvedEmbed ? 'zoom' : 'builtin',
              ...(resolvedEmbed ? { embedUrl: resolvedEmbed } : {}),
              ...(resolvedDirect ? { directUrl: resolvedDirect } : {}),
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
    [mode, isMainAdmin, subAdminSession?.code, subAdminSession?.name, studentName]
  );

  // Clear cached passes every 10 minutes so tokens stay fresh
  useEffect(() => {
    const interval = setInterval(() => {
      setLaunchPasses({});
    }, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const openSessionInApp = useCallback(
    async (session: LiveSession) => {
      let pass: ResolvedJoinPass | undefined = launchPasses[session.id];
      if (!pass) {
        const resolved = await resolveOpaqueJoinPass(session);
        pass = resolved || undefined;
      }
      if (!pass) {
        notify('Live classroom could not be opened right now. Please try again.', 'error');
        return;
      }

      if (pass.provider === 'zoom' && pass.embedUrl) {
        setIframeLoading(true);
        setActiveClassroom({ session, embedSrc: pass.embedUrl, nonce: Date.now() });
        return;
      }

      if (pass.roomToken) {
        setActiveLiveRoom({
          success: true,
          liveClassId: pass.liveClassId,
          provider: 'builtin',
          title: pass.title,
          courseTitle: pass.courseTitle,
          joinUrl: '',
          meetingId: pass.meetCode || `ROOM-${pass.liveClassId.slice(0, 6).toUpperCase()}`,
          passcode: '',
          scheduledStartAt: session.createdAt || Date.now(),
          scheduledEndAt: (session.createdAt || Date.now()) + 60 * 60_000,
          durationMinutes: 60,
          registeredCount: 0,
          maxCapacity: 200,
          roomToken: pass.roomToken,
          participantName: pass.participantName,
          participantRole: pass.participantRole,
          instructorName: pass.instructorName,
        });
        return;
      }

      notify('Live classroom room token is unavailable. Please contact your instructor.', 'error');
    },
    [launchPasses, resolveOpaqueJoinPass, notify]
  );

  const handleJoinInsideWebsite = async (session: LiveSession) => {
    await openSessionInApp(session);
  };

  // =========================
  // MANAGER MODE STATE (SUB-ADMIN / MAIN ADMIN)
  // =========================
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
  const [formProvider, setFormProvider] = useState<'builtin' | 'zoom'>('builtin');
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
  const [openingHostId, setOpeningHostId] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'manager' && !formCourseId && liveEnabledCourses.length > 0) {
      setFormCourseId(liveEnabledCourses[0].id);
    }
  }, [mode, formCourseId, liveEnabledCourses]);

  const resetForm = useCallback(() => {
    setEditingSession(null);
    setShowOptionalFields(false);
    setFormCourseId(liveEnabledCourses[0]?.id || subAdminCourseIds[0] || '');
    setFormTitle('');
    setFormProvider('builtin');
    setFormZoomLink('');
    setFormStatus('live');
    setFormScheduledDate('');
    setFormScheduledTime('');
    setFormDuration('60 mins');
    setFormDescription('');
    setFormNotifyStudents(true);
  }, [liveEnabledCourses, subAdminCourseIds]);

  const handleOpenCreate = () => {
    resetForm();
    setShowCreateForm(true);
  };

  const fetchDecryptedSessionUrl = useCallback(
    async (session: LiveSession): Promise<string | null> => {
      const cached = decryptedUrlCacheRef.current[session.id];
      if (cached && Date.now() - cached.at < 15 * 60 * 1000) {
        return cached.url;
      }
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
          auth.currentUser &&
            !auth.currentUser.isAnonymous &&
            adminRole !== 'sub_admin' &&
            !isFirestoreQuotaCooldownActive()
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
            const url = String(decJson.zoomLink);
            decryptedUrlCacheRef.current[session.id] = { url, at: Date.now() };
            return url;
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
    setFormProvider(session.provider === 'zoom' ? 'zoom' : 'builtin');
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

    if (session.provider === 'zoom') {
      const decUrl = await fetchDecryptedSessionUrl(session);
      if (decUrl && /^https?:\/\//i.test(decUrl) && !/meet\.google\.com/i.test(decUrl)) {
        setFormZoomLink(decUrl);
      }
    }
  };

  const handleStartHostClassroom = async (session: LiveSession) => {
    setOpeningHostId(session.id);
    try {
      await openSessionInApp(session);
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

    let finalLink = 'builtin://in-app-room';
    if (formProvider === 'zoom') {
      const rawLinkInput = formZoomLink.trim();
      const matchedUrl = rawLinkInput.match(/https?:\/\/\S+/i);
      const cleanLink = matchedUrl ? matchedUrl[0] : rawLinkInput;
      if (!/^https?:\/\/.+/i.test(cleanLink)) {
        notify('Please enter a valid Zoom / Embed Meeting Link (https://...).', 'error');
        return;
      }
      finalLink = cleanLink;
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
        zoomLink: finalLink,
        provider: formProvider,
        notifyStudents: formNotifyStudents,
      });
      setShowCreateForm(false);
      resetForm();
    } catch (err: any) {
      notify(err?.message || 'Failed to save live session.', 'error');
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
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border bg-teal-500/15 text-teal-300 border-teal-500/30">
                          <Video className="w-3 h-3" />
                          In-App Live Classroom
                        </span>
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
                          title="Join Live Classroom Inside App"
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
                            {isResolving ? 'Opening Room...' : 'Join Live Class'}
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
        {/* IN-APP BUILT-IN LIVE CLASSROOM MODAL (ZERO EXTERNAL REDIRECTS) */}
        {activeLiveRoom && (
          <LiveClassroomModal
            session={activeLiveRoom}
            onClose={() => setActiveLiveRoom(null)}
            showToast={notify}
          />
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
                In-App Live Classroom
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
              Start and host live video/audio classes right inside this app — students join directly here without leaving the website or opening external apps.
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
              {editingSession ? 'Update Live Session' : 'Create Live Session'}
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

          {/* Step 1: Classroom Mode Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setFormProvider('builtin')}
              className={`text-left px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                formProvider === 'builtin'
                  ? 'bg-emerald-600/15 border-emerald-500 text-white'
                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="text-xs font-black flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-emerald-400" />
                <span>In-App Live Classroom (Recommended)</span>
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                Runs 100% inside this app — camera, mic, screen share &amp; live chat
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
                <span>Embedded Zoom / Custom URL</span>
              </div>
              <div className="text-[10px] opacity-80 mt-0.5">
                Optional: embed a Zoom Web Client or custom iframe URL inside app
              </div>
            </button>
          </div>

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

            {formProvider === 'zoom' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-black uppercase text-blue-400">
                    Embedded Zoom / Custom Link *
                  </label>
                  <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Hidden from students
                  </span>
                </div>
                <input
                  type="url"
                  required
                  value={formZoomLink}
                  onChange={(e) => setFormZoomLink(e.target.value)}
                  placeholder="https://us02web.zoom.us/j/1234567890?pwd=..."
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white outline-hidden placeholder-zinc-500"
                />
              </div>
            )}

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
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-teal-500/15 text-teal-300 border border-teal-500/30">
                        <Video className="w-3 h-3" />
                        In-App Room
                      </span>
                      <span className="text-[11px] font-bold text-zinc-400 truncate">
                        {session.courseTitle}
                      </span>
                    </div>
                    <h5 className="text-sm sm:text-base font-black text-white truncate">
                      {session.title}
                    </h5>
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400 flex-wrap">
                      {session.scheduledDate && <span>📅 {session.scheduledDate}</span>}
                      {session.scheduledTime && <span>⏰ {session.scheduledTime}</span>}
                      {session.durationMinutes && <span>⏱️ {session.durationMinutes}</span>}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {!isEnded && (
                      <button
                        type="button"
                        disabled={openingHostId === session.id}
                        onClick={() => handleStartHostClassroom(session)}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black px-3 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1 disabled:opacity-60"
                      >
                        <Video className="w-3 h-3" />
                        <span>{openingHostId === session.id ? 'Opening...' : 'Start Live Class (In-App)'}</span>
                      </button>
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
              Click the &quot;Create Session&quot; button above to start an in-app Live Classroom for your course.
            </p>
          </div>
        )
      )}

      {/* IN-APP EMBEDDED ZOOM / CUSTOM URL CLASSROOM MODAL FOR HOST */}
      {activeClassroom && (
        <div
          className="fixed inset-0 z-[9999] bg-black flex flex-col"
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="h-12 px-3 sm:px-5 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Host
              </span>
              <p className="text-xs sm:text-sm font-black text-white truncate">
                {activeClassroom.session.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveClassroom(null)}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Leave</span>
            </button>
          </div>
          <div className="flex-1 relative w-full h-full bg-black overflow-hidden">
            {iframeLoading && (
              <div className="absolute inset-0 z-10 bg-zinc-950 flex flex-col items-center justify-center gap-2.5 p-6 text-center pointer-events-none">
                <RefreshCw className="w-7 h-7 animate-spin text-blue-400" />
                <p className="text-sm font-black text-white">Opening Live Class...</p>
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

      {/* IN-APP BUILT-IN LIVE CLASSROOM MODAL FOR HOST / INSTRUCTOR */}
      {activeLiveRoom && (
        <LiveClassroomModal
          session={activeLiveRoom}
          onClose={() => setActiveLiveRoom(null)}
          showToast={notify}
        />
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import {
  Video,
  X,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  Settings,
  PhoneOff,
  AlertTriangle,
  Radio,
  Clock,
} from 'lucide-react';
import {
  endGoogleMeetConferenceApi,
  fetchGoogleMeetSpaceDetails,
  GoogleMeetSpaceDetailsResponse,
  updateGoogleMeetSpaceSettingsApi,
} from '../utils/liveClassApi';
import {
  getMeetAccessToken,
  signInWithGoogleForMeet,
} from '../utils/googleMeetOAuth';
import { formatGoogleSignInErrorMessage } from '../utils/authHelpers';

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}> = ({ onClick, disabled, label = 'Sign in with Google', compact = false }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`inline-flex items-center justify-center gap-2.5 rounded-xl bg-white hover:bg-zinc-100 active:bg-zinc-200 text-zinc-900 font-bold border border-zinc-300 shadow-sm transition cursor-pointer disabled:opacity-60 ${
      compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2.5 text-xs'
    }`}
  >
    <svg className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
    <span>{label}</span>
  </button>
);

interface GoogleMeetSpaceModalProps {
  title: string;
  spaceIdentifier: string; // spaces/xxx, abc-defg-hij, or https://meet.google.com/abc-defg-hij
  liveClassId?: string;
  onClose: () => void;
  onSpaceUpdated?: (updated: {
    spaceName: string;
    meetingUri: string;
    meetingCode: string;
    accessType?: 'OPEN' | 'TRUSTED' | 'RESTRICTED';
    entryPointAccess?: 'ALL' | 'CREATOR_APP_ONLY';
  }) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const GoogleMeetSpaceModal: React.FC<GoogleMeetSpaceModalProps> = ({
  title,
  spaceIdentifier,
  liveClassId,
  onClose,
  onSpaceUpdated,
  showToast,
}) => {
  const [hasToken, setHasToken] = useState(() => Boolean(getMeetAccessToken()));
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [details, setDetails] = useState<GoogleMeetSpaceDetailsResponse | null>(null);

  const [editAccessType, setEditAccessType] = useState<'OPEN' | 'TRUSTED' | 'RESTRICTED'>('OPEN');
  const [editEntryPoint, setEditEntryPoint] = useState<'ALL' | 'CREATOR_APP_ONLY'>('ALL');
  const [copied, setCopied] = useState<string | null>(null);

  // Explicit confirmation dialog before mutating settings or ending active Meet conference
  const [pendingAction, setPendingAction] = useState<'save_settings' | 'end_conference' | null>(null);
  const [isExecutingAction, setIsExecutingAction] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!getMeetAccessToken()) {
      setHasToken(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchGoogleMeetSpaceDetails(spaceIdentifier);
      setDetails(res.details);
      setEditAccessType(res.details.accessType || 'OPEN');
      setEditEntryPoint(res.details.entryPointAccess || 'ALL');
      setHasToken(true);
    } catch (err: any) {
      if (err?.code === 'GOOGLE_MEET_REAUTH') {
        setHasToken(false);
      }
      setErrorMsg(err?.message || 'Unable to load Google Meet space details.');
    } finally {
      setIsLoading(false);
    }
  }, [spaceIdentifier]);

  useEffect(() => {
    if (getMeetAccessToken()) {
      void loadDetails();
    }
  }, [loadDetails]);

  const handleSignIn = async () => {
    setIsConnecting(true);
    setErrorMsg(null);
    try {
      await signInWithGoogleForMeet();
      setHasToken(true);
      await loadDetails();
    } catch (err: any) {
      const msg = formatGoogleSignInErrorMessage(err);
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 1600);
    });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction) return;
    const targetSpace = details?.spaceName || spaceIdentifier;
    setIsExecutingAction(true);
    try {
      if (pendingAction === 'save_settings') {
        const res = await updateGoogleMeetSpaceSettingsApi({
          space: targetSpace,
          accessType: editAccessType,
          entryPointAccess: editEntryPoint,
          ...(liveClassId ? { liveClassId } : {}),
        });
        showToast(`Google Meet access updated to ${editAccessType}.`, 'success');
        onSpaceUpdated?.(res.space);
        setPendingAction(null);
        await loadDetails();
      } else if (pendingAction === 'end_conference') {
        await endGoogleMeetConferenceApi(targetSpace);
        showToast('Active Google Meet conference ended for all participants.', 'success');
        setPendingAction(null);
        await loadDetails();
      }
    } catch (err: any) {
      if (err?.code === 'GOOGLE_MEET_REAUTH') {
        setHasToken(false);
      }
      showToast(err?.message || 'Google Meet action failed.', 'error');
    } finally {
      setIsExecutingAction(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[5400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-left">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <Video className="w-3 h-3" />
              Google Meet Space Inspector &amp; Settings
            </span>
            <h4 className="text-base font-black text-white mt-1.5">{title}</h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!hasToken ? (
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-5 text-center space-y-3">
            <Video className="w-8 h-8 text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-xs font-black text-white">Connect Google Account to Inspect or Manage Space</p>
              <p className="text-[11px] text-zinc-400">
                Sign in with the Google account that owns this Meet space to view live call status, update access settings, or end the meeting.
              </p>
            </div>
            <div className="flex justify-center pt-1">
              <GoogleSignInButton
                onClick={handleSignIn}
                disabled={isConnecting}
                label={isConnecting ? 'Connecting Google...' : 'Sign in with Google'}
              />
            </div>
            {errorMsg && <p className="text-[11px] text-rose-400">{errorMsg}</p>}
          </div>
        ) : isLoading ? (
          <div className="py-10 text-center text-xs text-zinc-400 flex flex-col items-center gap-2.5">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
            <span>Loading Google Meet Space details...</span>
          </div>
        ) : errorMsg ? (
          <div className="bg-rose-950/35 border border-rose-500/40 rounded-xl p-4 space-y-3 text-xs text-rose-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadDetails}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                Retry
              </button>
              <GoogleSignInButton
                compact
                onClick={handleSignIn}
                disabled={isConnecting}
                label="Switch Google Account"
              />
            </div>
          </div>
        ) : details ? (
          <div className="space-y-4">
            {/* Live Space Status Summary (meetings.space.readonly) */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 font-semibold">Live Call Status</span>
                {details.activeConferenceName ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-black text-[10px] uppercase">
                    <Radio className="w-3 h-3 animate-pulse" />
                    Call Active Now
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold text-[10px] uppercase">
                    Ready / Idle
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 font-semibold">Meet Code</span>
                <button
                  type="button"
                  onClick={() => handleCopy('code', details.meetingCode)}
                  className="font-mono font-black text-white hover:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{details.meetingCode}</span>
                  {copied === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400 font-semibold">Space ID</span>
                <span className="font-mono text-[11px] text-zinc-300 truncate max-w-[230px]">{details.spaceName}</span>
              </div>

              <div className="pt-1 flex items-center gap-2">
                <a
                  href={details.meetingUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Google Meet</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy('uri', details.meetingUri)}
                  className="py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  {copied === 'uri' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'uri' ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            {/* Meet Room Settings Form (meetings.space.settings) */}
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-black text-white flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-blue-400" />
                  Room Access Settings
                </h5>
                <button
                  type="button"
                  onClick={loadDetails}
                  className="text-[11px] text-blue-400 hover:text-blue-300 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                    Who Can Join Directly
                  </label>
                  <select
                    value={editAccessType}
                    onChange={(e) => setEditAccessType(e.target.value as 'OPEN' | 'TRUSTED' | 'RESTRICTED')}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-bold text-white outline-none focus:border-blue-500"
                  >
                    <option value="OPEN">OPEN — Anyone with link joins</option>
                    <option value="TRUSTED">TRUSTED — Invited/Workspace</option>
                    <option value="RESTRICTED">RESTRICTED — Host must admit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-zinc-400 mb-1">
                    Entry Points
                  </label>
                  <select
                    value={editEntryPoint}
                    onChange={(e) => setEditEntryPoint(e.target.value as 'ALL' | 'CREATOR_APP_ONLY')}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-bold text-white outline-none focus:border-blue-500"
                  >
                    <option value="ALL">ALL — Web, Phone &amp; App</option>
                    <option value="CREATOR_APP_ONLY">CREATOR_APP_ONLY</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingAction('save_settings')}
                  className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Save Meet Settings</span>
                </button>
                {details.activeConferenceName && (
                  <button
                    type="button"
                    onClick={() => setPendingAction('end_conference')}
                    className="py-2 px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>End Active Call</span>
                  </button>
                )}
              </div>
            </div>

            {/* Recent Conference Records (meetings.space.readonly) */}
            {details.conferenceRecords.length > 0 && (
              <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-purple-400" />
                  Recent Meet Sessions ({details.conferenceRecords.length})
                </div>
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {details.conferenceRecords.map((rec) => (
                    <div
                      key={rec.name}
                      className="flex items-center justify-between gap-2 text-[11px] bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="text-zinc-300 truncate">
                        {rec.startTime ? new Date(rec.startTime).toLocaleString() : rec.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black uppercase shrink-0 ${
                          rec.isActive
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {rec.isActive ? 'Active' : 'Ended'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Explicit Confirmation Box before Mutating Settings / Ending Conference */}
            {pendingAction && (
              <div className="bg-amber-950/40 border border-amber-500/50 rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-2 text-amber-200 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-black text-amber-100">
                      {pendingAction === 'end_conference'
                        ? 'Confirm End Active Google Meet Call?'
                        : 'Confirm Google Meet Settings Update?'}
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-200/90">
                      {pendingAction === 'end_conference'
                        ? `This will immediately end the live Google Meet session in ${details.meetingCode} (${details.spaceName}) for all joined participants.`
                        : `Space ${details.meetingCode} (${details.spaceName}) will be updated to Access Type: ${editAccessType}, Entry Points: ${editEntryPoint}.`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isExecutingAction}
                    onClick={() => setPendingAction(null)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isExecutingAction}
                    onClick={handleConfirmPendingAction}
                    className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-black cursor-pointer disabled:opacity-50 ${
                      pendingAction === 'end_conference'
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : 'bg-blue-600 hover:bg-blue-500'
                    }`}
                  >
                    {isExecutingAction
                      ? 'Applying...'
                      : pendingAction === 'end_conference'
                      ? 'Confirm End Call'
                      : 'Confirm Update'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

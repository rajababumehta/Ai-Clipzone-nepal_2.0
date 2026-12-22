import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, RotateCcw, Loader2 } from 'lucide-react';

interface CleanYouTubePlayerProps {
  videoUrl: string;
  title: string;
  autoplay?: boolean;
  variant: 'fullscreen' | 'modal';
  videoKey?: string;
  watermarkText?: string;
  iframeId?: string;
  rotationKey?: number;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;
const VIDEO_ASPECT_RATIO = 16 / 9;
const CHROME_OVERSCAN_PX = 66;

function extractYouTubeId(url: string): string {
  if (!url) return '';
  const match = url.match(/^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
  return match && match[2].length === 11 ? match[2] : '';
}

function isAllowedYouTubeOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'www.youtube-nocookie.com' ||
      hostname === 'youtube-nocookie.com' ||
      hostname === 'www.youtube.com' ||
      hostname === 'youtube.com' ||
      hostname === 'm.youtube.com'
    );
  } catch {
    return false;
  }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const CleanYouTubePlayer: React.FC<CleanYouTubePlayerProps> = ({
  videoUrl,
  title,
  autoplay = false,
  variant,
  videoKey,
  watermarkText,
  iframeId,
  rotationKey,
}) => {
  const ytId = useMemo(() => extractYouTubeId(videoUrl), [videoUrl]);

  const embedSrc = useMemo(() => {
    if (!ytId) return videoUrl;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      showinfo: '0',
      controls: '0',
      fs: '0',
      iv_load_policy: '3',
      disablekb: '1',
      enablejsapi: '1',
      playsinline: '1',
      autoplay: autoplay ? '1' : '0',
      cc_load_policy: '0',
    });
    if (origin) {
      params.set('origin', origin);
    }
    return `https://www.youtube-nocookie.com/embed/${ytId}?${params.toString()}`;
  }, [ytId, videoUrl, autoplay]);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Player states: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  const [playerState, setPlayerState] = useState<number>(-1);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [isSeeking, setIsSeeking] = useState<boolean>(false);
  const [hasStartedOnce, setHasStartedOnce] = useState<boolean>(false);
  const [veilActive, setVeilActive] = useState<boolean>(true);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const [videoBox, setVideoBox] = useState<{ width: number; height: number } | null>(null);

  const playerStateRef = useRef<number>(-1);
  const currentTimeRef = useRef<number>(0);
  const durationRef = useRef<number>(0);
  const connectedRef = useRef<boolean>(false);
  const isSeekingRef = useRef<boolean>(false);
  const seekGuardUntilRef = useRef<number>(0);
  const pendingSeekTargetRef = useRef<number | null>(null);
  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplayRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMutedRef = useRef<boolean>(false);

  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // Ignore cross-origin postMessage errors if iframe is unmounting
    }
  }, []);

  const initHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onReady'] }), '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*');
    } catch {
      // Ignore
    }
  }, []);

  const scheduleHideControls = useCallback((delay = 2800) => {
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    hideControlsTimerRef.current = setTimeout(() => {
      if (playerStateRef.current === 1 && !isSeekingRef.current) {
        setShowControls(false);
      }
    }, delay);
  }, []);

  const revealControls = useCallback(
    (autoHide = true) => {
      setShowControls(true);
      if (autoHide && playerStateRef.current === 1) {
        scheduleHideControls(2800);
      } else if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
    },
    [scheduleHideControls]
  );

  // Reset state whenever the active video changes
  useEffect(() => {
    playerStateRef.current = -1;
    currentTimeRef.current = 0;
    durationRef.current = 0;
    connectedRef.current = false;
    isSeekingRef.current = false;
    seekGuardUntilRef.current = 0;
    pendingSeekTargetRef.current = null;
    isMutedRef.current = false;

    setPlayerState(-1);
    setCurrentTime(0);
    setDuration(0);
    setIsMuted(false);
    setPlaybackRate(1);
    setShowControls(true);
    setIsSeeking(false);
    setSeekPreviewTime(null);
    setHasStartedOnce(false);
    setVeilActive(true);

    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (autoplayRetryTimerRef.current) {
      clearTimeout(autoplayRetryTimerRef.current);
      autoplayRetryTimerRef.current = null;
    }

    if (!ytId) return;

    const iframeEl = iframeRef.current;
    const onLoad = () => {
      initHandshake();
    };
    if (iframeEl) {
      iframeEl.addEventListener('load', onLoad);
    }

    const retryTimers = [200, 600, 1200, 2200, 3500].map((ms) =>
      setTimeout(() => {
        if (!connectedRef.current) {
          initHandshake();
        }
      }, ms)
    );

    const veilTimer = setTimeout(() => {
      setVeilActive(false);
    }, 1800);

    return () => {
      if (iframeEl) {
        iframeEl.removeEventListener('load', onLoad);
      }
      retryTimers.forEach(clearTimeout);
      clearTimeout(veilTimer);
    };
  }, [embedSrc, videoKey, ytId, initHandshake]);

  // Listen to YouTube IFrame API messages scoped to this exact iframe
  useEffect(() => {
    if (!ytId) return;

    const handleMessage = (event: MessageEvent) => {
      if (!isAllowedYouTubeOrigin(event.origin)) return;
      const win = iframeRef.current?.contentWindow;
      if (!win || event.source !== win) return;

      let data: any = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;

      connectedRef.current = true;

      if (data.event === 'onReady') {
        sendCommand('getDuration');
        sendCommand('getCurrentTime');
        sendCommand('getPlayerState');
        if (autoplay) {
          sendCommand('playVideo');
        }
      }

      const nextStateFromEvent =
        data.event === 'onStateChange' && typeof data.info === 'number' ? data.info : null;
      const info = data.info && typeof data.info === 'object' ? data.info : null;
      const nextState =
        nextStateFromEvent !== null
          ? nextStateFromEvent
          : info && typeof info.playerState === 'number'
            ? info.playerState
            : null;

      if (nextState !== null && Number.isFinite(nextState)) {
        playerStateRef.current = nextState;
        setPlayerState(nextState);

        if (nextState === 1) {
          setHasStartedOnce(true);
          if (autoplayRetryTimerRef.current) {
            clearTimeout(autoplayRetryTimerRef.current);
            autoplayRetryTimerRef.current = null;
          }
          // Briefly veil only if still in very first moment; otherwise reveal video immediately
          setTimeout(() => setVeilActive(false), 250);
          scheduleHideControls(2600);
        } else if (nextState === 2 || nextState === 0) {
          setShowControls(true);
          if (hideControlsTimerRef.current) {
            clearTimeout(hideControlsTimerRef.current);
            hideControlsTimerRef.current = null;
          }
        }
      }

      if (info) {
        if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
          durationRef.current = info.duration;
          setDuration(info.duration);
        }

        if (typeof info.muted === 'boolean') {
          isMutedRef.current = info.muted;
          setIsMuted(info.muted);
        }

        if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime) && info.currentTime >= 0) {
          if (!isSeekingRef.current) {
            const now = Date.now();
            const inGuard =
              pendingSeekTargetRef.current !== null && now < seekGuardUntilRef.current;

            if (inGuard) {
              if (Math.abs(info.currentTime - (pendingSeekTargetRef.current ?? 0)) <= 3) {
                currentTimeRef.current = info.currentTime;
                setCurrentTime(info.currentTime);
                pendingSeekTargetRef.current = null;
              }
            } else {
              currentTimeRef.current = info.currentTime;
              setCurrentTime(info.currentTime);
              pendingSeekTargetRef.current = null;
            }
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [ytId, autoplay, sendCommand, scheduleHideControls]);

  // Smooth local polling + progress tick while playing
  useEffect(() => {
    if (!ytId) return;
    const interval = setInterval(() => {
      if (playerStateRef.current === 1 && !isSeekingRef.current) {
        sendCommand('getCurrentTime');
        if (durationRef.current <= 0) {
          sendCommand('getDuration');
        }
      }
    }, 500);
    return () => clearInterval(interval);
  }, [ytId, sendCommand]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
      if (autoplayRetryTimerRef.current) clearTimeout(autoplayRetryTimerRef.current);
    };
  }, []);

  const handlePlay = useCallback(() => {
    if (!connectedRef.current) {
      initHandshake();
    }
    if (playerStateRef.current === 0) {
      currentTimeRef.current = 0;
      setCurrentTime(0);
      sendCommand('seekTo', [0, true]);
    }
    sendCommand('playVideo');
    revealControls(true);

    // Mobile Safari fallback: if cross-origin unmuted play gets blocked, retry muted
    if (autoplayRetryTimerRef.current) {
      clearTimeout(autoplayRetryTimerRef.current);
    }
    autoplayRetryTimerRef.current = setTimeout(() => {
      if (playerStateRef.current !== 1 && playerStateRef.current !== 3) {
        sendCommand('mute');
        isMutedRef.current = true;
        setIsMuted(true);
        sendCommand('playVideo');
      }
    }, 1200);
  }, [initHandshake, sendCommand, revealControls]);

  const handlePause = useCallback(() => {
    sendCommand('pauseVideo');
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, [sendCommand]);

  const togglePlayPause = useCallback(() => {
    if (playerStateRef.current === 1) {
      handlePause();
    } else {
      handlePlay();
    }
  }, [handlePause, handlePlay]);

  const seekToTime = useCallback(
    (rawSeconds: number) => {
      const maxTime = durationRef.current > 0 ? Math.max(0, durationRef.current - 0.5) : Math.max(0, rawSeconds);
      const clamped = Math.max(0, Math.min(maxTime, rawSeconds));
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      pendingSeekTargetRef.current = clamped;
      seekGuardUntilRef.current = Date.now() + 900;
      sendCommand('seekTo', [clamped, true]);
      if (playerStateRef.current === 1) {
        scheduleHideControls(2800);
      }
    },
    [sendCommand, scheduleHideControls]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    sendCommand(nextMuted ? 'mute' : 'unMute');
    revealControls(true);
  }, [sendCommand, revealControls]);

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextRate);
    sendCommand('setPlaybackRate', [nextRate]);
    revealControls(true);
  }, [playbackRate, sendCommand, revealControls]);

  // Keyboard shortcuts (Space/K play-pause, ArrowLeft/ArrowRight seek 10s, M mute)
  useEffect(() => {
    if (!ytId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput && target?.getAttribute('data-clean-player-seek') !== 'true') return;

      // In modal mode, only capture shortcuts when focus is inside the player container
      if (variant === 'modal' && containerRef.current && !containerRef.current.contains(document.activeElement)) {
        return;
      }

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekToTime(currentTimeRef.current - 10);
        revealControls(true);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekToTime(currentTimeRef.current + 10);
        revealControls(true);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ytId, variant, togglePlayPause, seekToTime, toggleMute, revealControls]);

  // Measure the un-transformed container box so rotated 90°/270° and portrait/landscape screens always render an unzoomed 16:9 frame while clipping YouTube's top/bottom chrome
  useEffect(() => {
    if (!ytId) return;
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (cw <= 0 || ch <= 0) return;

      const width = Math.min(cw, ch * VIDEO_ASPECT_RATIO);
      const height = width / VIDEO_ASPECT_RATIO;
      setVideoBox((prev) =>
        prev && Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { width, height }
      );
    };

    measure();
    const rafId = requestAnimationFrame(measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
    window.addEventListener('resize', measure);

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ytId, rotationKey, variant, videoKey]);

  // Non-YouTube fallback (e.g. Google Drive embeds)
  if (!ytId) {
    return (
      <iframe
        id={iframeId}
        src={videoUrl}
        className={variant === 'fullscreen' ? 'w-full h-full absolute inset-0 border-0' : 'w-full h-full object-cover'}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation"
        title={title}
      />
    );
  }

  const isPlaying = playerState === 1;
  const isBuffering = playerState === 3;
  const isEnded = playerState === 0;
  const showMaskOverlay = !isPlaying && !isBuffering;
  const displayedTime = seekPreviewTime !== null ? seekPreviewTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const isFullscreen = variant === 'fullscreen';

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className="relative w-full h-full bg-black overflow-hidden select-none outline-none"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onCopy={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onCut={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseMove={() => {
        if (isPlaying) revealControls(true);
      }}
    >
      {/* Centered exact-16:9 clipping box: zero zoom/crop in any rotation while clipping YouTube's top title/channel bar and bottom logo outside view */}
      <div className="absolute inset-0 flex items-center justify-center bg-black overflow-hidden pointer-events-none">
        <div
          className={
            videoBox
              ? 'relative overflow-hidden bg-black pointer-events-none shrink-0'
              : 'relative w-full aspect-video max-h-full overflow-hidden bg-black pointer-events-none shrink-0'
          }
          style={videoBox ? { width: `${videoBox.width}px`, height: `${videoBox.height}px` } : undefined}
        >
          <iframe
            ref={iframeRef}
            id={iframeId}
            src={embedSrc}
            className="absolute left-0 w-full border-0 pointer-events-none"
            style={{
              top: `-${CHROME_OVERSCAN_PX}px`,
              height: videoBox
                ? `${videoBox.height + CHROME_OVERSCAN_PX * 2}px`
                : `calc(100% + ${CHROME_OVERSCAN_PX * 2}px)`,
            }}
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            title={title}
            tabIndex={-1}
          />
        </div>
      </div>

      {/* Click/Tap Layer: toggles controls visibility cleanly while keeping YouTube iframe untouchable */}
      <div
        className="absolute inset-0 z-20 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          if (!isPlaying) {
            handlePlay();
            return;
          }
          if (showControls) {
            setShowControls(false);
            if (hideControlsTimerRef.current) {
              clearTimeout(hideControlsTimerRef.current);
              hideControlsTimerRef.current = null;
            }
          } else {
            revealControls(true);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      />

      {/* Solid Dark Mask on initial load / pause / ended so YouTube logo, title, channel info & related videos NEVER show */}
      {(showMaskOverlay || (veilActive && !hasStartedOnce)) && (
        <div
          className={`absolute inset-0 z-30 flex flex-col items-center justify-center transition-opacity duration-200 ${
            hasStartedOnce && !isEnded ? 'bg-black/88 backdrop-blur-xs' : 'bg-black'
          }`}
          onClick={(e) => {
            e.stopPropagation();
            handlePlay();
          }}
        >
          {isEnded ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePlay();
              }}
              className="flex items-center gap-2 rounded-full bg-white text-slate-950 font-extrabold text-sm px-6 py-3 shadow-2xl hover:bg-slate-200 active:scale-95 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePlay();
              }}
              className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-white/95 hover:bg-white text-slate-950 flex items-center justify-center shadow-2xl active:scale-95 transition cursor-pointer"
              aria-label="Play Video"
            >
              <Play className="w-7 h-7 md:w-9 md:h-9 fill-slate-950 ml-1" />
            </button>
          )}
        </div>
      )}

      {/* Buffering Spinner */}
      {isBuffering && (
        <div className="pointer-events-none absolute inset-0 z-35 flex items-center justify-center bg-black/35">
          <Loader2 className="w-10 h-10 text-white animate-spin" />
        </div>
      )}

      {/* Optional Watermark */}
      {watermarkText && (
        <div className="pointer-events-none select-none absolute bottom-16 left-4 z-35 bg-slate-950/60 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-slate-800">
          <p className="text-[10px] text-slate-400 font-mono font-bold flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {watermarkText}
          </p>
        </div>
      )}

      {/* Custom Bottom Seek & Control Bar (Zero YouTube Branding) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-40 transition-opacity duration-200 ${
          showControls || !isPlaying || isSeeking ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`bg-gradient-to-t from-black/95 via-black/75 to-transparent ${
            isFullscreen ? 'px-4 md:px-6 pt-8 pb-4' : 'px-3 pt-6 pb-2.5'
          }`}
        >
          {/* Interactive Progress / Seek Bar */}
          <div className="relative flex items-center h-6 mb-1 group">
            <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden pointer-events-none">
              <div
                className="h-full bg-blue-500 rounded-full transition-[width] duration-75"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div
              className="w-3.5 h-3.5 rounded-full bg-white shadow-md border border-blue-500/60 pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
              style={{ left: `${progressPercent}%` }}
            />
            <input
              type="range"
              data-clean-player-seek="true"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.5}
              value={duration > 0 ? displayedTime : 0}
              disabled={duration <= 0}
              onPointerDown={() => {
                isSeekingRef.current = true;
                setIsSeeking(true);
                revealControls(false);
              }}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSeekPreviewTime(next);
              }}
              onPointerUp={(e) => {
                const next = Number((e.target as HTMLInputElement).value);
                isSeekingRef.current = false;
                setIsSeeking(false);
                setSeekPreviewTime(null);
                if (duration > 0) {
                  seekToTime(next);
                }
              }}
              onMouseUp={(e) => {
                if (isSeekingRef.current) {
                  const next = Number((e.target as HTMLInputElement).value);
                  isSeekingRef.current = false;
                  setIsSeeking(false);
                  setSeekPreviewTime(null);
                  if (duration > 0) {
                    seekToTime(next);
                  }
                }
              }}
              onTouchEnd={(e) => {
                if (isSeekingRef.current) {
                  const next = Number((e.target as HTMLInputElement).value);
                  isSeekingRef.current = false;
                  setIsSeeking(false);
                  setSeekPreviewTime(null);
                  if (duration > 0) {
                    seekToTime(next);
                  }
                }
              }}
              aria-label="Seek video timeline"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-none"
            />
          </div>

          {/* Minimal Controls Row */}
          <div className="flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 md:gap-3">
              <button
                type="button"
                onClick={togglePlayPause}
                className="p-1.5 rounded-full hover:bg-white/15 active:scale-95 transition cursor-pointer flex items-center justify-center"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className={isFullscreen ? 'w-5 h-5 fill-white' : 'w-4 h-4 fill-white'} />
                ) : (
                  <Play className={isFullscreen ? 'w-5 h-5 fill-white' : 'w-4 h-4 fill-white'} />
                )}
              </button>

              <span className={`font-mono font-bold tabular-nums text-white/90 ${isFullscreen ? 'text-xs md:text-sm' : 'text-[11px]'}`}>
                {formatTime(displayedTime)} <span className="text-white/50">/ {formatTime(duration)}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              <button
                type="button"
                onClick={cycleSpeed}
                className={`px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-bold tabular-nums transition cursor-pointer ${
                  isFullscreen ? 'text-xs' : 'text-[10px]'
                }`}
                aria-label="Playback speed"
                title="Playback Speed"
              >
                {playbackRate}×
              </button>

              <button
                type="button"
                onClick={toggleMute}
                className="p-1.5 rounded-full hover:bg-white/15 active:scale-95 transition cursor-pointer flex items-center justify-center"
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? (
                  <VolumeX className={isFullscreen ? 'w-5 h-5' : 'w-4 h-4'} />
                ) : (
                  <Volume2 className={isFullscreen ? 'w-5 h-5' : 'w-4 h-4'} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

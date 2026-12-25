import React, { useEffect, useMemo, useRef, useState } from 'react';
import { extractDriveFileId } from '../pdfUtils';

interface CleanYouTubePlayerProps {
  videoUrl: string;
  title: string;
  autoplay?: boolean;
  variant: 'fullscreen' | 'modal';
  videoKey?: string;
  watermarkText?: string;
  iframeId?: string;
}

function extractYouTubeId(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?.*v=|watch\?v=)|[?&]v=)([a-zA-Z0-9_-]{11})/i
  );
  return match && match[1] ? match[1] : '';
}

function normalizeNonYouTubeVideoUrl(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/drive\.google\.com|docs\.google\.com/i.test(trimmed)) {
    const driveId = extractDriveFileId(trimmed);
    if (driveId) {
      return `https://drive.google.com/file/d/${driveId}/preview`;
    }
  }
  return trimmed;
}

export const CleanYouTubePlayer: React.FC<CleanYouTubePlayerProps> = ({
  videoUrl,
  title,
  autoplay = false,
  variant,
  watermarkText,
  iframeId,
}) => {
  const ytId = useMemo(() => extractYouTubeId(videoUrl), [videoUrl]);
  const fallbackSrc = useMemo(() => (ytId ? '' : normalizeNonYouTubeVideoUrl(videoUrl)), [ytId, videoUrl]);
  const [copyBlockedMsg, setCopyBlockedMsg] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleBlockCopy = (e: React.SyntheticEvent) => {
    e.preventDefault();
    setCopyBlockedMsg(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyBlockedMsg(false), 2000);
  };

  const embedSrc = useMemo(() => {
    if (!ytId) return fallbackSrc;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({
      rel: '0',
      controls: '1',
      fs: '1',
      playsinline: '1',
      enablejsapi: '1',
      autoplay: autoplay ? '1' : '0',
    });
    if (origin) {
      params.set('origin', origin);
    }
    return `https://www.youtube-nocookie.com/embed/${ytId}?${params.toString()}`;
  }, [ytId, fallbackSrc, autoplay]);

  if (!embedSrc) {
    return (
      <div className={variant === 'fullscreen' ? 'w-full h-full absolute inset-0 bg-black flex flex-col items-center justify-center text-center px-6 gap-2' : 'w-full h-full bg-black flex flex-col items-center justify-center text-center px-6 gap-2'}>
        <p className="text-sm font-bold text-slate-200">भिडियो लिंक भेटिएन।</p>
        <p className="text-xs text-slate-400">कृपया Admin/Teacher लाई यो भिडियोको YouTube वा Google Drive लिंक जाँच्न भन्नुहोस्।</p>
      </div>
    );
  }

  // Non-YouTube fallback (e.g. Google Drive /preview embeds, direct video embeds)
  if (!ytId) {
    return (
      <iframe
        key={fallbackSrc}
        id={iframeId}
        src={fallbackSrc}
        className={variant === 'fullscreen' ? 'w-full h-full absolute inset-0 border-0 bg-black' : 'w-full h-full border-0 bg-black'}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        title={title}
      />
    );
  }

  // Official, unobstructed YouTube embedded player (100% compliant with YouTube ToS & Google Play policy)
  // Note: clipboard-write is intentionally omitted from iframe allow list.
  if (variant === 'fullscreen') {
    return (
      <div
        className="relative w-full h-full bg-black flex flex-col select-none"
        onContextMenu={handleBlockCopy}
        onCopy={handleBlockCopy}
        onDragStart={handleBlockCopy}
      >
        {(watermarkText || copyBlockedMsg) && (
          <div className="w-full shrink-0 bg-zinc-950 border-b border-zinc-800/80 px-3 py-1.5 flex items-center justify-between gap-2">
            <p className="text-[10px] text-slate-300 font-mono font-bold flex items-center gap-1.5 truncate">
              {watermarkText && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="truncate">{watermarkText}</span>
                </>
              )}
            </p>
            {copyBlockedMsg && (
              <span className="text-[10px] text-rose-400 font-bold whitespace-nowrap shrink-0" role="alert">
                Unable to copy
              </span>
            )}
          </div>
        )}
        <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-black">
          <iframe
            key={embedSrc}
            id={iframeId}
            src={embedSrc}
            title={title}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full bg-black flex flex-col select-none"
      onContextMenu={handleBlockCopy}
      onCopy={handleBlockCopy}
      onDragStart={handleBlockCopy}
    >
      <div className="relative flex-1 min-h-0 w-full bg-black">
        <iframe
          key={embedSrc}
          id={iframeId}
          src={embedSrc}
          title={title}
          className="w-full h-full border-0"
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      {(watermarkText || copyBlockedMsg) && (
        <div className="w-full shrink-0 bg-zinc-950/95 border-t border-zinc-800/80 px-3 py-1 flex items-center justify-between gap-2">
          <p className="text-[10px] text-slate-400 font-mono font-bold flex items-center gap-1.5 truncate">
            {watermarkText && (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">{watermarkText}</span>
              </>
            )}
          </p>
          {copyBlockedMsg ? (
            <span className="text-[10px] text-rose-400 font-bold whitespace-nowrap shrink-0" role="alert">
              Unable to copy
            </span>
          ) : (
            <span className="text-[10px] text-zinc-500 font-semibold whitespace-nowrap shrink-0">
              Powered by YouTube
            </span>
          )}
        </div>
      )}
    </div>
  );
};


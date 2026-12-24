import React, { useMemo } from 'react';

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

function extractYouTubeId(url: string): string {
  if (!url) return '';
  const match = url.match(/^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
  return match && match[2].length === 11 ? match[2] : '';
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

  const embedSrc = useMemo(() => {
    if (!ytId) return videoUrl;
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
  }, [ytId, videoUrl, autoplay]);

  // Non-YouTube fallback (e.g. Google Drive embeds, direct video embeds)
  if (!ytId) {
    return (
      <iframe
        id={iframeId}
        src={videoUrl}
        className={variant === 'fullscreen' ? 'w-full h-full absolute inset-0 border-0' : 'w-full h-full border-0'}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation"
        title={title}
      />
    );
  }

  // Official, unobstructed YouTube embedded player (100% compliant with YouTube ToS & Google Play policy)
  if (variant === 'fullscreen') {
    return (
      <div
        className="relative w-full h-full bg-black flex flex-col select-none"
        onContextMenu={(e) => e.preventDefault()}
        onCopy={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        {watermarkText && (
          <div className="w-full shrink-0 bg-zinc-950 border-b border-zinc-800/80 px-3 py-1.5 flex items-center justify-center">
            <p className="text-[10px] text-slate-300 font-mono font-bold flex items-center gap-1.5 truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span className="truncate">{watermarkText}</span>
            </p>
          </div>
        )}
        <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-black">
          <iframe
            id={iframeId}
            src={embedSrc}
            title={title}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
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
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="relative flex-1 min-h-0 w-full bg-black">
        <iframe
          id={iframeId}
          src={embedSrc}
          title={title}
          className="w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      {watermarkText && (
        <div className="w-full shrink-0 bg-zinc-950/95 border-t border-zinc-800/80 px-3 py-1 flex items-center justify-between gap-2">
          <p className="text-[10px] text-slate-400 font-mono font-bold flex items-center gap-1.5 truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate">{watermarkText}</span>
          </p>
          <span className="text-[10px] text-zinc-500 font-semibold whitespace-nowrap shrink-0">
            Powered by YouTube
          </span>
        </div>
      )}
    </div>
  );
};

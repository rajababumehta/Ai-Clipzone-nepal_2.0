import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, BookOpen } from 'lucide-react';
import { getDirectPdfViewerUrl } from '../pdfUtils';

export interface PdfViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  pdf?: {
    title: string;
    pdfUrl: string;
    chapterTitle?: string;
    fileSize?: string;
    courseTitle?: string;
  } | null;
  pdfTitle?: string;
  pdfUrl?: string;
  chapterTitle?: string;
  fileSize?: string;
  courseTitle?: string;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  isOpen,
  onClose,
  pdf,
  pdfTitle,
  pdfUrl,
  chapterTitle,
  fileSize,
  courseTitle
}) => {
  const [isLoading, setIsLoading] = useState(true);

  const activePdf = pdf || (pdfUrl ? {
    title: pdfTitle || 'PDF Document',
    pdfUrl: pdfUrl,
    chapterTitle: chapterTitle,
    fileSize: fileSize,
    courseTitle: courseTitle
  } : null);

  const directViewerUrl = activePdf ? getDirectPdfViewerUrl(activePdf.pdfUrl) : '';

  useEffect(() => {
    if (!isOpen || !directViewerUrl) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 6000);
    return () => clearTimeout(timer);
  }, [isOpen, directViewerUrl]);

  if (!isOpen || !activePdf) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[3000] flex items-center justify-center p-0">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/90 backdrop-blur-md"
        />

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2 }}
          className="relative z-10 w-full bg-slate-900 border border-slate-800 shadow-2xl flex flex-col overflow-hidden transition-all duration-300 h-screen w-screen max-w-none rounded-none"
        >
          {/* Sub-info banner */}
          <div className="bg-purple-950/40 border-b border-purple-800/30 px-4 py-1.5 text-left text-[11px] text-purple-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="text-purple-400 select-none">📖</span>
              <span className="truncate">
                {activePdf.courseTitle ? `Course: ${activePdf.courseTitle} • ` : ''} 
                Full Screen View: Read and zoom your study material securely directly in the reader.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] text-purple-300 font-bold flex items-center gap-1">
                🔒 Read-Only Document
              </span>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-slate-300 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                title="Close PDF Viewer"
                aria-label="Close PDF Viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* PDF Viewer Body with Iframe */}
          <div className="relative flex-1 w-full bg-slate-950 overflow-hidden flex flex-col">
            {!directViewerUrl ? (
              <div className="flex-1 flex flex-col items-center justify-center bg-slate-950 text-slate-300 gap-2 px-6 text-center">
                <BookOpen className="w-8 h-8 text-slate-500" />
                <p className="text-sm font-bold text-slate-200">PDF लिंक भेटिएन।</p>
                <p className="text-xs text-slate-400">कृपया Admin/Teacher लाई यो PDF को Google Drive लिंक जाँच्न भन्नुहोस्।</p>
              </div>
            ) : (
              <>
                {isLoading && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950 text-slate-300 gap-3 pointer-events-none">
                    <div className="w-10 h-10 border-3 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
                    <p className="text-xs font-bold text-slate-400">Loading PDF document...</p>
                  </div>
                )}

                <iframe
                  key={directViewerUrl}
                  src={directViewerUrl}
                  className="w-full h-full border-0 bg-white"
                  title={activePdf.title}
                  allow="autoplay; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  onLoad={() => setIsLoading(false)}
                />
              </>
            )}
          </div>

          {/* Bottom Footer Info */}
          <div className="bg-slate-950 px-4 py-2 border-t border-slate-800 text-left text-[10px] text-slate-500 flex items-center justify-between shrink-0">
            <span className="flex items-center gap-1.5 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-purple-400" />
              HamroLms Digital Academy • Student Full Screen Reader
            </span>
            <span className="text-[10px] text-slate-400 font-bold">
              Protected Learning Material
            </span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

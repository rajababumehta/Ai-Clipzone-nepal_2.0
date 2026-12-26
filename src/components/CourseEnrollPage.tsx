import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  CalendarX,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Link2,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { collection, doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Course, PaymentQrConfig } from '../types';
import { getOrCreateCourseStudentUid } from '../utils/authHelpers';
import {
  formatRegistrationCloseDate,
  isCourseRegistrationClosed,
} from '../utils/courseRegistration';
import {
  copyTextToClipboard,
  getCourseEnrollUrl,
  getExternalBrowserTargets,
  scheduleExternalBrowserFallback,
} from '../utils/courseLink';

interface CourseEnrollPageProps {
  course: Course;
  paymentConfig: PaymentQrConfig;
  initialName?: string;
  initialEmail?: string;
  onBack: () => void;
  onFreeEnrollComplete?: (
    course: Course,
    details: { fullName: string; phone: string }
  ) => Promise<void> | void;
  isAppMode?: boolean;
  onOpenActivationCode?: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
    <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
  </svg>
);

export const CourseEnrollPage: React.FC<CourseEnrollPageProps> = ({
  course,
  paymentConfig,
  initialName = '',
  initialEmail = '',
  onBack,
  onFreeEnrollComplete,
  isAppMode = false,
  onOpenActivationCode,
  showToast,
}) => {
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopyDetail = async (label: string, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(label);
      showToast(`${label} copied!`, 'success');
      setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 1800);
    } else {
      showToast(`Could not copy ${label}.`, 'error');
    }
  };

  const enrollPageUrl = getCourseEnrollUrl(course);
  const browserTargets = getExternalBrowserTargets(enrollPageUrl);
  const browserFallbackCleanupRef = useRef<(() => void) | null>(null);
  const [browserLaunchBlocked, setBrowserLaunchBlocked] = useState(false);

  useEffect(() => {
    return () => {
      browserFallbackCleanupRef.current?.();
      browserFallbackCleanupRef.current = null;
    };
  }, []);

  const handleOpenWebsiteInBrowser = () => {
    browserFallbackCleanupRef.current?.();
    if (browserTargets.isAndroid) {
      browserFallbackCleanupRef.current = scheduleExternalBrowserFallback(
        enrollPageUrl,
        () => {
          setBrowserLaunchBlocked(true);
          showToast(
            'App le Chrome block gareko xa — Link Copy garera browser ma paste garnuhos wa Firefox try garnuhos।',
            'info'
          );
        }
      );
      showToast('Opening website in browser...', 'info');
    } else {
      showToast('Opening HamroLms website in browser for payment...', 'info');
    }
  };

  const isFreeCourse = Boolean(
    course.isFree ||
      course.amount === 0 ||
      /^free$/i.test((course.price || '').trim())
  );
  const isRegistrationClosed = isCourseRegistrationClosed(course.registrationCloseDate);
  const formattedCloseDate = formatRegistrationCloseDate(course.registrationCloseDate);

  const [fullName, setFullName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    phone?: string;
  }>({});

  const cleanPhoneNumber = (raw?: string) => {
    const digits = (raw || '9816689232').replace(/\D/g, '');
    if (!digits) return '9779816689232';
    return digits.startsWith('977') ? digits : `977${digits}`;
  };

  const whatsappNumber = cleanPhoneNumber(paymentConfig.whatsappNumber);

  useEffect(() => {
    if (!isAppMode && !isRegistrationClosed && !isFreeCourse && !paymentConfig.qrImageUrl && qrCanvasRef.current) {
      const qrPayload = JSON.stringify({
        eSewa_id: paymentConfig.esewaId || '9816689232',
        name: paymentConfig.accountName || 'Rajababu Mehta',
      });
      QRCode.toCanvas(
        qrCanvasRef.current,
        qrPayload,
        {
          width: 240,
          margin: 1,
          color: {
            dark: '#111827',
            light: '#ffffff',
          },
        },
        (error) => {
          if (error) {
            console.error('Failed to generate payment QR code:', error);
          }
        }
      );
    }
  }, [isAppMode, isRegistrationClosed, isFreeCourse, paymentConfig]);

  const buildWhatsappMessage = () => {
    const lines = [
      `Course Enrollment & Payment Confirmation`,
      `Course: ${course.title}`,
      `Price: ${course.price}`,
      `Full Name: ${fullName.trim() || 'Not provided'}`,
      ...(email.trim() ? [`Email: ${email.trim()}`] : []),
      `Phone: ${phone.trim() || 'Not provided'}`,
      ...(transactionId.trim() ? [`QR Transaction ID: ${transactionId.trim()}`] : []),
      ...(!isFreeCourse ? [`Payment Screenshot: Sending directly in this WhatsApp chat.`] : []),
    ];
    if (course.message?.trim()) {
      lines.push('', course.message.trim());
    }
    return lines.join('\n');
  };

  const buildWhatsappUrl = () =>
    `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(buildWhatsappMessage())}`;

  const launchWhatsappUrl = (url: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const validateRequiredFields = () => {
    const nextErrors: {
      fullName?: string;
      phone?: string;
    } = {};

    if (!fullName.trim()) {
      nextErrors.fullName = 'Full Name is required.';
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!phone.trim()) {
      nextErrors.phone = 'Phone Number is required.';
    } else if (phoneDigits.length < 7) {
      nextErrors.phone = 'Please enter a valid Phone Number.';
    }

    setFieldErrors(nextErrors);

    const missingLabels: string[] = [];
    if (nextErrors.fullName) missingLabels.push('Full Name');
    if (nextErrors.phone) missingLabels.push('Phone Number');

    if (missingLabels.length > 0) {
      showToast(
        `Please provide: ${missingLabels.join(', ')} before continuing.`,
        'error'
      );
      return false;
    }

    return true;
  };

  const saveEnrollmentRequestInBackground = async () => {
    try {
      const uid = getOrCreateCourseStudentUid(undefined, auth.currentUser?.uid);
      const now = Date.now();

      const reqRef = doc(collection(db, 'course_requests'));
      await setDoc(reqRef, {
        id: reqRef.id,
        userId: uid,
        userEmail: email.trim() || phone.trim() || uid,
        courseId: course.id,
        courseTitle: course.title,
        coursePrice: course.price,
        fullName: fullName.trim(),
        phone: phone.trim(),
        ...(transactionId.trim() ? { transactionId: transactionId.trim() } : {}),
        status: 'pending',
        requestedAt: now,
        createdAt: now,
      });
    } catch {
      // Non-fatal background log
    }
  };

  const handleWhatsappClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!validateRequiredFields()) {
      e.preventDefault();
      return;
    }

    showToast(
      'Opening WhatsApp — please attach your payment screenshot in chat to complete verification.',
      'success'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateRequiredFields()) {
      return;
    }

    if (isFreeCourse) {
      if (!onFreeEnrollComplete) {
        showToast('Free enrollment handler is unavailable. Please try again.', 'error');
        return;
      }
      setIsSubmitting(true);
      try {
        await onFreeEnrollComplete(course, {
          fullName: fullName.trim(),
          phone: phone.trim(),
        });
      } catch (err) {
        console.error('Free enrollment error:', err);
        showToast('Could not complete enrollment. Please try again.', 'error');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    const url = buildWhatsappUrl();
    launchWhatsappUrl(url);

    void saveEnrollmentRequestInBackground().finally(() => {
      setIsSubmitting(false);
    });

    showToast(
      'Opening WhatsApp — please attach your payment screenshot in chat to complete verification.',
      'success'
    );
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col relative overflow-x-hidden">
      {/* Subtle warm ambient glow matching the design */}
      <div
        className="pointer-events-none fixed inset-x-0 top-12 h-96 mx-auto max-w-lg rounded-full blur-[120px] opacity-25"
        style={{ background: isFreeCourse ? 'radial-gradient(circle, rgba(16,185,129,0.5) 0%, rgba(0,0,0,0) 70%)' : 'radial-gradient(circle, rgba(220,38,38,0.65) 0%, rgba(0,0,0,0) 70%)' }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl mx-auto px-4 pt-4 pb-10 flex flex-col gap-6">
        {/* Top Bar: Back Button + Course Strip */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to courses"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-950 border border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900 text-zinc-200 flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-zinc-950/80 border border-zinc-800/70 px-4 py-2 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-zinc-100 truncate">
              {course.title}
            </span>
            <span className={`text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${isRegistrationClosed ? 'text-rose-400' : 'text-emerald-400'}`}>
              {isRegistrationClosed ? 'Closed' : isFreeCourse ? 'FREE' : course.price}
            </span>
          </div>

          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextToClipboard(enrollPageUrl);
              if (ok) {
                setLinkCopied(true);
                showToast('Payment link copied! यो कोर्सको payment लिंक कपी भयो।', 'success');
                setTimeout(() => setLinkCopied(false), 1800);
              } else {
                showToast('लिंक कपी गर्न सकिएन।', 'error');
              }
            }}
            aria-label="Copy payment link"
            title="Copy payment link"
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95 ${
              linkCopied
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                : 'bg-zinc-950 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-900 text-zinc-200'
            }`}
          >
            {linkCopied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
          </button>
        </div>

        {isAppMode && !isFreeCourse ? (
          <div className="flex-1 flex flex-col items-center justify-center py-6">
            <div className="w-full rounded-3xl bg-zinc-950/95 border border-zinc-800 px-5 sm:px-6 py-7 text-center space-y-5 shadow-2xl">
              {/* Course Summary */}
              <div className="flex items-center gap-3.5 text-left rounded-2xl bg-zinc-900/90 border border-zinc-800 p-3.5">
                {course.image && (
                  <img
                    src={course.image}
                    alt={course.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-zinc-700"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Course Enrollment
                  </p>
                  <h3 className="text-sm sm:text-base font-black text-white leading-snug line-clamp-2">
                    {course.title}
                  </h3>
                  <p className="text-sm font-extrabold text-emerald-400 mt-0.5 tabular-nums">
                    {course.price}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Website मा Payment पूरा गर्नुहोस्
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  यो कोर्सको payment पूरा गर्न तलको बटन थिचेर <strong className="text-white">Browser</strong> मा website खोल्नुहोस्। भुक्तानी पछि <strong className="text-emerald-400">WhatsApp</strong> मा screenshot पठाएर Activation Code लिनुहोस्।
                </p>
              </div>

              <div className="flex flex-col gap-3 pt-1">
                <a
                  href={browserTargets.chromeUrl}
                  target={browserTargets.isAndroid ? undefined : '_blank'}
                  rel={browserTargets.isAndroid ? undefined : 'noopener noreferrer'}
                  onClick={handleOpenWebsiteInBrowser}
                  className="w-full min-h-[50px] rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/25 active:scale-[0.98]"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Open Website in Browser &amp; Pay</span>
                </a>

                {browserTargets.isAndroid && (
                  <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-2.5 space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-400">
                      Direct Browser छान्नुहोस्:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <a
                        href={browserTargets.chromeUrl}
                        onClick={() => showToast('Opening in Chrome...', 'info')}
                        className="min-h-[38px] rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.97]"
                      >
                        <span>Chrome</span>
                      </a>
                      <a
                        href={browserTargets.firefoxSchemeUrl}
                        onClick={() => showToast('Opening in Firefox...', 'info')}
                        className="min-h-[38px] rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.97]"
                      >
                        <span>Firefox</span>
                      </a>
                      <a
                        href={browserTargets.anyBrowserUrl}
                        onClick={() => showToast('Opening browser chooser...', 'info')}
                        className="min-h-[38px] rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.97]"
                      >
                        <span>Any Browser</span>
                      </a>
                      <a
                        href={browserTargets.directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => showToast('Opening link — menu (⋮) -> Open in Chrome', 'info')}
                        className="min-h-[38px] rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.97]"
                      >
                        <span>Standard Link</span>
                      </a>
                    </div>
                  </div>
                )}

                {browserLaunchBlocked && (
                  <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3.5 py-2.5 text-left text-[11px] text-amber-200 leading-relaxed space-y-1">
                    <p className="font-bold text-amber-100">
                      Browser auto-open भएन?
                    </p>
                    <p>
                      Android TWA सुरक्षा नीतिका कारण same-domain (<span className="font-mono">{enrollPageUrl.replace(/^https?:\/\//, '').split('/')[0]}</span>) को लिंक भित्रै रोकिन्छ। कृपया तलको <strong className="text-white">Copy Website Payment Link</strong> थिचेर Chrome/Firefox मा paste गरी खोल्नुहोस्।
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(enrollPageUrl);
                    if (ok) {
                      setLinkCopied(true);
                      showToast('Website payment link copied! Browser मा paste गरी खोल्नुहोस्।', 'success');
                      setTimeout(() => setLinkCopied(false), 1800);
                    } else {
                      showToast('Link copy गर्न सकिएन।', 'error');
                    }
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer active:scale-[0.98]"
                >
                  {linkCopied ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                  <span>{linkCopied ? 'Link Copied!' : 'Copy Website Payment Link'}</span>
                </button>

                {onOpenActivationCode && (
                  <button
                    type="button"
                    onClick={onOpenActivationCode}
                    className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-blue-600/20 active:scale-[0.98]"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Already have a Code? Activate Course</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[44px] rounded-xl bg-zinc-900/70 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer active:scale-[0.98]"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Back to Courses</span>
                </button>
              </div>
            </div>
          </div>
        ) : isRegistrationClosed ? (
          <div className="flex-1 flex flex-col items-center justify-center py-10">
            <div className="w-full rounded-3xl bg-zinc-950/90 border border-rose-500/35 px-6 py-10 text-center space-y-5 shadow-[0_0_80px_-20px_rgba(225,29,72,0.45)]">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400 flex items-center justify-center">
                <CalendarX className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-black text-white tracking-tight">
                  Registration Closed
                </h2>
                <p className="text-sm font-semibold text-rose-200/90">
                  यस कोर्षको दर्ता (Registration) बन्द भइसकेको छ।
                </p>
                {formattedCloseDate && (
                  <p className="text-xs text-zinc-400 font-medium pt-1">
                    Closed on: <span className="text-zinc-200 font-bold">{formattedCloseDate}</span>
                  </p>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full min-h-[48px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer active:scale-[0.98]"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Back to Courses</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
        <>
        {formattedCloseDate && (
          <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 px-4 py-2.5 text-center text-xs font-semibold text-amber-200">
            Registration closes on <span className="font-bold text-amber-100">{formattedCloseDate}</span>
          </div>
        )}

        {/* Course Details Summary Card */}
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 p-3.5 sm:p-4 flex items-start gap-3.5">
          {course.image && (
            <img
              src={course.image}
              alt={course.title}
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover shrink-0 border border-zinc-800"
            />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-sm sm:text-base font-black text-white leading-snug">
                {course.title}
              </h1>
              <span className="text-sm sm:text-base font-black text-emerald-400 tabular-nums shrink-0">
                {isFreeCourse ? 'FREE' : course.price}
              </span>
            </div>
            {(course.overview || course.seoDescription) && (
              <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">
                {course.overview || course.seoDescription}
              </p>
            )}
            {Array.isArray(course.learn) && course.learn.length > 0 && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {course.learn.slice(0, 3).map((item, idx) => (
                  <span
                    key={idx}
                    className="text-[10px] font-medium text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-md px-2 py-0.5 line-clamp-1 max-w-full"
                  >
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Centered QR Payment Card & Account Details (Paid courses only) */}
        {!isFreeCourse && (
          <div className="flex flex-col items-center gap-4 pt-1">
            <div className="w-56 h-56 sm:w-64 sm:h-64 bg-white rounded-2xl p-3.5 sm:p-4 flex items-center justify-center shadow-[0_0_85px_-14px_rgba(220,38,38,0.45)]">
              {paymentConfig.qrImageUrl ? (
                <img
                  src={paymentConfig.qrImageUrl}
                  alt="Payment QR Code"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <canvas ref={qrCanvasRef} className="w-full h-full object-contain" />
              )}
            </div>

            {/* Payment Account Details */}
            <div className="w-full rounded-2xl bg-zinc-950/90 border border-zinc-800/90 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
                <span className="font-bold text-zinc-200 uppercase tracking-wide text-[11px]">
                  Payment Details (QR / eSewa / Bank)
                </span>
                <span className="text-emerald-400 font-black tabular-nums">
                  {course.price}
                </span>
              </div>

              {paymentConfig.accountName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Account Name</span>
                  <span className="font-semibold text-zinc-100">{paymentConfig.accountName}</span>
                </div>
              )}

              {paymentConfig.esewaId && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">eSewa / Phone ID</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyDetail('eSewa ID', paymentConfig.esewaId)}
                    className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    <span>{paymentConfig.esewaId}</span>
                    {copiedField === 'eSewa ID' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}

              {paymentConfig.bankName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Bank / Wallet</span>
                  <span className="font-semibold text-zinc-100 text-right">{paymentConfig.bankName}</span>
                </div>
              )}

              {paymentConfig.bankAccountNo && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Account No.</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyDetail('Account No.', paymentConfig.bankAccountNo || '')}
                    className="inline-flex items-center gap-1.5 font-mono font-bold text-zinc-100 hover:text-white cursor-pointer"
                  >
                    <span>{paymentConfig.bankAccountNo}</span>
                    {copiedField === 'Account No.' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    )}
                  </button>
                </div>
              )}

              {paymentConfig.bankBranch && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">Branch</span>
                  <span className="font-semibold text-zinc-100">{paymentConfig.bankBranch}</span>
                </div>
              )}

              <p className="pt-2 border-t border-zinc-800/80 text-[11px] text-amber-200/95 leading-relaxed">
                {paymentConfig.paymentInstruction?.trim() ||
                  '१) QR स्क्यान गरी वा eSewa ID मा भुक्तानी गर्नुहोस्। २) तल Name र Phone नम्बर भर्नुहोस्। ३) WhatsApp बटन थिची Payment Screenshot पठाएर Activation Code लिनुहोस्।'}
              </p>
            </div>
          </div>
        )}

        {/* Enrollment & Payment Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          {/* Full Name */}
          <div>
            <label
              className={`flex items-center gap-3.5 bg-zinc-950/90 border rounded-xl px-4 py-3 transition ${
                fieldErrors.fullName
                  ? 'border-rose-500/80 focus-within:border-rose-400'
                  : 'border-zinc-800/90 focus-within:border-zinc-600'
              }`}
            >
              <User className="w-4 h-4 text-rose-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="block text-[11px] font-semibold text-zinc-300 leading-tight mb-0.5">
                  Full Name <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (fieldErrors.fullName && e.target.value.trim()) {
                      setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                    }
                  }}
                  placeholder="Enter your full name"
                  className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none"
                  required
                />
              </div>
            </label>
            {fieldErrors.fullName && (
              <p className="mt-1 px-1 text-[11px] text-rose-400 font-medium">
                {fieldErrors.fullName}
              </p>
            )}
          </div>

          {/* Email Address (Paid courses only) */}
          {!isFreeCourse && (
            <label className="flex items-center gap-3.5 bg-zinc-950/90 border border-zinc-800/90 focus-within:border-zinc-600 rounded-xl px-4 py-3 transition">
              <Mail className="w-4 h-4 text-rose-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="block text-[11px] font-semibold text-zinc-300 leading-tight mb-0.5">
                  Email Address
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none"
                />
              </div>
            </label>
          )}

          {/* Phone Number */}
          <div>
            <label
              className={`flex items-center gap-3.5 bg-zinc-950/90 border rounded-xl px-4 py-3 transition ${
                fieldErrors.phone
                  ? 'border-rose-500/80 focus-within:border-rose-400'
                  : 'border-zinc-800/90 focus-within:border-zinc-600'
              }`}
            >
              <Phone className="w-4 h-4 text-rose-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="block text-[11px] font-semibold text-zinc-300 leading-tight mb-0.5">
                  Phone Number <span className="text-rose-500">*</span>
                </span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (fieldErrors.phone && e.target.value.replace(/\D/g, '').length >= 7) {
                      setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  placeholder="98XXXXXXXX"
                  className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none tabular-nums"
                  required
                />
              </div>
            </label>
            {fieldErrors.phone && (
              <p className="mt-1 px-1 text-[11px] text-rose-400 font-medium">
                {fieldErrors.phone}
              </p>
            )}
          </div>

          {/* QR Transaction ID & Screenshot (Paid courses only) */}
          {!isFreeCourse && (
            <>
              {/* QR Transaction ID (Optional) */}
              <label className="flex items-center gap-3.5 bg-zinc-950/90 border border-zinc-800/90 focus-within:border-zinc-600 rounded-xl px-4 py-3 transition">
                <CreditCard className="w-4 h-4 text-rose-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="block text-[11px] font-semibold text-zinc-300 leading-tight mb-0.5">
                    QR Transaction ID (Optional)
                  </span>
                  <input
                    type="text"
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="Enter transaction ID if available"
                    className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none"
                  />
                </div>
              </label>

              {/* Payment Screenshot Note (never stored in Firebase) */}
              <div className="pt-1">
                <div className="w-full rounded-xl border border-emerald-500/30 bg-emerald-950/15 px-4 py-3 text-xs text-emerald-200 leading-relaxed">
                  भुक्तानीको स्क्रिनसट यहाँ अपलोड गर्नुपर्दैन — तल <strong>WhatsApp</strong> वा <strong>Submit</strong> थिचेपछि सिधै WhatsApp च्याटमा स्क्रिनसट पठाउनुहोस्।
                </div>
              </div>
            </>
          )}

          {/* Bottom CTA Row */}
          {isFreeCourse ? (
            <div className="pt-4">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-zinc-950 font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/20 whitespace-nowrap active:scale-[0.98]"
              >
                <span>{isSubmitting ? 'Enrolling...' : 'Enroll'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 pt-4">
              <a
                href={buildWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleWhatsappClick}
                className="min-h-[48px] rounded-xl border border-emerald-500/60 bg-emerald-950/15 hover:bg-emerald-950/35 text-emerald-400 font-semibold text-sm flex items-center justify-center gap-2 transition whitespace-nowrap active:scale-[0.98]"
              >
                <WhatsAppIcon className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </a>

              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[48px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-red-600/20 whitespace-nowrap active:scale-[0.98]"
              >
                <span>{isSubmitting ? 'Sending...' : 'Submit'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}
        </form>
        </>
        )}
      </div>
    </div>
  );
};

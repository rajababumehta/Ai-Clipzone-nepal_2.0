import React, { useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  FileText,
  Trash2,
  Mail,
  Phone,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Smartphone,
  RotateCcw,
} from 'lucide-react';
import { SiteSettingsConfig } from '../types';

export type LegalPageType = 'privacy-policy' | 'terms' | 'refund-policy' | 'delete-account';

interface LegalPagesViewProps {
  page: LegalPageType;
  siteSettings: SiteSettingsConfig;
  userEmail?: string | null;
  userName?: string | null;
  onBack: () => void;
  onSwitchPage: (next: LegalPageType) => void;
  onClearLocalData: () => void;
}

export const LegalPagesView: React.FC<LegalPagesViewProps> = ({
  page,
  siteSettings,
  userEmail,
  userName,
  onBack,
  onSwitchPage,
  onClearLocalData,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedSuccess, setClearedSuccess] = useState(false);

  const instituteName = siteSettings.instituteName || 'HamroLms';
  const supportEmail = siteSettings.supportEmail || 'support.hamrolms@gmail.com';
  const supportPhone = siteSettings.supportPhone || '9763323268';
  const digitsOnly = supportPhone.replace(/[^0-9]/g, '');
  const whatsappClean = digitsOnly.startsWith('977') ? digitsOnly : `977${digitsOnly}`;

  const deletionMailto = `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(
    `${instituteName} - Account & Data Deletion Request`
  )}&body=${encodeURIComponent(
    `Hello ${instituteName} Team,\n\nPlease permanently delete my student account and associated personal records.\nName: ${
      userName || 'N/A'
    }\nEmail: ${userEmail || 'N/A'}\nPhone: \nCourse Code (if any): \n\nThank you.`
  )}`;

  const handleConfirmClearLocal = () => {
    onClearLocalData();
    setConfirmClear(false);
    setClearedSuccess(true);
  };

  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-8 px-1 sm:px-2 text-left space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {/* Sub-page Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 border border-zinc-800/90 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => onSwitchPage('privacy-policy')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'privacy-policy'
                ? 'bg-blue-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onSwitchPage('terms')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'terms'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => onSwitchPage('refund-policy')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'refund-policy'
                ? 'bg-amber-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Refund Policy
          </button>
          <button
            type="button"
            onClick={() => onSwitchPage('delete-account')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'delete-account'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Data Deletion
          </button>
        </div>
      </div>

      {/* Main Content Card (100% static — 0 Firestore reads) */}
      <div className="bg-zinc-950 border border-zinc-800/90 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
        {page === 'privacy-policy' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6 text-blue-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Privacy Policy — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Effective Date: 2026 • Applies to Web &amp; Google Play Store App
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">1. Information We Collect</h2>
                <p>
                  <strong>{instituteName}</strong> collects only the minimal data required to deliver
                  your courses, live classes, certificates, and support:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li>Full Name, Phone Number, and optional Email Address provided during enrollment or support.</li>
                  <li>Course enrollment status, activation keys, learning progress, and certificate metadata.</li>
                  <li>Support chat messages and optional document attachments you choose to send.</li>
                  <li>A randomized anonymous device identifier stored locally to prevent unauthorized multi-device key sharing.</li>
                  <li><strong>Local-Only Profile Photo:</strong> Your student profile photo is stored strictly on your own device (localStorage) and is never uploaded to Firebase or any remote server.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">2. How We Use Your Data</h2>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li>To unlock purchased or free courses, live classes, PDF notes, and digital certificates.</li>
                  <li>To connect enrolled students with their assigned course instructors in the Ask section.</li>
                  <li>To send optional live-class announcements or course updates when you grant notification permission.</li>
                  <li>We never sell or rent student personal data to advertisers or third-party data brokers.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">3. Third-Party Services &amp; Permissions</h2>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li><strong>Google Firebase:</strong> Used securely over HTTPS for course records, key verification, chats, and optional push notifications.</li>
                  <li><strong>YouTube Embedded Player:</strong> Video lessons played via YouTube follow <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">YouTube Terms of Service</a> and <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">Google Privacy Policy</a>.</li>
                  <li><strong>External Images (Blogger):</strong> Course and instructor images load from external HTTPS Blogger URLs.</li>
                  <li><strong>Optional Permissions:</strong> Notifications and camera/file picker are only used when you explicitly tap to enable reminders, scan a QR code, or pick a local avatar/attachment.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">4. Children&apos;s Privacy</h2>
                <p>
                  This educational platform is not knowingly directed at children under 13 without
                  parental or guardian supervision. Contact us if any child&apos;s information needs
                  removal.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">5. Data Security, Retention &amp; Deletion</h2>
                <p>
                  All traffic is encrypted over HTTPS. You may clear local device data immediately or
                  request permanent server-side deletion at any time from the{' '}
                  <button
                    type="button"
                    onClick={() => onSwitchPage('delete-account')}
                    className="text-blue-400 underline font-bold cursor-pointer"
                  >
                    Data Deletion page
                  </button>
                  .
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">6. Contact Us</h2>
                <p className="text-zinc-300">
                  For privacy questions or records requests, contact {instituteName} (Nepal) at{' '}
                  <a href={`mailto:${supportEmail}`} className="text-blue-400 underline font-semibold">
                    {supportEmail}
                  </a>{' '}
                  or call/WhatsApp{' '}
                  <span className="font-mono font-bold text-white">{supportPhone}</span>.
                </p>
              </section>
            </div>
          </>
        )}

        {page === 'terms' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <FileText className="w-6 h-6 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Terms &amp; Conditions — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Updated 2026 • Learning License, Conduct &amp; Content Policy
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">1. Course Access &amp; Single-Device License</h2>
                <p>
                  Each paid or free course activation key grants an individual, non-transferable learning
                  license for personal educational use inside {instituteName}. Access is limited to one
                  active device at a time.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">2. Anti-Piracy &amp; Intellectual Property</h2>
                <p>
                  Sharing activation keys, screen-recording, reselling, or redistributing recorded
                  lectures or PDFs without permission is strictly prohibited and may result in immediate
                  account suspension without refund.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">3. User Conduct in Chat &amp; Live Classes</h2>
                <p>
                  Respectful conduct is required inside Ask chats and live classes. Harassment, spam,
                  abusive language, or illegal links are prohibited and may result in permanent removal.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">4. Third-Party Media &amp; Copyright Claims</h2>
                <p>
                  Embedded YouTube playback follows{' '}
                  <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                    YouTube Terms of Service
                  </a>
                  . For copyright or content concerns, email{' '}
                  <a href={`mailto:${supportEmail}`} className="text-blue-400 underline font-semibold">
                    {supportEmail}
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">5. Certificates, Liability &amp; Law</h2>
                <p>
                  Digital certificates are issued where enabled by the administrator. Content is provided
                  for educational purposes without guaranteed financial outcomes. These terms are governed
                  by the applicable laws of Nepal.
                </p>
              </section>
            </div>
          </>
        )}

        {page === 'refund-policy' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <RotateCcw className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Refund &amp; Cancellation Policy — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Updated 2026 • Digital Course Enrollment &amp; Refund Guidelines
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">1. Free Courses</h2>
                <p>Free courses require no payment and can be discontinued anytime by clearing your session.</p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">2. Paid Course Refunds</h2>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li>Eligible refund requests submitted within <strong>48 hours of purchase</strong> qualify for a <strong>50% cash return</strong>, processed after 30 days of verification.</li>
                  <li><strong>Duplicate / Accidental Payments:</strong> Verified duplicate charges are reviewed for refund of the duplicate amount.</li>
                  <li>Requests submitted after 48 hours of digital course activation are generally non-refundable.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">3. Access Revocation</h2>
                <p>Once a refund is approved, the corresponding activation key and course access are deactivated.</p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">4. How to Request a Refund</h2>
                <p>
                  Email{' '}
                  <a href={`mailto:${supportEmail}`} className="text-blue-400 underline font-semibold">
                    {supportEmail}
                  </a>{' '}
                  or WhatsApp <span className="font-mono font-bold text-white">{supportPhone}</span> with
                  your name, phone number, course title, and payment receipt. Requests are reviewed within
                  3–5 business days.
                </p>
              </section>
            </div>
          </>
        )}

        {page === 'delete-account' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6 text-rose-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Account &amp; Data Deletion — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Google Play Store Data Safety &amp; Student Privacy Control
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <p>
                You can remove your cached profile, local profile photo, activation sessions, and app
                storage immediately on this device, and submit a request to permanently erase your
                server-side records.
              </p>

              {/* Step 1: Clear Local App Data */}
              <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-3">
                <div className="flex items-center gap-2 text-white font-bold text-sm">
                  <Smartphone className="w-4 h-4 text-blue-400" />
                  <span>Option A: Clear App &amp; Browser Data on This Device</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Signs you out on this device and deletes locally saved name, device-only profile photo,
                  active keys cache, and cached course state.
                </p>

                {clearedSuccess ? (
                  <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Local device data cleared and signed out successfully.</span>
                  </div>
                ) : confirmClear ? (
                  <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 space-y-2.5">
                    <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Are you sure? You will need your activation key to re-enter paid courses.</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmClearLocal}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer transition"
                      >
                        Confirm Clear Local Data
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-rose-600/20 border border-zinc-700 hover:border-rose-500/50 text-zinc-100 text-xs font-bold transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-rose-400" />
                    <span>Clear My Device Session &amp; Cached Data</span>
                  </button>
                )}
              </div>

              {/* Step 2: Request Full Server Account Deletion */}
              <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-3">
                <div className="flex items-center gap-2 text-white font-bold text-sm">
                  <Mail className="w-4 h-4 text-emerald-400" />
                  <span>Option B: Request Full Server Account &amp; Record Deletion</span>
                </div>
                <p className="text-xs text-zinc-400">
                  Verified account deletion requests (profile name, phone/email records, chat threads,
                  enrollment metadata) are deleted within <strong>7 business days</strong>. Anonymized
                  financial records may be retained only where legally required.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <a
                    href={deletionMailto}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold transition"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Email Deletion Request ({supportEmail})</span>
                  </a>
                  <a
                    href={`https://wa.me/${whatsappClean}?text=${encodeURIComponent(
                      `Hello ${instituteName}, I would like to request permanent deletion of my student account and personal data.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition"
                  >
                    <Phone className="w-4 h-4" />
                    <span>WhatsApp Support ({supportPhone})</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

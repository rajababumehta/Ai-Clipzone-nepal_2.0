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
  Cookie,
  Info,
  Globe,
  MapPin,
  BookOpen,
  Award,
  Video,
  MessageSquare,
} from 'lucide-react';
import { SiteSettingsConfig } from '../types';

export type LegalPageType =
  | 'privacy-policy'
  | 'terms'
  | 'refund-policy'
  | 'cookies-policy'
  | 'about-us'
  | 'delete-account';

const FOUNDER_NAME = 'Rajababu Mehta';
const FOUNDER_WEBSITE = 'https://rajababumehta.com.np/';
const FOUNDER_LOCATION = 'Birgunj, Nepal';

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
  const supportPhone = siteSettings.supportPhone || '9816689232';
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
            onClick={() => onSwitchPage('cookies-policy')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'cookies-policy'
                ? 'bg-purple-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Cookies Policy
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
          <button
            type="button"
            onClick={() => onSwitchPage('about-us')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
              page === 'about-us'
                ? 'bg-cyan-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            About Us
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
                  <li><strong>Google Drive (PDF Notes &amp; Document Previews):</strong> Downloadable/viewable course PDF notes and selected media previews are embedded directly from public view-only Google Drive links over HTTPS. We do not access or request permission to read your personal Google Drive files. Content loaded from Google Drive is subject to the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">Google Privacy Policy</a>.</li>
                  <li><strong>Blogger Image Hosting (External Image Sources):</strong> Course thumbnails, institute logos, instructor photos, payment QR images, and certificate graphics load over HTTPS from external Blogger / Google image URLs (<code className="text-blue-300 font-mono text-xs">blogger.googleusercontent.com</code>), which may process standard technical request data (such as IP address and browser user agent) under the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">Google Privacy Policy</a>.</li>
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
                  For privacy questions or records requests, contact {instituteName} (Founded by{' '}
                  <a
                    href={FOUNDER_WEBSITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 underline font-semibold"
                  >
                    {FOUNDER_NAME}
                  </a>
                  , {FOUNDER_LOCATION}) at{' '}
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
                <h2 className="text-base font-extrabold text-white">4. Third-Party Sources &amp; Copyright Policy</h2>
                <ul className="list-disc pl-5 space-y-1.5 text-zinc-300">
                  <li>
                    <strong>YouTube Embedded Media:</strong> Embedded YouTube playback follows{' '}
                    <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                      YouTube Terms of Service
                    </a>
                    . All YouTube trademarks and logos belong to Google LLC.
                  </li>
                  <li>
                    <strong>Google Drive PDF Notes &amp; Study Materials:</strong> Course PDF notes and document previews linked from Google Drive are provided strictly for personal educational viewing by enrolled learners under{' '}
                    <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                      Google Terms of Service
                    </a>{' '}
                    and{' '}
                    <a href="https://www.google.com/drive/terms-of-service/" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                      Google Drive Terms
                    </a>
                    . Re-uploading, reselling, or publicly sharing course PDFs is strictly prohibited.
                  </li>
                  <li>
                    <strong>Blogger Image Sources &amp; Branding:</strong> Course thumbnails, instructor photos, logos, and visual assets hosted via Blogger URLs remain the intellectual property of {instituteName} or their respective creators/instructors and are served in accordance with{' '}
                    <a href="https://www.blogger.com/content-policy" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                      Blogger Content Policy
                    </a>{' '}
                    and{' '}
                    <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                      Google Terms of Service
                    </a>
                    .
                  </li>
                  <li>
                    <strong>Copyright &amp; Takedown Requests:</strong> All original course content, notes, graphics, and platform branding are © 2026 {instituteName}. If you are a copyright owner and believe any PDF, image, or video infringes your rights, email{' '}
                    <a href={`mailto:${supportEmail}`} className="text-blue-400 underline font-semibold">
                      {supportEmail}
                    </a>{' '}
                    with the item title/URL, proof of ownership, and your contact details for prompt review and removal.
                  </li>
                </ul>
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

        {page === 'cookies-policy' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0">
                <Cookie className="w-6 h-6 text-purple-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Cookies Policy — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Updated 2026 • Essential Local Storage, Cache &amp; Embedded Media Notice
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">1. What Are Cookies &amp; Local Storage?</h2>
                <p>
                  Cookies, <code className="text-purple-300 font-mono text-xs">localStorage</code>, and
                  browser cache are small pieces of data saved on your phone or computer so websites
                  and installed apps can remember your session, speed up loading, and work smoothly.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">2. Essential Storage We Use</h2>
                <p>
                  <strong>{instituteName}</strong> uses strictly essential local storage to operate
                  learning features reliably with minimal network usage:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li><strong>Course Session &amp; Access Cache:</strong> Stores your active course code session, enrolled course list, and video watch progress on your device.</li>
                  <li><strong>Anonymous Device Identifier:</strong> A random local ID used solely to enforce single-device license security and prevent unauthorized key sharing.</li>
                  <li><strong>Local-Only Profile Photo:</strong> Any profile photo you choose is stored strictly on your device (<code className="text-purple-300 font-mono text-xs">clipzone_student_avatar</code>) and is never uploaded to Firebase or any remote server.</li>
                  <li><strong>Performance Cache (IndexedDB / localStorage):</strong> Temporarily caches public course details and offline data so pages open faster and reduce server requests.</li>
                  <li><strong>Optional Notification State:</strong> Remembers whether you opted in to live-class or announcement reminders.</li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">3. No Advertising or Tracking Cookies</h2>
                <p>
                  We do <strong>not</strong> use third-party advertising networks, behavioral tracking
                  pixels, or cross-site marketing cookies to profile students or sell browsing habits.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">4. Third-Party Embedded Media, PDFs &amp; Image Cookies</h2>
                <p>
                  Some course resources load directly from Google services:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li><strong>YouTube Embedded Players:</strong> Course videos played via YouTube may set cookies or local storage managed by YouTube / Google.</li>
                  <li><strong>Google Drive PDF Viewer:</strong> Embedded view-only PDF notes load from <code className="text-purple-300 font-mono text-xs">drive.google.com</code>, which may use functional or security cookies and browser cache to render documents smoothly.</li>
                  <li><strong>Blogger Image Hosting:</strong> Course thumbnails, instructor images, and logos served from Blogger (<code className="text-purple-300 font-mono text-xs">blogger.googleusercontent.com</code>) may use standard browser HTTP caching and Google CDN security headers.</li>
                </ul>
                <p>
                  These third-party services operate according to the{' '}
                  <a
                    href="https://policies.google.com/technologies/cookies"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 underline"
                  >
                    Google Cookie Policy
                  </a>{' '}
                  and{' '}
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 underline"
                  >
                    Google Privacy Policy
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">5. How to Manage or Clear Stored Data</h2>
                <p>
                  You can clear your saved session, local profile photo, and cached data inside this
                  app anytime from the{' '}
                  <button
                    type="button"
                    onClick={() => onSwitchPage('delete-account')}
                    className="text-blue-400 underline font-bold cursor-pointer"
                  >
                    Account &amp; Data Deletion page
                  </button>
                  , or clear cookies/site data directly through your browser or Android app settings.
                  Disabling essential storage may sign you out or limit course access features.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-extrabold text-white">6. Contact Us</h2>
                <p>
                  Questions about our Cookies Policy? Contact us at{' '}
                  <a href={`mailto:${supportEmail}`} className="text-blue-400 underline font-semibold">
                    {supportEmail}
                  </a>{' '}
                  or WhatsApp <span className="font-mono font-bold text-white">{supportPhone}</span>.
                </p>
              </section>
            </div>
          </>
        )}

        {page === 'about-us' && (
          <>
            <div className="flex items-start gap-3 border-b border-zinc-800 pb-5">
              <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
                <Info className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  About Us — {instituteName}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Online Learning &amp; AI Skills Platform • {FOUNDER_LOCATION}
                </p>
              </div>
            </div>

            <div className="space-y-5 text-sm text-zinc-300 leading-relaxed">
              <section className="space-y-2">
                <h2 className="text-base font-extrabold text-white">Our Mission</h2>
                <p>
                  <strong>{instituteName}</strong> is an accessible online learning platform built in
                  Nepal to help students, creators, and professionals master practical AI tools,
                  digital skills, and career-ready workflows in simple, easy-to-follow Nepali and
                  English lessons.
                </p>
              </section>

              <section className="space-y-2.5">
                <h2 className="text-base font-extrabold text-white">What Learners Get</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-2.5">
                    <BookOpen className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-white">Structured Video Courses</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Step-by-step recorded lessons and downloadable PDF notes.</p>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-2.5">
                    <Video className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-white">Live Classes &amp; Updates</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Interactive live sessions with optional class reminders.</p>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-2.5">
                    <MessageSquare className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-white">Direct Mentor Support</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Ask questions directly to assigned course instructors.</p>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-2.5">
                    <Award className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-white">Digital Certificates</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Earn completion certificates for eligible courses.</p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Founder Card */}
              <section className="p-5 rounded-2xl bg-gradient-to-br from-cyan-950/35 via-zinc-900 to-zinc-900 border border-cyan-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                      Founder &amp; Creator
                    </p>
                    <h2 className="text-lg sm:text-xl font-black text-white mt-0.5">
                      {FOUNDER_NAME}
                    </h2>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-200 font-semibold">
                    <MapPin className="w-3.5 h-3.5 text-rose-400" />
                    <span>{FOUNDER_LOCATION}</span>
                  </div>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {instituteName} is founded and operated by <strong>{FOUNDER_NAME}</strong> from{' '}
                  <strong>{FOUNDER_LOCATION}</strong>, dedicated to making modern AI education and
                  practical digital skills simple, affordable, and accessible for learners across Nepal.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <a
                    href={FOUNDER_WEBSITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-extrabold transition"
                  >
                    <Globe className="w-4 h-4" />
                    <span>rajababumehta.com.np</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-extrabold text-white">Official Contact &amp; Support</h2>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={`mailto:${supportEmail}`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 text-xs font-bold transition"
                  >
                    <Mail className="w-4 h-4 text-blue-400" />
                    <span>{supportEmail}</span>
                  </a>
                  <a
                    href={`https://wa.me/${whatsappClean}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition"
                  >
                    <Phone className="w-4 h-4" />
                    <span>+977-{supportPhone.replace(/^\+?977-?/, '')}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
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

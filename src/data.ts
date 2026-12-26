import type { Course, CoursePdf, Testimonial, FAQItem, PaymentQrConfig, SiteSettingsConfig } from './types.ts';

export const DEFAULT_PAYMENT_CONFIG: PaymentQrConfig = {
  esewaId: "9816689232",
  accountName: "Rajababu Mehta",
  bankName: "Global IME / Nabil Bank",
  bankAccountNo: "",
  bankBranch: "",
  whatsappNumber: "9816689232",
  qrImageUrl: "",
  paymentInstruction: "📌 Payment Instruction: Scan the QR code or send the amount to our eSewa ID, then send the payment screenshot on WhatsApp.",
};

// Official HamroLms certificate branding & signatures (from AI Master Class Course by Hamro LMS)
// Bundled directly in the app so every certificate course shows them with 0 Firestore reads, even if daily quota is exhausted.
export const DEFAULT_CERTIFICATE_LOGO_URL =
  "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjkjKubk73JVlPUIUQ24lp4iURHNx7CSfrgDObWRpkHXDB7dbbkb0kVYTtpBkEQQPV-5T5pJSXvcW4gWINlgoi9IqFMJlZzOFTmGfhLnigyKlu5UDvEFalwXOyCXG4XSl6K0TZAosgqNkhoAOaV2p_gNh936KEo42I3v7igF0KmqchSq9nsr82QU7VjN-Hu/s1600/30142.png";
export const DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL =
  "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjors8pMY8qNkSqyCoYgAT8MsTzuT_4iMUI82VAS877aiIODaEea0M2d39YCCDqP4FMPe3vPxmqeLu8iAc6QG22oR9WTD3oddtZC67BR7trr-D6f2grVczy4gToGkmaojuAYASVoK4NvQs0dwcX2wyMx8JHUyASAQx8fIlvlJZEM_83SH-SX-1C09yC1gxH/s1600/43633.png";
export const DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL =
  "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh6Oh1D5zoWNNXErG89jKNA6H5C3oiWz82sYsXW4RuVpDBlYtVr34EYo7DBdMoZCBGy0_MIC-YD051WILXbYRzdDgMHitDFknimxr2_mOnhKvUK7bZqnf0yaYJDB-PwyxrrI_cDpHnJLkMpAWFdknuPwXe2mmQu7czF11Bf7ecioJsDfAbl2Z51p2ZALyL9/s1600/44041.png";

export const cleanLegacyLogoUrl = (url?: string): string => {
  if (!url || typeof url !== 'string') return '/logo.webp';
  const trimmed = url.trim();
  if (
    !trimmed ||
    trimmed === 'null' ||
    trimmed === 'undefined' ||
    trimmed === '/logo.png' ||
    trimmed.includes('blogger.googleusercontent.com') ||
    trimmed.includes('IMG_20260817') ||
    trimmed.includes('AVvXsE') ||
    trimmed.includes('12844.png') ||
    trimmed.includes('30142.png')
  ) {
    return '/logo.webp';
  }
  return trimmed;
};

export const normalizeLegacyBrandText = (val?: string): string => {
  if (!val || typeof val !== 'string') return '';
  return val
    .replace(/AI\s*CLIPZONE\s*NEPAL/g, 'HAMROLMS')
    .replace(/AI\s*CLIPZONE/g, 'HAMROLMS')
    .replace(/a[il]\s*clipzone\s*nepal/gi, 'HamroLms')
    .replace(/a[il]\s*clipzone/gi, 'HamroLms')
    .replace(/clipzone\s*nepal/gi, 'HamroLms')
    .replace(/clipzone/gi, 'HamroLms');
};

export const normalizeLegacyContactText = (val?: string): string => {
  if (!val || typeof val !== 'string') return '';
  return val
    .replace(/976[-.\s]?332[-.\s]?3268/g, '9816689232')
    .replace(/९७६[-.\s]?३३२[-.\s]?३२६८/g, '9816689232')
    .replace(/ayush\s+chaurasiya/gi, 'Rajababu Mehta');
};

export const normalizeLegacyContactDeep = <T>(input: T): T => {
  if (typeof input === 'string') {
    return normalizeLegacyContactText(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => normalizeLegacyContactDeep(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input as Record<string, any>)) {
      out[k] = normalizeLegacyContactDeep(v);
    }
    return out as T;
  }
  return input;
};


export const DEFAULT_SITE_SETTINGS: SiteSettingsConfig = {
  siteTitle: "Hamro LMS – Online Courses & Learning Platform in Nepal",
  siteTagline: "Nepal's Online Learning Platform & Multi-Instructor LMS",
  instituteName: "Hamro LMS",
  instituteLogoUrl: "/logo.webp",
  noticeBannerText: "",
  showNoticeBanner: false,
  supportEmail: "support.hamrolms@gmail.com",
  supportPhone: "9816689232",
  certificateTitle: "CERTIFICATE",
  certificateSubtitle: "OF ACHIEVEMENT",
  certificateInstituteName: "HAMROLMS",
  certificateLogoUrl: DEFAULT_CERTIFICATE_LOGO_URL,
  certificateDescription: "an advanced training in 30+ AI Tools covering AI Video Creation, AI Image Generation, AI Music & Song Creation, Graphic Design, Website Development, Professional Presentations, and other AI-powered digital skills.",
  certificateDirectorName: "Director",
  certificateDirectorTitle: "Program Director",
  certificateDirectorSignatureUrl: DEFAULT_CERTIFICATE_DIRECTOR_SIGNATURE_URL,
  certificateCeoName: "Founder & CEO (HamroLms)",
  certificateCeoTitle: "Founder & CEO, HamroLms",
  certificateCeoSignatureUrl: DEFAULT_CERTIFICATE_CEO_SIGNATURE_URL,
  certificateTheme: "blue",
  certificateStampUrl: "",
  certificateSealText: "OFFICIAL VERIFIED CERTIFICATE • HAMROLMS",
  apkDownloadUrl: "",
};

export const COURSES: Course[] = [];

export const TESTIMONIALS: Testimonial[] = [];

export const FAQS: FAQItem[] = [];


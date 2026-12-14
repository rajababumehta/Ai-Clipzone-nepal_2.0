import type { Course, CoursePdf, Testimonial, FAQItem, PaymentQrConfig, SiteSettingsConfig } from './types.ts';

export const DEFAULT_PAYMENT_CONFIG: PaymentQrConfig = {
  esewaId: "9763323268",
  accountName: "Ayush Chaurasiya",
  bankName: "Global IME / Nabil Bank",
  bankAccountNo: "",
  bankBranch: "",
  whatsappNumber: "9763323268",
  qrImageUrl: "",
  paymentInstruction: "📌 Payment Instruction: Scan the QR code or send the amount to our eSewa ID, then send the payment screenshot on WhatsApp.",
};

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

export const DEFAULT_SITE_SETTINGS: SiteSettingsConfig = {
  siteTitle: "Hamro LMS – Online Courses & Learning Platform in Nepal",
  siteTagline: "Nepal's Online Learning Platform & Multi-Instructor LMS",
  instituteName: "Hamro LMS",
  instituteLogoUrl: "/logo.webp",
  noticeBannerText: "",
  showNoticeBanner: false,
  supportEmail: "support.hamrolms@gmail.com",
  supportPhone: "9763323268",
  certificateTitle: "CERTIFICATE",
  certificateSubtitle: "OF ACHIEVEMENT",
  certificateInstituteName: "HAMROLMS",
  certificateLogoUrl: "",
  certificateDescription: "an advanced training in 30+ AI Tools covering AI Video Creation, AI Image Generation, AI Music & Song Creation, Graphic Design, Website Development, Professional Presentations, and other AI-powered digital skills.",
  certificateDirectorName: "Director",
  certificateDirectorTitle: "Program Director",
  certificateDirectorSignatureUrl: "",
  certificateCeoName: "Founder & CEO (HamroLms)",
  certificateCeoTitle: "Founder & CEO, HamroLms",
  certificateCeoSignatureUrl: "",
  certificateTheme: "blue",
  certificateStampUrl: "",
  certificateSealText: "OFFICIAL VERIFIED CERTIFICATE • HAMROLMS",
  apkDownloadUrl: "",
};

export const COURSES: Course[] = [];

export const TESTIMONIALS: Testimonial[] = [];

export const FAQS: FAQItem[] = [];


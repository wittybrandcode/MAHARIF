import { APP_VERSION, APP_VERSION_TAG } from './appVersion';
import type { FontProject, NavigationSection } from './types';

export const WELCOME_SHOW_ON_STARTUP_KEY = 'maharif_welcome_show_on_startup';

export const APP_RELEASE_INFO = {
  brandEn: 'MAHARIF',
  brandAr: 'محارف',
  version: APP_VERSION,
  releaseTag: APP_VERSION_TAG,
  releaseDate: '2026',
  license: 'Apache-2.0',
  editionEn: 'Arabic Type Design & Engineering',
  editionAr: 'محارف لتصميم وهندسة الخطوط العربية',
  sloganEn:
    'Live variable spines, precise OpenType Arabic shaping, and direct local font compilation.',
  sloganAr:
    'دقة المتجهات والسبلاين الحي، مع تشكيل OpenType عربي أصيل وتصدير مباشر للخطوط.',
  githubUrl: 'https://github.com/wittybrandcode/MAHARIF',
  githubRepoLabel: 'wittybrandcode/MAHARIF',
  /**
   * Replaceable release splash artwork displayed inside the Welcome brand card.
   * Swap this path per release (PNG, WebP, JPG, or SVG in /public/assets/releases/).
   */
  releaseCoverImage: '/assets/releases/v1.0.0-cover.svg',
  /**
   * Renders the cropped oversized `محارف` gradient-stroke watermark over the release cover.
   * Set to false when a future version uses a standalone photographic/illustrated cover image.
   */
  releaseCoverStrokeWatermark: true,
} as const;

export interface ReleaseNoteItem {
  id: string;
  tag: string;
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
}

export const APP_RELEASE_NOTES: readonly ReleaseNoteItem[] = [
  {
    id: 'unified-versioning-exe-cleanup',
    tag: 'v1.0.2',
    titleEn: 'Unified Enterprise Versioning & Pure Desktop .exe Architecture',
    titleAr: 'توحيد رقم الإصدار تلقائياً وتنظيف التطبيق للنسخة التنفيذية .exe',
    summaryEn:
      'Single-source SemVer across boot splash, Welcome screen, header, status bar, and About modal, plus streamlined direct GitHub .exe updates with legacy PWA clutter removed.',
    summaryAr:
      'مصدر وحيد لرقم الإصدار يظهر بتناسق تام في شاشة الإقلاع والترحيب والهيدر وشريط الحالة، مع تنظيف التقنيات القديمة والاكتفاء بالنسخة التنفيذية والتحديث المباشر.',
  },
  {
    id: 'header-updates-shortcut',
    tag: 'v1.0.1',
    titleEn: 'Header Updates Shortcut & Live Download Progress',
    titleAr: 'أيقونة التحديثات في الشريط العلوي وتتبع التحميل الحي',
    summaryEn:
      'Quick What’s New & Updates button in the top header with version badge, automatic startup update consent prompt, one-click opt-out, and real MB download progress.',
    summaryAr:
      'أيقونة جديدة في الشريط العلوي للوصول السريع إلى ما الجديد والتحديثات مع رقم الإصدار، نافذة موافقة تلقائية عند التشغيل، وتتبع حي لحجم التحميل بالميغابايت.',
  },
  {
    id: 'desktop-completion-meter',
    tag: 'STUDIO',
    titleEn: 'Live Glyph Completion Meter & Direct In-App Updates',
    titleAr: 'مؤشر إنجاز الخط المباشر والتحديث الذاتي من داخل التطبيق',
    summaryEn:
      'Real-time glyph completion percentage bar in the status bar, custom MAHARIF Windows installer with diagnostics, and direct in-app updates from GitHub Releases.',
    summaryAr:
      'شريط ونسبة إنجاز حية للحروف المرسومة في شريط الحالة، مع مثبّت ويندوز مخصّص بهوية محارف وتحديث ذاتي مباشر من إصدارات GitHub.',
  },
  {
    id: 'vector-live-spine',
    tag: 'VECTOR',
    titleEn: 'Live Spine, Qalam Brush & Illustrator Bridge',
    titleAr: 'السبلاين الحي، فرشاة القلم، وجسر Illustrator',
    summaryEn:
      'Variable-width calligraphic strokes, freehand Qalam brush, Bezier node editing, Boolean ops, and 1:1 Adobe Illustrator JSX artboard sync.',
    summaryAr:
      'مسارات حية متغيرة السماكة وفرشاة قلم عربية وتحرير بيزييه وعمليات Boolean مع جسر مزامنة 1:1 لـ Adobe Illustrator.',
  },
  {
    id: 'arabic-shaping-harfbuzz',
    tag: 'HARFBUZZ',
    titleEn: 'Native Arabic Shaping, Anchors & RTL Kerning',
    titleAr: 'ربط عربي أصيل، مرتكزات وتقارب متكامل',
    summaryEn:
      'Joining-aware positional forms, auto Arabic siblings, Lam-Alef MarkToLigature anchors, smart dot components, class kerning, and live HarfBuzz proofing.',
    summaryAr:
      'أشكال موضعية ذكية، توليد الأشقاء العرب، تراكيب لام ألف، مرتكزات التشكيل والربط، تقارب فئوي ومعاينة حية بمحرك HarfBuzz.',
  },
  {
    id: 'variable-foundry-studio',
    tag: 'VARIABLE',
    titleEn: '4-Axis Variable Fonts & Multi-Foundry Profiles',
    titleAr: 'خطوط متغيرة بأربعة محاور وبروفايلات المسبك',
    summaryEn:
      'Continuous wght, CNTR, wdth, and Arabic Kashida (KASH) axes, saved Foundry Profiles, Studio Preferences, and an interactive Workflow Guide.',
    summaryAr:
      'دعم محاور السماكة والتباين والعرض والكشيدة (KASH) مع بروفايلات المسبك المتعددة وتفضيلات التطبيق ودليل مسار التصميم التفاعلي.',
  },
  {
    id: 'sfnt-offline-export',
    tag: 'EXPORT',
    titleEn: 'Offline OTF / TTF / WOFF2, UFO v3 & .mft Packages',
    titleAr: 'تصدير محلي لملفات OTF / TTF / WOFF2 وUFO v3 و.mft',
    summaryEn:
      'Production SFNT binary compilation with commercial QA audit, overlap removal, Webfont Kit ZIP, print specimen, and local-first offline storage.',
    summaryAr:
      'بناء ثنائي كامل لجداول الخطوط مع الفحص التجاري وإزالة التداخلات وحزمة الويب والعينة التجارية والعمل محلياً دون اتصال.',
  },
] as const;

export type WelcomeShortcutActionId =
  | 'workspace'
  | 'inventory'
  | 'metrics'
  | 'preview'
  | 'build'
  | 'projects';

export interface WelcomeShortcutItem {
  id: WelcomeShortcutActionId;
  section: NavigationSection;
  requiresProject: boolean;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  shortcutHint: string;
}

export const WELCOME_SHORTCUT_ITEMS: readonly WelcomeShortcutItem[] = [
  {
    id: 'workspace',
    section: 'workspace',
    requiresProject: true,
    titleEn: 'Glyph Workspace',
    titleAr: 'مساحة الرسم',
    descriptionEn: 'Draw live variable spines, Bezier paths, and calligraphic terminals.',
    descriptionAr: 'رسم المنحنيات المتجهية والسبلاين الحي ونهايات الخط العربي.',
    shortcutHint: 'W / P / N',
  },
  {
    id: 'inventory',
    section: 'inventory',
    requiresProject: true,
    titleEn: 'Glyph Inventory',
    titleAr: 'مخزون الحروف',
    descriptionEn: 'Browse all Arabic positional forms, diacritics, and batch SVG imports.',
    descriptionAr: 'تصفح جميع أشكال الحروف العربية والتشكيل والاستيراد المجمع.',
    shortcutHint: '154+',
  },
  {
    id: 'metrics',
    section: 'metrics',
    requiresProject: true,
    titleEn: 'Metrics & Kerning',
    titleAr: 'المقاييس والتقارب',
    descriptionEn: 'Tune vertical metrics, mark anchors, sidebearings, and kerning pairs.',
    descriptionAr: 'ضبط الخطوط المرجعية والمرتكزات والهوامش الجانبية وأزواج التقارب.',
    shortcutHint: 'GPOS',
  },
  {
    id: 'preview',
    section: 'preview',
    requiresProject: true,
    titleEn: 'Shaping & Preview',
    titleAr: 'الربط والمعاينة',
    descriptionEn: 'Verify real Arabic joining, ligatures, and mark positioning with HarfBuzz.',
    descriptionAr: 'اختبار الربط العربي والتراكيب ومواضع التشكيل بمحرك HarfBuzz.',
    shortcutHint: 'GSUB',
  },
  {
    id: 'build',
    section: 'build',
    requiresProject: true,
    titleEn: 'Build & Export',
    titleAr: 'البناء والتصدير',
    descriptionEn: 'Validate outlines and compile OTF, TTF, Variable Fonts, and WOFF2 web kits.',
    descriptionAr: 'فحص المسارات وتصدير OTF و TTF والخطوط المتغيرة وحزم الويب WOFF2.',
    shortcutHint: 'OTF / VF',
  },
  {
    id: 'projects',
    section: 'projects',
    requiresProject: false,
    titleEn: 'Projects Library',
    titleAr: 'مكتبة المشاريع',
    descriptionEn: 'Switch font projects, restore snapshots, or import .mft archives.',
    descriptionAr: 'إدارة مشاريع الخطوط واستعادة النسخ الاحتياطية وملفات MFT.',
    shortcutHint: '.mft',
  },
] as const;

/**
 * Decides whether the welcome launch screen should appear on initial app open.
 * Honors `?autostart=1` / `?skipWelcome=1` URL flags as well as the user's
 * persisted startup preference.
 */
export function shouldShowWelcomeOnStartup(params: {
  search?: string;
  storedPreference?: string | null;
}): boolean {
  const search = params.search ?? '';
  if (search) {
    const query = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    if (query.get('autostart') === '1' || query.get('skipWelcome') === '1') {
      return false;
    }
    if (query.get('welcome') === '1') {
      return true;
    }
  }
  if (params.storedPreference === 'false') {
    return false;
  }
  return true;
}

export function readWelcomeStartupPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(WELCOME_SHOW_ON_STARTUP_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function persistWelcomeStartupPreference(showOnStartup: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WELCOME_SHOW_ON_STARTUP_KEY, showOnStartup ? 'true' : 'false');
  } catch {
    // Ignore private-mode storage restrictions
  }
}

/**
 * Resolves the target project that quick-launch shortcuts from the Welcome Screen
 * should open directly when the user clicks a project-scoped tab (e.g. Workspace).
 */
export function resolveWelcomeTargetProject(
  projects: readonly FontProject[],
  activeProjectId: string | null,
): FontProject | null {
  if (projects.length === 0) return null;
  if (activeProjectId) {
    const active = projects.find((p) => p.id === activeProjectId);
    if (active) return active;
  }
  const firstActive = projects.find((p) => !p.archived);
  return firstActive ?? projects[0] ?? null;
}

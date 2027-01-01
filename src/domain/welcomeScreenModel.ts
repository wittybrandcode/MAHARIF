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
    id: 'maharif-v1-5-0-official-brand-identity-and-desktop-polish',
    tag: 'v1.5.0',
    titleEn: 'Official Calligraphic Brand Identity, Reliable Window Close & Streamlined Updates UI',
    titleAr: 'الهوية الخطية الرسمية الجديدة، إصلاح إغلاق النافذة على ويندوز، وتبسيط واجهة التحديثات',
    summaryEn:
      'Adopted the official new MAHARIF calligraphic vector wordmark (with its signature lime diamond nuqta) alongside the unified square app icon across the top header, Welcome hero & outline watermark, About modal, RTL vector boot animation, Windows NSIS installer art, and 1200×630 OpenGraph share card; fixed Windows desktop × window closing with native Tauri v2 close permissions and a safe autosave-flush fallback; redesigned the in-app Update modal with clean RTL/LTR version transitions, release metadata, and noise-free bilingual highlights; added prefers-reduced-motion boot handling and a pluggable boot motion config; and upgraded SEO/OpenGraph/JSON-LD metadata plus launch documentation.',
    summaryAr:
      'اعتماد الشعار الخطي الرسمي الجديد لمحارف بمساراته المتجهية الأصلية ونقطته الماسية الخضراء مع تثبيت الأيقونة المربعة الموحّدة لجميع صيغ الأيقونات عبر الشريط العلوي، شاشة الترحيب والعلامة المائية الخلفية، نافذة «عن محارف»، حركة الإقلاع المتجهية، رسومات مثبّت ويندوز NSIS، وبطاقة المشاركة الاجتماعية 1200×630؛ حل جذري لمشكلة إغلاق نافذة التطبيق من زر × على ويندوز مع حفظ آمن للتعديلات المعلّقة؛ إعادة تصميم نافذة التحديثات لتكون هادئة وواضحة بعرض سليم للاتجاه والملخصات دون رموز Markdown خام؛ دعم كامل لتفضيل تقليل الحركة prefers-reduced-motion عند الإقلاع مع محوّل حركة قابل للتوسّع؛ وترقية وسوم SEO وOpenGraph وJSON-LD وتوثيق الإطلاق.',
  },
  {
    id: 'maharif-v1-4-0-stability-performance-and-release-qa',
    tag: 'v1.4.0',
    titleEn: 'Stability Release: RTL/LTR QA, Bulletproof Undo & Snapshots, Large-Font Speed & Hardened Self-Updater',
    titleAr: 'إصدار الاستقرار الشامل: تدقيق RTL/LTR، تراجع وحفظ تلقائي محصّن، أداء الخطوط الكبيرة، وتحديث ذاتي معزّز',
    summaryEn:
      'Comprehensive bilingual RTL/LTR layout and Arabic terminology unification across all screens and modals; per-project Undo/Redo isolation with safe autosave, snapshot restore checkpoints, and an unsaved-changes close guard; high-responsiveness rendering and memory cleanup for 150+ glyph projects (viewport-culled inventory, off-thread compilation, LRU WebView2 FontFace cache); deeper SFNT checksum & commercial OS/2/name export verification across OTF/TTF/WOFF/WOFF2 and Variable Fonts; plus a hardened Windows desktop self-updater with mid-download cancel, timeout/disconnect recovery, SHA-256 + PE validation, and unified recursive CI test gates.',
    summaryAr:
      'تدقيق شامل لتخطيط RTL/LTR وتوحيد المصطلحات العربية عبر جميع الشاشات والنوافذ، عزل صارم لمكدسات التراجع/الإعادة لكل مشروع مع حفظ تلقائي آمن ولقطات استعادة فورية وتنبيه قبل الإغلاق عند وجود تعديلات غير محفوظة، تحسين استجابة اللوحة وتقليص استهلاك ذاكرة WebView2 للخطوط الكبيرة (150+ محرفاً) عبر عرض افتراضي للمخزون وبناء في خيط خلفي، تدقيق تجاري أعمق لمجاميع SFNT وجداول OS/2 و name لصيغ OTF/TTF/WOFF/WOFF2 والخطوط المتغيرة، وتقوية نظام التحديث الذاتي في نسخة ويندوز بدعم إلغاء التحميل واستعادة الانقطاع والتحقق الأمني SHA-256 و PE مع توحيد بوابة اختبارات CI.',
  },
  {
    id: 'maharif-v1-3-0-shaping-metrics-and-commercial-specimen',
    tag: 'v1.3.0',
    titleEn: 'Visual Metrics Drag, Fast Arabic Kerning & Anchors, Advanced Preview & Commercial Specimen Studio',
    titleAr: 'سحب الهوامش البصري، تقارب ومرتكزات أسرع، معاينة عربية متقدمة، ومولّد عينات تجارية PNG وA4 PDF',
    summaryEn:
      'Direct visual drag handles for RSB, LSB, and Advance Width with Arabic rhythm spacing strings and one-click Linked Metrics; instant common Arabic kerning pair jumper with Alt+Arrow nudging, live compound diacritic collision previews, and one-click Auto-Suggest Anchors; curated Arabic text templates with active-only OpenType feature toggles and a 12px–120px Side-by-Side Comparison Studio (Light/Dark & Before/After); plus an offline Commercial Specimen Studio exporting crisp 16:9 Social Cards (PNG) and print-ready ISO A4 PDF sheets in Dark, Light, and Paper themes directly through Windows native save dialogs.',
    summaryAr:
      'سحب بصري مباشر لخطوط الهوامش وعرض التقدّم مع شريط إيقاع عربي وربط فوري للمقاييس المتشابهة، تنقّل سريع بين أزواج التقارب العربية الشائعة بتعديل Alt+الأسهم ومعاينة حيّة لتراكب الحركات واقتراح تلقائي لمواضع المرتكزات، حزمة قوالب نصوص عربية مع عرض ميزات OpenType الفعّالة فقط ووضع مقارنة جنباً إلى جنب (فاتح/داكن وقبل/بعد بين 12px و120px)، إلى جانب مولّد عينات طباعة تجارية دون إنترنت لتصدير بطاقات عرض اجتماعي PNG وملفات A4 PDF بسمات داكنة وفاتحة وورقية مباشرة عبر حوار الحفظ الأصلي لويندوز.',
  },
  {
    id: 'maharif-v1-2-0-arabic-drawing-and-calligraphy-ux',
    tag: 'v1.2.0',
    titleEn: 'Live Arabic Context Strip, Precision Bezier/Qalam Tools, Smart Snap & Streamlined Import/Bridge',
    titleAr: 'شريط الكلمة السياقية الحيّة، دقّة بيزييه والقلم، الالتقاط الذكي وتنظيف المسار، واستيراد وجسر Illustrator محسّنان',
    summaryEn:
      'Collapsible Live Context Strip showing the active glyph inside real connected Arabic words with click-to-jump; symmetric/Alt-broken/Shift-locked Bezier handles, Harmonize Handles, one-click Add Extremes, and live Qalam nib angle/width preview; Smart Guides snapping to baseline/cap/dot/neighbor axes with one-click Clean Up Path and quiet path-hygiene alerts; plus live-metric SVG single & batch import with optional node reduction, direct .svg and .otf/.ttf drag-and-drop across Workspace & Inventory, and a 3-stage 1:1 Artboard Sync bar for Adobe Illustrator Bridge.',
    summaryAr:
      'شريط كلمة سياقية حي قابل للطي يعرض الحرف الجاري رسمه داخل كلمات عربية متصلة مع النقر للانتقال الفوري، ترقية مقابض بيزييه (سحب متماثل، كسر بـ Alt، قفل بـ Shift، وموازنة المقابض) وإضافة نقاط التطرف بضغطة واحدة ومعاينة عرض وزاوية القلم قبل الرسم، الالتقاط الذكي بخطوط إرشاد لحظية وإجراء «تنظيف المسار» وتنبيه هادئ لعكس الاتجاه والتداخل الذاتي، إلى جانب معاينة فورية لخط الأساس وتقليل النقاط في استيراد SVG الفردي والمجمّع، وسحب وإفلات مباشر لملفات .svg و.otf/.ttf، وشريط خطوات تزامن 1:1 واضح في جسر Adobe Illustrator.',
  },
  {
    id: 'maharif-v1-1-0-ui-simplification-and-visual-craft',
    tag: 'v1.1.0',
    titleEn: 'UI Simplification, Focus Mode, Upgraded Library & Unified Dialog Craft',
    titleAr: 'تبسيط الواجهة، وضع التركيز، ترقية المشاريع والمخزون، وتوحيد النوافذ والتباين',
    summaryEn:
      'Streamlined top header and bottom status bar; smart contextual inspector with 4-group tool dock and Tab Focus Mode; architectural project cards with live specimens and overflow menus; instant-contrast Glyph Inventory with flat quick filters; and unified StudioModal chrome with WCAG AA contrast and balanced Cairo/JetBrains Mono typography.',
    summaryAr:
      'تبسيط الهيدر وشريط الحالة، لوحة خصائص سياقية ذكية مع 4 مجموعات أدوات ووضع التركيز (Tab)، بطاقات مشاريع أنظف بعينات حيّة وقائمة إجراءات منظّمة، مخزون حروف بتباين فوري وفلترة سريعة مسطّحة، وتوحيد شامل للنوافذ الحوارية وتباين WCAG AA وتوازن خط Cairo مع الأرقام.',
  },
  {
    id: 'maharif-v1-0-1-brand-icon-and-updates-ui',
    tag: 'v1.0.1',
    titleEn: 'New MAHARIF App Icon, Orange Logo Reload & Header Changelog',
    titleAr: 'أيقونة محارف الجديدة، سلوك إعادة التحميل البرتقالي، وأيقونة سجل التحديثات',
    summaryEn:
      'Unified new geometric MAHARIF icon across Windows .exe, installer, taskbar, and studio UI; minimalist orange pulsing logo reload behavior on boot; and an always-visible header icon showing the current version and changelog.',
    summaryAr:
      'اعتماد أيقونة محارف الهندسية الجديدة في ملف EXE والمثبّت وشريط المهام وواجهة التطبيق، تحويل طلب إعادة التحميل عند الإقلاع إلى سلوك بصري برتقالي أنيق على الشعار، وإضافة أيقونة دائمة في الهيدر لعرض الإصدار وسجل التغييرات.',
  },
  {
    id: 'maharif-v1-desktop-release',
    tag: 'v1.0.0',
    titleEn: 'MAHARIF Desktop Release & Built-In Auto-Updates',
    titleAr: 'الإصدار الرسمي الأول لسطح المكتب مع نظام التحديث الذاتي',
    summaryEn:
      'Native Windows desktop studio with live glyph completion meter, unified versioning, and automatic direct updates from GitHub Releases.',
    summaryAr:
      'نسخة ويندوز أصلية مستقلة مع مؤشر إنجاز حي للحروف، ترقيم إصدارات موحّد، ونظام تحديث ذاتي مباشر من داخل التطبيق عبر إصدارات GitHub.',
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

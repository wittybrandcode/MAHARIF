import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AnchorClass,
  GlyphCategory,
  GlyphForm,
  GlyphStatus,
  JoiningType,
  NavigationSection,
  SnapTarget,
  ValidationIssue,
} from '../domain/types';
import { translateKey, type DictionaryKey } from './dictionaries';

export type { DictionaryKey };
export { STUDIO_DICTIONARIES, STUDIO_DICTIONARY, translateKey } from './dictionaries';

export type UiLocale = 'en' | 'ar';

export const UI_LOCALE_STORAGE_KEY = 'afstudio_ui_locale';

export const STUDIO_BRAND = {
  en: 'MAHARIF',
  ar: 'محارف',
  bilingual: 'محارف · MAHARIF',
  subtitleEn: 'Arabic Type & Font Engineering Studio',
  subtitleAr: 'استوديو محارف لتصميم وهندسة الخطوط العربية',
  documentTitleEn: 'MAHARIF — Arabic Font Studio',
  documentTitleAr: 'محارف | MAHARIF — استوديو الخطوط العربية',
} as const;

export function getStudioBrandLabel(locale: UiLocale): string {
  return locale === 'ar' ? STUDIO_BRAND.ar : STUDIO_BRAND.en;
}

export function normalizeUiLocale(raw: string | null | undefined): UiLocale {
  return raw === 'ar' ? 'ar' : 'en';
}

export function readStoredUiLocale(): UiLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    return normalizeUiLocale(window.localStorage.getItem(UI_LOCALE_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

export function getActiveUiLocale(): UiLocale {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.uiLocale;
    if (attr === 'ar' || attr === 'en') {
      return attr;
    }
  }
  return readStoredUiLocale();
}

export function persistUiLocale(locale: UiLocale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota or private-mode restriction
  }
}

export function localizeSectionTitle(section: NavigationSection, locale: UiLocale): string {
  const map: Record<NavigationSection, { en: string; ar: string }> = {
    projects: { en: 'Projects', ar: 'المشاريع' },
    inventory: { en: 'Inventory', ar: 'المخزون' },
    workspace: { en: 'Workspace', ar: 'الرسم' },
    bridge: { en: 'AI Bridge', ar: 'جسر Illustrator' },
    metrics: { en: 'Metrics & Kerning', ar: 'المقاييس والتقارب' },
    kerning: { en: 'Kerning', ar: 'التقارب' },
    shaping: { en: 'Arabic Shaping', ar: 'الربط' },
    preview: { en: 'Shaping & Preview', ar: 'الربط والمعاينة' },
    validation: { en: 'Validation', ar: 'الفحص' },
    build: { en: 'Build & Export', ar: 'البناء والتصدير' },
    settings: { en: 'Project Settings', ar: 'إعدادات المشروع' },
  };
  return map[section][locale];
}

export function localizeGlyphCategory(
  category: GlyphCategory | 'latin_letters',
  locale: UiLocale,
): string {
  const map: Record<GlyphCategory | 'latin_letters', { en: string; ar: string }> = {
    arabic_letters: { en: 'Arabic Letters', ar: 'الحروف العربية' },
    hamza_forms: { en: 'Hamza & Variants', ar: 'الهمزات والأشكال' },
    diacritics: { en: 'Diacritics & Marks', ar: 'الحركات والتشكيل' },
    numerals: { en: 'Numerals', ar: 'الأرقام' },
    punctuation: { en: 'Punctuation', ar: 'علامات الترقيم' },
    ligatures: { en: 'Ligatures', ar: 'التراكيب (لام ألف)' },
    alternates: { en: 'Stylistic Alternates', ar: 'البدائل الأسلوبية' },
    latin_letters: { en: 'Latin Letters', ar: 'الحروف اللاتينية' },
    ornaments: { en: 'Ornaments', ar: 'الزخارف' },
    symbols: { en: 'Symbols', ar: 'الرموز' },
  };
  return map[category][locale];
}

export function localizeGlyphForm(form: GlyphForm, locale: UiLocale): string {
  const map: Record<GlyphForm, { en: string; ar: string }> = {
    isolated: { en: 'Isolated', ar: 'منفصل' },
    initial: { en: 'Initial', ar: 'بداية' },
    medial: { en: 'Medial', ar: 'وسط' },
    final: { en: 'Final', ar: 'نهاية' },
    mark: { en: 'Mark', ar: 'حركة' },
    ligature: { en: 'Ligature', ar: 'تركيب' },
    symbol: { en: 'Symbol', ar: 'رمز' },
  };
  return map[form][locale];
}

export function localizeJoiningType(joiningType: JoiningType, locale: UiLocale): string {
  const map: Record<JoiningType, { en: string; ar: string }> = {
    dual: { en: 'Dual-joining (4 forms)', ar: 'ربط ثنائي (4 أشكال)' },
    right: { en: 'Right-joining (2 forms)', ar: 'ربط يميني (شكلان)' },
    non_joining: { en: 'Non-joining (1 form)', ar: 'غير متصل (شكل واحد)' },
    transparent: { en: 'Transparent mark', ar: 'علامة تشكيل شفافة' },
    join_causing: { en: 'Join-causing', ar: 'رابط سياقي' },
    ligature: { en: 'Mandatory ligature', ar: 'تركيب إلزامي' },
  };
  return map[joiningType][locale];
}

export function localizeGlyphStatus(status: GlyphStatus, locale: UiLocale): string {
  const map: Record<GlyphStatus, { en: string; ar: string }> = {
    empty: { en: 'Empty', ar: 'فارغ' },
    imported: { en: 'Imported', ar: 'مستورد' },
    needs_review: { en: 'Needs Review', ar: 'يحتاج مراجعة' },
    invalid: { en: 'Invalid', ar: 'غير صالح' },
    ready: { en: 'Ready', ar: 'جاهز' },
  };
  return map[status][locale];
}

export function localizeSnapTarget(target: SnapTarget, locale: UiLocale): string {
  const map: Record<SnapTarget, { en: string; ar: string }> = {
    anchors: { en: 'Anchor Points', ar: 'نقاط التثبيت (Anchors)' },
    metrics: { en: 'Baseline & Metrics', ar: 'خط الأساس والمقاييس' },
    guides: { en: 'User Guides', ar: 'الأدلة اليدوية' },
    advance_width: { en: 'Advance Width', ar: 'عرض التقدم (AW)' },
    side_bearings: { en: 'Side Bearings', ar: 'الحواشي الجانبية (LSB/RSB)' },
    glyph_bounds: { en: 'Glyph Bounds', ar: 'حدود الرسم' },
    smart_alignment: { en: 'Smart Alignment', ar: 'المحاذاة الذكية' },
    grid: { en: 'Grid', ar: 'الشبكة' },
    nodes: { en: 'Vector Nodes', ar: 'عقد المسار' },
  };
  return map[target][locale];
}

export function localizeAnchorClassLabel(anchorClass: AnchorClass, locale: UiLocale): string {
  const map: Record<AnchorClass, { en: string; ar: string }> = {
    top: { en: 'Top (Base)', ar: 'أعلى (حرف أساس)' },
    bottom: { en: 'Bottom (Base)', ar: 'أسفل (حرف أساس)' },
    mark_top: { en: 'Mark Top', ar: 'أعلى (حركة)' },
    mark_bottom: { en: 'Mark Bottom', ar: 'أسفل (حركة)' },
    entry: { en: 'Cursive Entry', ar: 'نقطة دخول (Entry)' },
    exit: { en: 'Cursive Exit', ar: 'نقطة خروج (Exit)' },
    custom: { en: 'Custom', ar: 'مخصص' },
  };
  return map[anchorClass][locale];
}

export function localizeValidationCategory(
  category: ValidationIssue['category'],
  locale: UiLocale,
): string {
  const map: Record<ValidationIssue['category'], { en: string; ar: string }> = {
    metadata: { en: 'metadata', ar: 'البيانات' },
    metrics: { en: 'metrics', ar: 'المقاييس' },
    inventory: { en: 'inventory', ar: 'المخزون' },
    shaping: { en: 'shaping', ar: 'الربط' },
    outline: { en: 'outline', ar: 'المسار' },
    anchors: { en: 'anchors', ar: 'المرتكزات' },
    binary: { en: 'binary', ar: 'الملف المبني' },
  };
  return map[category][locale];
}

export interface UiLocaleContextValue {
  locale: UiLocale;
  setLocale: (next: UiLocale) => void;
  toggleLocale: () => void;
  tr: (en: string, ar: string) => string;
  t: (key: DictionaryKey, vars?: Readonly<Record<string, string | number>>) => string;
}

const UiLocaleContext = createContext<UiLocaleContextValue>({
  locale: 'en',
  setLocale: () => undefined,
  toggleLocale: () => undefined,
  tr: (en) => en,
  t: (key, vars) => translateKey(key, 'en', vars),
});

function applyDocumentUiLocale(locale: UiLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.uiLocale = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.title =
      locale === 'ar' ? STUDIO_BRAND.documentTitleAr : STUDIO_BRAND.documentTitleEn;
  }
}

export function UiLocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<UiLocale>(() => readStoredUiLocale());

  const setLocale = useCallback((next: UiLocale) => {
    applyDocumentUiLocale(next);
    persistUiLocale(next);
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: UiLocale = prev === 'en' ? 'ar' : 'en';
      applyDocumentUiLocale(next);
      persistUiLocale(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyDocumentUiLocale(locale);
  }, [locale]);

  const tr = useCallback((en: string, ar: string) => (locale === 'ar' ? ar : en), [locale]);
  const t = useCallback(
    (key: DictionaryKey, vars?: Readonly<Record<string, string | number>>) =>
      translateKey(key, locale, vars),
    [locale],
  );

  const value = useMemo<UiLocaleContextValue>(
    () => ({ locale, setLocale, toggleLocale, tr, t }),
    [locale, setLocale, toggleLocale, tr, t],
  );

  return <UiLocaleContext.Provider value={value}>{children}</UiLocaleContext.Provider>;
}

export function useUiLocale(): UiLocaleContextValue {
  return useContext(UiLocaleContext);
}

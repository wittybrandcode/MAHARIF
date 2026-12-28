import type { FontProject, NavigationSection } from './types';
import { STUDIO_BRAND, localizeSectionTitle, type UiLocale } from '../i18n/uiLocale';

export type PrimaryNavGroupKey = 'studio' | 'authoring' | 'arabic' | 'delivery';

export interface PrimaryNavSpecItem {
  id: NavigationSection;
  labelEn: string;
  labelAr: string;
  compactLabelEn?: string;
  compactLabelAr?: string;
  requiresProject: boolean;
  group: PrimaryNavGroupKey;
}

export const PRIMARY_NAV_GROUPS: ReadonlyArray<{
  key: PrimaryNavGroupKey;
  labelEn: string;
  labelAr: string;
}> = [
  { key: 'studio', labelEn: 'Studio', labelAr: 'الاستوديو' },
  { key: 'authoring', labelEn: 'Authoring', labelAr: 'التصميم والرسم' },
  { key: 'arabic', labelEn: 'Arabic Script', labelAr: 'الخط العربي' },
  { key: 'delivery', labelEn: 'Build & Export', labelAr: 'البناء والتصدير' },
];

export const PRIMARY_NAV_ITEMS: ReadonlyArray<PrimaryNavSpecItem> = [
  {
    id: 'projects',
    labelEn: 'Projects',
    labelAr: 'المشاريع',
    requiresProject: false,
    group: 'studio',
  },
  {
    id: 'inventory',
    labelEn: 'Inventory',
    labelAr: 'المخزون',
    requiresProject: true,
    group: 'authoring',
  },
  {
    id: 'workspace',
    labelEn: 'Workspace',
    labelAr: 'الرسم',
    requiresProject: true,
    group: 'authoring',
  },
  {
    id: 'bridge',
    labelEn: 'AI Bridge',
    labelAr: 'جسر Illustrator',
    compactLabelEn: 'Bridge',
    compactLabelAr: 'الجسر',
    requiresProject: true,
    group: 'authoring',
  },
  {
    id: 'metrics',
    labelEn: 'Metrics & Kerning',
    labelAr: 'المقاييس والتقارب',
    compactLabelEn: 'Metrics',
    compactLabelAr: 'المقاييس',
    requiresProject: true,
    group: 'authoring',
  },
  {
    id: 'preview',
    labelEn: 'Shaping & Preview',
    labelAr: 'الربط والمعاينة',
    compactLabelEn: 'Preview',
    compactLabelAr: 'المعاينة',
    requiresProject: true,
    group: 'arabic',
  },
  {
    id: 'build',
    labelEn: 'Build & Export',
    labelAr: 'البناء والتصدير',
    compactLabelEn: 'Export',
    compactLabelAr: 'التصدير',
    requiresProject: true,
    group: 'delivery',
  },
];

/**
 * Collapses legacy / nested sub-sections onto their top-level primary navigation tab.
 */
export function normalizeStudioSection(section: NavigationSection): NavigationSection {
  if (section === 'kerning') return 'metrics';
  if (section === 'shaping') return 'preview';
  if (section === 'validation') return 'build';
  return section;
}

export interface ResolvedNavLabels {
  fullLabel: string;
  compactLabel: string;
  hasCompactVariant: boolean;
}

export function resolveNavItemLabels(
  item: PrimaryNavSpecItem,
  locale: UiLocale,
): ResolvedNavLabels {
  const fullLabel = locale === 'ar' ? item.labelAr : item.labelEn;
  const compactLabel =
    locale === 'ar'
      ? (item.compactLabelAr ?? item.labelAr)
      : (item.compactLabelEn ?? item.labelEn);
  return {
    fullLabel,
    compactLabel,
    hasCompactVariant: compactLabel !== fullLabel,
  };
}

export interface HeaderBreadcrumbModel {
  /** Localized studio brand text exposed for breadcrumb semantics & accessibility. */
  brandText: string;
  /** Whether the visible brand text should render next to the Arabic wordmark (true in LTR, false in RTL to avoid محارف | محارف). */
  showVisibleBrandText: boolean;
  /** Concise active context label (project name when inside a project, or Projects when on the library view). */
  contextLabel: string;
  /** True when contextLabel represents an active font project name. */
  isProjectContext: boolean;
  /** Optional secondary section hint shown only on ultra-wide viewports when in a secondary route (e.g. Project Settings). */
  secondaryHint: string | null;
}

export function resolveHeaderBreadcrumb(params: {
  locale: UiLocale;
  activeProject: Pick<FontProject, 'metadata'> | null;
  activeSection: NavigationSection;
}): HeaderBreadcrumbModel {
  const { locale, activeProject, activeSection } = params;
  const brandText = locale === 'ar' ? STUDIO_BRAND.ar : STUDIO_BRAND.en;
  const showVisibleBrandText = locale !== 'ar';

  if (activeProject && activeSection !== 'projects') {
    const family = activeProject.metadata.familyName.trim();
    const style = activeProject.metadata.styleName.trim();
    const contextLabel = [family, style].filter(Boolean).join(' ') || (locale === 'ar' ? 'مشروع بدون اسم' : 'Untitled Font');
    const secondaryHint =
      activeSection === 'settings' ? localizeSectionTitle(activeSection, locale) : null;
    return {
      brandText,
      showVisibleBrandText,
      contextLabel,
      isProjectContext: true,
      secondaryHint,
    };
  }

  return {
    brandText,
    showVisibleBrandText,
    contextLabel: locale === 'ar' ? 'المشاريع' : 'Projects',
    isProjectContext: false,
    secondaryHint: null,
  };
}

export interface ProjectCompletionMetrics {
  outlinedCount: number;
  totalGlyphs: number;
  percent: number;
  remaining: number;
}

export function computeProjectCompletion(
  outlinedCount: number,
  totalGlyphs: number,
): ProjectCompletionMetrics {
  const safeTotal = Math.max(0, Math.floor(totalGlyphs));
  const safeOutlined = Math.min(safeTotal, Math.max(0, Math.floor(outlinedCount)));
  const percent = safeTotal > 0 ? Math.round((safeOutlined / safeTotal) * 100) : 0;
  return {
    outlinedCount: safeOutlined,
    totalGlyphs: safeTotal,
    percent: Math.min(100, Math.max(0, percent)),
    remaining: Math.max(0, safeTotal - safeOutlined),
  };
}

export function formatStatusCoordinates(
  cursorPos: { x: number; y: number } | null,
): string {
  if (!cursorPos || !Number.isFinite(cursorPos.x) || !Number.isFinite(cursorPos.y)) {
    return 'X —  Y —';
  }
  return `X ${Math.round(cursorPos.x)}  Y ${Math.round(cursorPos.y)}`;
}

export function formatGlyphTopologySummary(
  contourCount: number | null,
  nodeCount: number | null,
  anchorCount: number | null,
): string | null {
  if (contourCount === null || nodeCount === null) return null;
  const safeContours = Math.max(0, Math.floor(contourCount));
  const safeNodes = Math.max(0, Math.floor(nodeCount));
  const safeAnchors = Math.max(0, Math.floor(anchorCount ?? 0));
  return `${safeContours}c · ${safeNodes}n · ${safeAnchors}a`;
}

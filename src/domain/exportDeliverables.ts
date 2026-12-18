import { buildLocalFontFilename, type LocalFontFormat } from './localFontCompiler';
import { computeProjectProgress } from './projectFactory';
import type { FontProject, ValidationIssue } from './types';

export interface FontFormatDeliverableSpec {
  format: LocalFontFormat;
  badge: string;
  titleEn: string;
  titleAr: string;
  useCaseEn: string;
  useCaseAr: string;
  filename: string;
}

export interface ProjectExportOverview {
  outlinedCount: number;
  totalCount: number;
  requiredReady: number;
  requiredTotal: number;
  blockingErrors: number;
  warningCount: number;
  hasOutlinedGlyphs: boolean;
  webfontKitFilename: string;
  mftFilename: string;
  formats: FontFormatDeliverableSpec[];
}

export function buildProjectSlug(project: Pick<FontProject, 'metadata'>): string {
  const family = (project.metadata.familyName || 'maharif-font')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const style = (project.metadata.styleName || 'regular')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${family || 'maharif-font'}-${style || 'regular'}`;
}

export function formatCompiledByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFontFormatDeliverables(project: FontProject): FontFormatDeliverableSpec[] {
  return [
    {
      format: 'otf',
      badge: '.OTF',
      titleEn: 'OpenType CFF',
      titleAr: 'OpenType CFF',
      useCaseEn: 'Print, Illustrator, Figma & macOS',
      useCaseAr: 'للتصميم والطباعة (Figma، Illustrator، macOS)',
      filename: buildLocalFontFilename(project, 'otf'),
    },
    {
      format: 'ttf',
      badge: '.TTF',
      titleEn: 'TrueType Font',
      titleAr: 'TrueType',
      useCaseEn: 'Windows, Word, Office & Android',
      useCaseAr: 'لويندوز وبرامج الأوفيس والأندرويد',
      filename: buildLocalFontFilename(project, 'ttf'),
    },
    {
      format: 'woff',
      badge: '.WOFF',
      titleEn: 'Web Open Font',
      titleAr: 'خط ويب 1.0',
      useCaseEn: 'Fast CSS @font-face (legacy support)',
      useCaseAr: 'لتضمين الويب ودعم المتصفحات الأقدم',
      filename: buildLocalFontFilename(project, 'woff'),
    },
    {
      format: 'woff2',
      badge: '.WOFF2',
      titleEn: 'WOFF2 Modern Web',
      titleAr: 'ويب حديث WOFF2',
      useCaseEn: 'Brotli webfont (~40% lighter)',
      useCaseAr: 'الأصغر حجماً للويب بضغط Brotli (أخف بنحو 40%)',
      filename: buildLocalFontFilename(project, 'woff2'),
    },
  ];
}

export function buildProjectExportOverview(
  project: FontProject,
  issues: ValidationIssue[],
): ProjectExportOverview {
  const progress = computeProjectProgress(project);
  const outlinedCount = project.glyphs.filter((g) => g.asset !== null).length;
  const slug = buildProjectSlug(project);

  return {
    outlinedCount,
    totalCount: project.glyphs.length,
    requiredReady: progress.requiredReady,
    requiredTotal: progress.requiredTotal,
    blockingErrors: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    hasOutlinedGlyphs: outlinedCount > 0,
    webfontKitFilename: `${slug}-webfont-kit.zip`,
    mftFilename: `${slug}.mft`,
    formats: getFontFormatDeliverables(project),
  };
}

import { buildGlyphLookupMap } from '../componentResolver';
import { analyzeGlyphWinding, type GlyphWindingReport } from '../pathGeometry';
import type {
  FontProject,
  ValidationCategory,
  ValidationIssue,
  ValidationProfileId,
  ValidationSeverity,
} from '../types';
import { analyzeGlyphGeometry } from './geometryInspector';
import { runArabicShapingAndAnchorRules } from './rules/arabicShapingRules';
import { runInventoryAndOutlineRules } from './rules/inventoryOutlineRules';
import { runMetadataAndMetricsRules } from './rules/metadataMetricsRules';
import type {
  BinarySmokeReport,
  ProjectReadinessReport,
  ReadinessGrade,
  ReadinessPillarId,
  ReadinessPillarSummary,
  ValidationIssueGroup,
  ValidationRuleContext,
  ValidationRuleRunner,
} from './types';

import type { GlyphGeometryReport } from './geometryInspector';

const windingReportCache = new WeakMap<string[], GlyphWindingReport>();
const geometryReportCache = new WeakMap<string[], GlyphGeometryReport>();

function getCachedWindingReport(pathData: string[]): GlyphWindingReport {
  const cached = windingReportCache.get(pathData);
  if (cached) return cached;
  const computed = analyzeGlyphWinding(pathData);
  windingReportCache.set(pathData, computed);
  return computed;
}

function getCachedGeometryReport(pathData: string[]): GlyphGeometryReport {
  const cached = geometryReportCache.get(pathData);
  if (cached) return cached;
  const computed = analyzeGlyphGeometry(pathData);
  geometryReportCache.set(pathData, computed);
  return computed;
}

/**
 * Modular Rule Registry — add new rule modules here without growing a monolithic validator.
 */
const VALIDATION_RULE_REGISTRY: readonly ValidationRuleRunner[] = [
  { id: 'metadata_metrics', category: 'metrics', run: runMetadataAndMetricsRules },
  { id: 'inventory_outline', category: 'outline', run: runInventoryAndOutlineRules },
  { id: 'arabic_shaping_anchors', category: 'shaping', run: runArabicShapingAndAnchorRules },
];

const DRAFT_DOWNGRADE_TO_INFO = new Set<string>([
  'META_DESIGNER_EMPTY',
  'META_POSTSCRIPT_NAME',
  'MISSING_EXTREMA',
  'FRACTIONAL_COORDINATES',
  'DEGENERATE_MICRO_CONTOUR',
  'EXCESSIVE_NODE_COUNT',
  'BASE_MISSING_ANCHORS',
  'SHADDA_MKMK_MISSING_ANCHORS',
  'ARABIC_CURSIVE_CONTINUITY_MISMATCH',
  'VERTICAL_BOUNDS_CLIPPING',
  'ORPHAN_KERNING_PAIR',
  'GLYPHS_NEEDS_REVIEW',
]);

const STRICT_UPGRADE_TO_ERROR = new Set<string>([
  'OPEN_CONTOUR',
  'CONTOUR_WINDING_CONFLICT',
  'EVENODD_FILL_RULE',
  'MARK_NONZERO_ADVANCE',
  'LAM_ALEF_OUTLINE_MISSING',
  'ARABIC_INCOMPLETE_POSITIONAL_FAMILY',
  'ORPHAN_KERNING_PAIR',
  'META_POSTSCRIPT_NAME',
  'META_LICENSE_URL_INVALID',
]);

const STRICT_UPGRADE_TO_WARNING = new Set<string>([
  'EXCESSIVE_NODE_COUNT',
  'META_COPYRIGHT_EMPTY',
  'META_VENDOR_ID_MISSING',
]);

function resolveSeverityForProfile(
  issue: ValidationIssue,
  profile: ValidationProfileId,
): ValidationSeverity {
  if (profile === 'draft') {
    if (issue.severity === 'warning' && DRAFT_DOWNGRADE_TO_INFO.has(issue.code)) {
      return 'info';
    }
    return issue.severity;
  }

  if (profile === 'strict') {
    if (issue.severity === 'warning' && STRICT_UPGRADE_TO_ERROR.has(issue.code)) {
      return 'error';
    }
    if (issue.severity === 'info' && STRICT_UPGRADE_TO_WARNING.has(issue.code)) {
      return 'warning';
    }
  }

  return issue.severity;
}

const RULE_TITLES: Record<string, { en: string; ar: string }> = {
  META_INVALID: { en: 'Invalid Font Metadata', ar: 'بيانات الخط غير صالحة' },
  META_DESIGNER_EMPTY: { en: 'Missing Designer Credit', ar: 'اسم المصمم غير محدد' },
  META_POSTSCRIPT_NAME: { en: 'PostScript Name Compliance', ar: 'توافق اسم PostScript' },
  META_COPYRIGHT_EMPTY: { en: 'Missing Copyright Notice', ar: 'بيان حقوق الملكية مفقود' },
  META_VENDOR_ID_MISSING: { en: 'Missing OpenType Vendor ID', ar: 'معرّف المسبك (Vendor ID) غير محدد' },
  META_LICENSE_URL_INVALID: { en: 'Invalid Metadata URL', ar: 'رابط غير صالح في بيانات الخط' },
  META_WEIGHT_STYLE_MISMATCH: {
    en: 'Weight Class / Style Name Mismatch',
    ar: 'تعارض فئة الوزن مع اسم النمط',
  },
  METRICS_INVALID: { en: 'Invalid Global Metrics', ar: 'مقاييس عامة غير صالحة' },
  METRICS_VERTICAL_SPAN: { en: 'Narrow Vertical Span', ar: 'ضيق النطاق الرأسي' },
  SPACE_GLYPH_ZERO_ADVANCE: { en: 'Zero-Width Space Glyph', ar: 'محرف المسافة بعرض صفري' },
  NEGATIVE_ADVANCE_WIDTH: { en: 'Negative Advance Width', ar: 'عرض تقدم سالب' },
  MARK_NONZERO_ADVANCE: { en: 'Diacritic Non-Zero Advance', ar: 'حركة تشكيل بعرض غير صفري' },
  VERTICAL_BOUNDS_CLIPPING: { en: 'Vertical Clipping Risk', ar: 'تجاوز حدود القص الرأسي' },
  METRIC_LINK_MISSING_SOURCE: { en: 'Broken Metric Link Source', ar: 'رابط مقياس لمصدر مفقود' },
  METRIC_LINK_CYCLE: { en: 'Circular Metric Link', ar: 'حلقة ربط دائرية في المقاييس' },
  ORPHAN_KERNING_PAIR: { en: 'Orphan Kerning Pairs', ar: 'أزواج تقارب يتيمة' },
  DUPLICATE_GLYPH_NAME: { en: 'Duplicate Glyph Name', ar: 'تكرار اسم المحرف' },
  DUPLICATE_UNICODE_CMAP: { en: 'Duplicate Unicode Mapping', ar: 'تكرار ترميز Unicode' },
  CONTEXTUAL_FORM_HAS_CMAP: { en: 'Contextual Form Has Unicode', ar: 'شكل سياقي يحمل ترميز Unicode' },
  GLYPH_INVALID: { en: 'Invalid Glyph Slot', ar: 'خانة محرف غير صالحة' },
  REQUIRED_GLYPHS_EMPTY: { en: 'Required Slots Empty', ar: 'خانات مطلوبة فارغة' },
  GLYPHS_NEEDS_REVIEW: { en: 'Slots Pending Review', ar: 'خانات قيد المراجعة' },
  INVENTORY_COMPLETE: { en: 'Inventory Complete', ar: 'اكتمال المخزون' },
  OPEN_CONTOUR: { en: 'Open Unclosed Contours', ar: 'مسارات مفتوحة غير مغلقة' },
  CONTOUR_WINDING_CONFLICT: { en: 'Contour Winding Direction', ar: 'تعارض اتجاه الالتفاف' },
  EVENODD_FILL_RULE: { en: 'Even-Odd Fill Rule', ar: 'قاعدة تعبئة Even-Odd' },
  CONTOUR_OVERLAP_OR_SELF_INTERSECTION: {
    en: 'Overlaps & Self-Intersections',
    ar: 'تداخلات وتقاطعات ذاتية',
  },
  FRACTIONAL_COORDINATES: { en: 'Fractional Coordinates', ar: 'إحداثيات كسرية غير مقربة' },
  MISSING_EXTREMA: { en: 'Missing Bezier Extrema', ar: 'نقاط أقطاب مفقودة (Extrema)' },
  DEGENERATE_MICRO_CONTOUR: { en: 'Stray Micro-Contours', ar: 'شوائب ومسارات دقيقة تالفة' },
  EXCESSIVE_NODE_COUNT: { en: 'High Path Node Density', ar: 'كثافة نقاط مرتفعة' },
  COMPONENT_CYCLE_DETECTED: { en: 'Circular Component Reference', ar: 'حلقة مكونات دائرية' },
  MISSING_COMPONENT_SOURCE: { en: 'Missing Component Source', ar: 'مصدر مكون مفقود' },
  ARABIC_INCOMPLETE_POSITIONAL_FAMILY: {
    en: 'Incomplete Arabic Joining Family',
    ar: 'عائلة حرف عربي غير مكتملة الاتصال',
  },
  ARABIC_CURSIVE_CONTINUITY_MISMATCH: {
    en: 'Cursive Connection Continuity',
    ar: 'استمرارية خط الاتصال العربي',
  },
  SHAPING_LIGATURES_COVERAGE_MISMATCH: {
    en: 'Lam-Alef Coverage Disabled',
    ar: 'شمول التراكيب معطّل للام-ألف',
  },
  LAM_ALEF_OUTLINE_MISSING: {
    en: 'Mandatory Lam-Alef Missing',
    ar: 'ربطة لام-ألف الإلزامية مفقودة',
  },
  MARK_MISSING_ANCHORS: { en: 'Diacritics Missing Anchors', ar: 'حركات تفتقر إلى المرتكزات' },
  BASE_MISSING_ANCHORS: { en: 'Base Letters Missing Anchors', ar: 'حروف أساسية بلا مرتكزات تشكيل' },
  SHADDA_MKMK_MISSING_ANCHORS: { en: 'Shadda mkmk Anchor Missing', ar: 'مرتكز تكديس الشدة (mkmk)' },
  KASHIDA_TATWEEL_MISSING: { en: 'Kashida (Tatweel) Missing', ar: 'الكشيدة (tatweel) غير مرسومة' },
  KASHIDA_BASELINE_MISMATCH: {
    en: 'Kashida Baseline Misalignment',
    ar: 'انحراف الكشيدة عن خط الأساس',
  },
  OPENTYPE_RULE_MISSING_GLYPH: {
    en: 'Broken OpenType Rule Reference',
    ar: 'مرجع معطوب في قواعد OpenType',
  },
  BINARY_SFNT_TABLES_MISSING: { en: 'Missing Binary SFNT Tables', ar: 'جداول SFNT مفقودة' },
  BINARY_VERTICAL_METRICS_MISMATCH: {
    en: 'Binary OS/2 vs hhea Parity',
    ar: 'تطابق OS/2 و hhea في الملف المبني',
  },
  BINARY_SPACE_MISSING: { en: 'Binary Space Glyph Missing', ar: 'محرف المسافة مفقود بالملف' },
  BINARY_PARSE_FAILED: { en: 'Binary Integrity Failure', ar: 'فشل سلامة الملف الثنائي' },
  HARFBUZZ_NOTDEF_FALLBACK: { en: 'HarfBuzz .notdef Fallback', ar: 'سقوط HarfBuzz إلى .notdef' },
  HARFBUZZ_JOINING_INACTIVE: {
    en: 'HarfBuzz Joining Not Triggered',
    ar: 'عدم تفعيل الاتصال في HarfBuzz',
  },
  HARFBUZZ_LAM_ALEF_INACTIVE: {
    en: 'HarfBuzz Lam-Alef Not Triggered',
    ar: 'عدم تفعيل لام-ألف في HarfBuzz',
  },
};

export function mapCategoryToPillar(category: ValidationCategory): ReadinessPillarId {
  switch (category) {
    case 'metadata':
      return 'metadata';
    case 'metrics':
      return 'metrics';
    case 'inventory':
    case 'outline':
      return 'outline';
    case 'shaping':
      return 'arabic';
    case 'anchors':
      return 'anchors';
    case 'binary':
      return 'binary';
  }
}

const PILLAR_DEFS: ReadonlyArray<{
  id: ReadinessPillarId;
  labelEn: string;
  labelAr: string;
  categories: ValidationCategory[];
  weight: number;
}> = [
  {
    id: 'metadata',
    labelEn: 'Metadata',
    labelAr: 'البيانات',
    categories: ['metadata'],
    weight: 12,
  },
  {
    id: 'metrics',
    labelEn: 'Metrics & Space',
    labelAr: 'المقاييس والمسافة',
    categories: ['metrics'],
    weight: 18,
  },
  {
    id: 'outline',
    labelEn: 'Outlines & Slots',
    labelAr: 'الهندسة والمسارات',
    categories: ['inventory', 'outline'],
    weight: 26,
  },
  {
    id: 'arabic',
    labelEn: 'Arabic Joining',
    labelAr: 'الاتصال العربي',
    categories: ['shaping'],
    weight: 22,
  },
  {
    id: 'anchors',
    labelEn: 'Marks & Anchors',
    labelAr: 'التشكيل والمرتكزات',
    categories: ['anchors'],
    weight: 12,
  },
  {
    id: 'binary',
    labelEn: 'HarfBuzz & Binary',
    labelAr: 'فحص HarfBuzz',
    categories: ['binary'],
    weight: 10,
  },
];

function computePillarScore(errorCount: number, warningCount: number): number {
  if (errorCount === 0 && warningCount === 0) return 100;
  const penalty = Math.min(75, errorCount * 30) + Math.min(45, warningCount * 8);
  return Math.max(0, 100 - penalty);
}

const SEVERITY_RANK: Record<ValidationSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

export interface EvaluateReadinessOptions {
  locale?: 'en' | 'ar';
  profile?: ValidationProfileId;
  mutedKeys?: readonly string[];
  binarySmokeReport?: BinarySmokeReport | null;
}

/**
 * Evaluates full project readiness using the modular Rule Registry, active profile,
 * muted warning rules, and optional live HarfBuzz / SFNT binary smoke audit.
 */
export function evaluateProjectReadiness(
  project: FontProject,
  options: EvaluateReadinessOptions = {},
): ProjectReadinessReport {
  const locale = options.locale ?? 'en';
  const profile: ValidationProfileId =
    options.profile ?? project.validationConfig?.profile ?? 'webfont';
  const mutedKeySet = new Set(options.mutedKeys ?? project.validationConfig?.mutedKeys ?? []);
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);

  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const glyphsByName = new Map(project.glyphs.map((g) => [g.productionName, g]));
  const seenNames = new Set(project.glyphs.map((g) => g.productionName));

  const ctx: ValidationRuleContext = {
    project,
    locale,
    profile,
    tr,
    glyphsById,
    glyphsByName,
    seenNames,
    getWindingReport: getCachedWindingReport,
    getGeometryReport: getCachedGeometryReport,
  };

  const rawIssues: ValidationIssue[] = [];
  for (const runner of VALIDATION_RULE_REGISTRY) {
    rawIssues.push(...runner.run(ctx));
  }
  if (options.binarySmokeReport?.issues?.length) {
    rawIssues.push(...options.binarySmokeReport.issues);
  }

  // Apply profile severity adaptation
  const profiledIssues: ValidationIssue[] = rawIssues.map((issue) => ({
    ...issue,
    ruleId: issue.ruleId ?? issue.code,
    severity: resolveSeverityForProfile(issue, profile),
  }));

  // Partition active vs muted (blocking errors cannot be silenced for build safety)
  const activeIssues: ValidationIssue[] = [];
  const mutedIssues: ValidationIssue[] = [];
  for (const issue of profiledIssues) {
    const canMute = issue.severity !== 'error';
    const isMuted =
      canMute &&
      (mutedKeySet.has(issue.code) || (issue.muteKey !== undefined && mutedKeySet.has(issue.muteKey)));
    if (isMuted) {
      mutedIssues.push(issue);
    } else {
      activeIssues.push(issue);
    }
  }

  // Group active issues by rule code
  const groupsByCode = new Map<string, ValidationIssueGroup>();
  for (const issue of activeIssues) {
    const existing = groupsByCode.get(issue.code);
    if (!existing) {
      const ruleMeta = RULE_TITLES[issue.code];
      const title = ruleMeta ? tr(ruleMeta.en, ruleMeta.ar) : issue.code;
      groupsByCode.set(issue.code, {
        code: issue.code,
        category: issue.category,
        pillarId: mapCategoryToPillar(issue.category),
        severity: issue.severity,
        title,
        remediation: issue.remediation,
        count: 1,
        issues: [issue],
        fixAction: issue.fixAction,
        fixLabel: issue.fixLabel,
        canMute: issue.severity !== 'error',
        ruleMuteKey: issue.code,
      });
    } else {
      existing.count += 1;
      existing.issues.push(issue);
      if (SEVERITY_RANK[issue.severity] < SEVERITY_RANK[existing.severity]) {
        existing.severity = issue.severity;
        existing.canMute = existing.severity !== 'error';
      }
      if (!existing.fixAction && issue.fixAction) {
        existing.fixAction = issue.fixAction;
        existing.fixLabel = issue.fixLabel;
      }
    }
  }

  const groups = Array.from(groupsByCode.values()).sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.count - a.count;
  });

  // Compute required glyph completion ratio so empty fonts report truthful readiness scores
  const requiredGlyphs = project.glyphs.filter((g) => g.required);
  const completedRequiredCount = requiredGlyphs.filter(
    (g) => g.status === 'ready' || g.status === 'imported' || g.status === 'needs_review',
  ).length;
  const requiredCompletionRatio =
    requiredGlyphs.length > 0 ? completedRequiredCount / requiredGlyphs.length : 1;

  // Compute pillar health summaries
  const hasBinaryAudit = Boolean(options.binarySmokeReport);
  const pillars: ReadinessPillarSummary[] = PILLAR_DEFS.map((def) => {
    const pillarIssues = activeIssues.filter((i) => def.categories.includes(i.category));
    const errorCount = pillarIssues.filter((i) => i.severity === 'error').length;
    const warningCount = pillarIssues.filter((i) => i.severity === 'warning').length;
    const infoCount = pillarIssues.filter((i) => i.severity === 'info').length;

    const isPendingBinary = def.id === 'binary' && !hasBinaryAudit;
    const status: ReadinessPillarSummary['status'] = isPendingBinary
      ? 'pending'
      : errorCount > 0
        ? 'fail'
        : warningCount > 0
          ? 'warning'
          : 'pass';

    let pillarScore = isPendingBinary ? 100 : computePillarScore(errorCount, warningCount);
    if (def.id === 'outline' && requiredGlyphs.length > 0) {
      // Blend outline hygiene score with actual required glyph completion
      pillarScore = Math.round(pillarScore * (0.35 + 0.65 * requiredCompletionRatio));
    }

    return {
      id: def.id,
      labelEn: def.labelEn,
      labelAr: def.labelAr,
      categories: def.categories,
      errorCount,
      warningCount,
      infoCount,
      status,
      score: pillarScore,
    };
  });

  // Weighted overall readiness score (excluding pending binary weight when not yet compiled)
  let weightedSum = 0;
  let totalWeight = 0;
  for (let i = 0; i < PILLAR_DEFS.length; i += 1) {
    const def = PILLAR_DEFS[i];
    const summary = pillars[i];
    if (summary.status === 'pending') continue;
    weightedSum += summary.score * def.weight;
    totalWeight += def.weight;
  }
  const rawScore = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 100;

  const counts = {
    error: activeIssues.filter((i) => i.severity === 'error').length,
    warning: activeIssues.filter((i) => i.severity === 'warning').length,
    info: activeIssues.filter((i) => i.severity === 'info').length,
    muted: mutedIssues.length,
  };

  // Cap score honestly when blocking errors exist or required glyphs are largely empty
  const completionCap =
    requiredGlyphs.length > 0 ? Math.round(35 + 65 * requiredCompletionRatio) : 100;
  const blockingCap = counts.error > 0 ? Math.min(68, completionCap) : 100;
  const score = Math.min(rawScore, blockingCap);

  const grade: ReadinessGrade =
    counts.error > 0 ? 'blocked' : counts.warning > 0 ? 'attention' : 'ready';

  const fixableIssueCount = activeIssues.filter((i) => Boolean(i.fixAction)).length;

  return {
    profile,
    score,
    grade,
    activeIssues,
    mutedIssues,
    allIssues: profiledIssues,
    groups,
    counts,
    pillars,
    fixableIssueCount,
  };
}

import type {
  FontProject,
  GlyphDefinition,
  ValidationCategory,
  ValidationFixActionId,
  ValidationIssue,
  ValidationProfileId,
  ValidationSeverity,
} from '../types';
import type { GlyphWindingReport } from '../pathGeometry';
import type { GlyphGeometryReport } from './geometryInspector';

export type ReadinessPillarId =
  | 'metadata'
  | 'metrics'
  | 'outline'
  | 'arabic'
  | 'anchors'
  | 'binary';

export type ReadinessGrade = 'ready' | 'attention' | 'blocked';

export interface ValidationRuleContext {
  project: FontProject;
  locale: 'en' | 'ar';
  profile: ValidationProfileId;
  tr: (en: string, ar: string) => string;
  glyphsById: Map<string, GlyphDefinition>;
  glyphsByName: Map<string, GlyphDefinition>;
  seenNames: Set<string>;
  getWindingReport: (pathData: string[]) => GlyphWindingReport;
  getGeometryReport: (pathData: string[]) => GlyphGeometryReport;
}

export interface ValidationRuleRunner {
  id: string;
  category: ValidationCategory;
  run: (ctx: ValidationRuleContext) => ValidationIssue[];
}

export interface ReadinessPillarSummary {
  id: ReadinessPillarId;
  labelEn: string;
  labelAr: string;
  categories: ValidationCategory[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  status: 'pass' | 'warning' | 'fail' | 'pending';
  score: number;
}

export interface ValidationIssueGroup {
  code: string;
  category: ValidationCategory;
  pillarId: ReadinessPillarId;
  severity: ValidationSeverity;
  title: string;
  remediation: string;
  count: number;
  issues: ValidationIssue[];
  fixAction?: ValidationFixActionId;
  fixLabel?: string;
  canMute: boolean;
  ruleMuteKey: string;
}

export interface BinarySmokeCheckItem {
  id: string;
  category: 'sfnt' | 'joining' | 'ligatures' | 'marks' | 'kashida';
  titleEn: string;
  titleAr: string;
  sampleText?: string;
  status: 'pass' | 'warning' | 'fail' | 'skipped';
  detailEn: string;
  detailAr: string;
  shapedGlyphNames?: string[];
}

export interface BinarySmokeReport {
  checkedAt: string;
  elapsedMs: number;
  shaperVersion: string | null;
  formatLabel: string;
  checks: BinarySmokeCheckItem[];
  issues: ValidationIssue[];
  passCount: number;
  warningCount: number;
  failCount: number;
  skippedCount: number;
}

export interface ProjectReadinessReport {
  profile: ValidationProfileId;
  score: number;
  grade: ReadinessGrade;
  activeIssues: ValidationIssue[];
  mutedIssues: ValidationIssue[];
  allIssues: ValidationIssue[];
  groups: ValidationIssueGroup[];
  counts: {
    error: number;
    warning: number;
    info: number;
    muted: number;
  };
  pillars: ReadinessPillarSummary[];
  fixableIssueCount: number;
}

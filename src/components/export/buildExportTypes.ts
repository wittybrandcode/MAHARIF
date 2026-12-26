import type { BatchAutoFixReport } from '../../domain/batchAutoFix';
import type { LocalFontCompileOptions } from '../../domain/localFontCompiler';
import type {
  BuildJob,
  FontProject,
  NavigationSection,
  ProjectExportConfig,
  ProjectValidationConfig,
  ValidationFixActionId,
} from '../../domain/types';
import type { TargetedValidationFixResult } from '../../domain/validation';
import type { VariableFontCompileOptions } from '../../domain/variable/variableFontCompiler';
import type { VariableFontConfig } from '../../domain/variable/variableTypes';
import type { WebfontKitOptions } from '../../domain/webfontKit';
import type { LocalFontProofState } from '../../services/localFontProof';

export interface BuildExportViewProps {
  project: FontProject;
  localFontProof: LocalFontProofState | null;
  buildingLocalFont: boolean;
  buildingVariableFont?: boolean;
  onUpdateExportConfig: (exportConfig: ProjectExportConfig) => void;
  onUpdateValidationConfig?: (validationConfig: ProjectValidationConfig) => void;
  onBuildAndDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onBuildAndPreviewLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onSyncVariableMasters?: () => void;
  onToggleContrastAxis?: (enable: boolean) => void;
  onToggleWidthAxis?: (enable: boolean) => void;
  onToggleKashidaAxis?: (enable: boolean) => void;
  onUpdateVariableFontConfig?: (next: VariableFontConfig) => void;
  onBuildAndPreviewVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onExportUfoPackage?: () => void;
  onNavigate: (section: NavigationSection) => void;
  onOpenGlyph: (glyphId: string) => void;
  onBatchAutoFix?: () => BatchAutoFixReport | null;
  canUndoBatchAutoFix?: boolean;
  onUndoBatchAutoFix?: () => boolean;
  onApplyTargetedFix?: (
    fixAction: ValidationFixActionId,
    targetGlyphIds?: string[],
  ) => TargetedValidationFixResult | null;
  onCreateWeightVariant?: (options: {
    styleName: string;
    weightMultiplier: number;
    openAfterCreate?: boolean;
  }) => Promise<FontProject | null>;
  onUpsertBuildJob: (job: BuildJob) => void;
  onNotify: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

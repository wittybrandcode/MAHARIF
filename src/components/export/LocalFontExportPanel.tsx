import {
  Archive,
  ArrowSquareOut,
  CheckCircle,
  Code,
  DownloadSimple,
  FileText,
  Package,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import type {
  LocalFontCompileOptions,
  LocalFontCompileResult,
  LocalFontFormat,
} from '../../domain/localFontCompiler';
import type { FontProject } from '../../domain/types';
import type { WebfontKitOptions } from '../../domain/webfontKit';
import { useUiLocale } from '../../i18n/uiLocale';
import type { LocalFontProofState } from '../../services/localFontProof';
import type { LocalHarfBuzzShapeResult } from '../../services/localHarfBuzzShaper';
import { useStudioPreferences } from '../../state/StudioPreferencesContext';
import { StudioCheckbox } from '../ui/StudioCheckbox';
import { StudioProgressBar } from '../ui/StudioProgressBar';
import { StudioSpinner } from '../ui/StudioSpinner';
import { ExportFoundryProfileBar } from './ExportFoundryProfileBar';

export interface LocalFontExportPanelProps {
  project: FontProject;
  outlinedGlyphCount: number;
  totalGlyphCount: number;
  blockingErrors: number;
  localFormat: LocalFontFormat;
  includeGpos: boolean;
  includeLegacyKern: boolean;
  includeEmptySlots: boolean;
  removeOverlapsOnExport: boolean;
  enableScreenHinting: boolean;
  inlineProofText: string;
  buildingLocalFont: boolean;
  activeProofForProject: LocalFontProofState | null;
  isLocalProofStale: boolean;
  formatMatrix: {
    otf: LocalFontCompileResult | null;
    ttf: LocalFontCompileResult | null;
    woff: LocalFontCompileResult | null;
    woff2: LocalFontCompileResult | null;
  };
  localCompileOptions: LocalFontCompileOptions;
  harfBuzzResult: LocalHarfBuzzShapeResult | null;
  harfBuzzLoading: boolean;
  isRemoteServerConnected: boolean;
  formatBytes: (bytes: number) => string;
  onSetLocalFormat: (format: LocalFontFormat) => void;
  onSetIncludeGpos: (next: boolean) => void;
  onSetIncludeLegacyKern: (next: boolean) => void;
  onSetIncludeEmptySlots: (next: boolean) => void;
  onSetRemoveOverlapsOnExport: (next: boolean) => void;
  onSetEnableScreenHinting: (next: boolean) => void;
  onSetInlineProofText: (text: string) => void;
  selectedFoundryProfileId: string;
  onSetSelectedFoundryProfileId: (profileId: string) => void;
  onBuildAndDownloadLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onBuildAndPreviewLocalFont: (options?: LocalFontCompileOptions) => Promise<void>;
  onExportWebfontKit: (options?: WebfontKitOptions) => Promise<void>;
  onExportProjectArchive: () => void;
  onExportUfoPackage?: () => void;
  onExportCommercialSpecimen?: () => void;
}

const FORMAT_META: Array<{
  id: LocalFontFormat;
  label: string;
  descEn: string;
  descAr: string;
}> = [
  { id: 'otf', label: 'OTF', descEn: 'CFF cubic outlines · Desktop & print', descAr: 'منحنيات CFF · للطباعة والنظام' },
  { id: 'ttf', label: 'TTF', descEn: 'TrueType quadratic · Cross-platform', descAr: 'منحنيات TrueType · توافق شامل' },
  { id: 'woff', label: 'WOFF', descEn: 'Compressed webfont · Legacy web', descAr: 'خط ويب مضغوط · توافق واسع' },
  { id: 'woff2', label: 'WOFF2', descEn: 'Brotli webfont · Modern browsers', descAr: 'ضغط Brotli · للويب الحديث' },
];

export function LocalFontExportPanel({
  project,
  outlinedGlyphCount,
  totalGlyphCount,
  blockingErrors,
  localFormat,
  includeGpos,
  includeLegacyKern,
  includeEmptySlots,
  removeOverlapsOnExport,
  enableScreenHinting,
  inlineProofText,
  buildingLocalFont,
  activeProofForProject,
  isLocalProofStale,
  formatMatrix,
  localCompileOptions,
  harfBuzzResult,
  harfBuzzLoading,
  isRemoteServerConnected,
  formatBytes,
  onSetLocalFormat,
  onSetIncludeGpos,
  onSetIncludeLegacyKern,
  onSetIncludeEmptySlots,
  onSetRemoveOverlapsOnExport,
  onSetEnableScreenHinting,
  onSetInlineProofText,
  selectedFoundryProfileId,
  onSetSelectedFoundryProfileId,
  onBuildAndDownloadLocalFont,
  onBuildAndPreviewLocalFont,
  onExportWebfontKit,
  onExportProjectArchive,
  onExportUfoPackage,
  onExportCommercialSpecimen,
}: LocalFontExportPanelProps) {
  const { locale, tr } = useUiLocale();
  const { preferences } = useStudioPreferences();
  const activeCompiled = formatMatrix[localFormat];
  const exportLockedByQa =
    preferences.export.blockExportOnCriticalErrors && blockingErrors > 0;
  const canCompile = outlinedGlyphCount > 0 && !buildingLocalFont;
  const canDownloadExport = canCompile && !exportLockedByQa;
  const isVariableEnabled = Boolean(project.variableFont?.enabled);
  const preferredFormats = new Set(preferences.export.preferredFormats);

  return (
    <section
      data-testid="local-otf-export-card"
      className="rounded-none border border-white/[0.08] bg-surface-panel overflow-hidden divide-y divide-white/[0.06]"
    >
      {/* Card Header */}
      <div className="px-4 py-3 bg-surface-well flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[12.5px] font-semibold text-ink-bright">
            {tr('Local Font Compiler', 'مُصرّف الخطوط المحلي')}
          </h2>
          <p className="text-[11px] text-ink-subtle mt-0.5">
            {locale === 'ar' ? (
              <>
                يبني ملفات <bdi dir="ltr">OTF</bdi> و <bdi dir="ltr">TTF</bdi> و <bdi dir="ltr">WOFF</bdi> و{' '}
                <bdi dir="ltr">WOFF2</bdi> محلياً داخل المتصفح مع جداول <bdi dir="ltr">GSUB</bdi> و{' '}
                <bdi dir="ltr">GPOS</bdi> و <bdi dir="ltr">GDEF</bdi>.
              </>
            ) : (
              'Compiles OTF, TTF, WOFF, and WOFF2 directly in your browser with GSUB, GPOS, and GDEF.'
            )}
          </p>
        </div>
        <span
          dir="ltr"
          className="text-[11px] font-mono tabular-nums text-ink-secondary"
        >
          {outlinedGlyphCount}/{totalGlyphCount}
        </span>
      </div>

      {/* Format Selector Cards */}
      <div className="p-4 space-y-3">
        <ExportFoundryProfileBar
          project={project}
          selectedProfileId={selectedFoundryProfileId}
          onSelectProfileId={onSetSelectedFoundryProfileId}
          testId="build-export-foundry-profile-select"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FORMAT_META.map((fmt) => {
            const selected = localFormat === fmt.id;
            const compiled = formatMatrix[fmt.id];
            const isPreferred = preferredFormats.has(fmt.id);
            return (
              <button
                key={fmt.id}
                type="button"
                data-testid={`build-format-card-${fmt.id}`}
                onClick={() => onSetLocalFormat(fmt.id)}
                className={`text-start p-2.5 rounded-none border transition-colors cursor-pointer ${
                  selected
                    ? 'border-accent-primary/45 bg-accent-primary/[0.10] text-ink-bright'
                    : 'border-white/[0.07] bg-surface-base text-ink-primary hover:border-white/[0.16] hover:bg-surface-panel'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span dir="ltr" className="text-xs font-semibold font-mono">
                    .{fmt.label}
                  </span>
                  <span dir="ltr" className="text-[10px] font-mono tabular-nums text-ink-subtle">
                    {compiled ? formatBytes(compiled.bytes.byteLength) : '…'}
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] leading-snug text-ink-subtle">
                  {locale === 'ar' ? fmt.descAr : fmt.descEn}
                  {isPreferred && (
                    <span className="ms-1 text-accent-soft font-medium">
                      · {tr('Preferred', 'مفضّل')}
                    </span>
                  )}
                </p>
              </button>
            );
          })}
        </div>

        {/* Compiler Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
          <label className="flex items-center gap-2 px-2.5 py-2 rounded-none bg-surface-base border border-white/[0.06] hover:border-white/[0.14] cursor-pointer select-none transition-colors">
            <StudioCheckbox
              checked={removeOverlapsOnExport}
              onChange={(e) => onSetRemoveOverlapsOnExport(e.target.checked)}
            />
            <span className="text-ink-primary">
              {tr('Remove overlaps & union contours', 'دمج المسارات وإزالة التداخلات')}
            </span>
          </label>
          <label className="flex items-center gap-2 px-2.5 py-2 rounded-none bg-surface-base border border-white/[0.06] hover:border-white/[0.14] cursor-pointer select-none transition-colors">
            <StudioCheckbox
              checked={includeGpos}
              onChange={(e) => onSetIncludeGpos(e.target.checked)}
            />
            <span className="text-ink-primary">
              {tr('Include GPOS (kern, mark, mkmk, curs)', 'تضمين جدول GPOS (الربط والتشكيل)')}
            </span>
          </label>
          <label className="flex items-center gap-2 px-2.5 py-2 rounded-none bg-surface-base border border-white/[0.06] hover:border-white/[0.14] cursor-pointer select-none transition-colors">
            <StudioCheckbox
              checked={includeLegacyKern}
              onChange={(e) => onSetIncludeLegacyKern(e.target.checked)}
            />
            <span className="text-ink-primary">
              {tr('Emit legacy Format 0 kern table', 'تضمين جدول kern التقليدي للتوافق')}
            </span>
          </label>
          <label className="flex items-center gap-2 px-2.5 py-2 rounded-none bg-surface-base border border-white/[0.06] hover:border-white/[0.14] cursor-pointer select-none transition-colors">
            <StudioCheckbox
              checked={includeEmptySlots}
              onChange={(e) => onSetIncludeEmptySlots(e.target.checked)}
            />
            <span className="text-ink-primary">
              {tr('Include empty glyph slots', 'تضمين خانات المحارف الفارغة')}
            </span>
          </label>
          <label className="sm:col-span-2 flex items-center gap-2 px-2.5 py-2 rounded-none bg-surface-base border border-white/[0.06] hover:border-white/[0.14] cursor-pointer select-none transition-colors">
            <StudioCheckbox
              data-testid="screen-hinting-checkbox"
              checked={enableScreenHinting}
              onChange={(e) => onSetEnableScreenHinting(e.target.checked)}
            />
            <span className="text-ink-primary">
              {tr(
                'Screen Hinting & ClearType smoothing (gasp v1 + CFF stem metrics)',
                'تحسين حدة الشاشات الصغيرة (جدول gasp v1 ومقاييس CFF)',
              )}
            </span>
          </label>
        </div>

        {/* Primary Export Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            data-testid="local-otf-download-btn"
            disabled={!canDownloadExport}
            onClick={() => void onBuildAndDownloadLocalFont(localCompileOptions)}
            className={`h-8 px-3.5 text-[11.5px] rounded-none disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer transition-colors ${
              isVariableEnabled
                ? 'studio-btn-elevated font-medium'
                : 'studio-btn-primary'
            }`}
          >
            {buildingLocalFont ? (
              <StudioSpinner size="xs" tone={isVariableEnabled ? 'accent' : 'ink'} />
            ) : (
              <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
            )}
            <span>
              {buildingLocalFont
                ? tr('Compiling…', 'جارٍ التصدير…')
                : tr(`Download .${localFormat.toUpperCase()}`, `تحميل .${localFormat.toUpperCase()}`)}
            </span>
          </button>

          <button
            type="button"
            data-testid="local-otf-preview-btn"
            disabled={!canCompile}
            onClick={() => void onBuildAndPreviewLocalFont(localCompileOptions)}
            className="studio-btn-elevated h-8 px-3 text-[11.5px] font-medium rounded-none disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowSquareOut className="w-3.5 h-3.5" />
            <span>{tr('Load Live Proof', 'معاينة الخط مباشرة')}</span>
          </button>

          <button
            type="button"
            data-testid="local-webfont-kit-btn"
            disabled={!canDownloadExport}
            onClick={() =>
              void onExportWebfontKit({
                includeGpos,
                includeLegacyKern,
                includeEmptySlots,
                removeOverlapsOnExport,
                enableScreenHinting,
                foundryProfile: localCompileOptions.foundryProfile,
              })
            }
            className="studio-btn h-8 px-3 text-[11.5px] font-medium rounded-none disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>{tr('Webfont Kit (.zip)', 'حزمة الويب (.zip)')}</span>
          </button>

          {onExportCommercialSpecimen && (
            <button
              type="button"
              data-testid="local-specimen-export-btn"
              disabled={!canCompile}
              onClick={onExportCommercialSpecimen}
              className="studio-btn h-8 px-3 text-[11.5px] font-medium rounded-none disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-accent-soft" />
              <span>{tr('Print Specimen (.html / PDF)', 'عينة طباعية (.html / PDF)')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportProjectArchive}
            className="studio-btn h-8 px-3 text-[11.5px] font-medium rounded-none flex items-center gap-1.5 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{tr('Save .mft', 'حفظ .mft')}</span>
          </button>

          {onExportUfoPackage && (
            <button
              type="button"
              data-testid="local-ufo-export-btn"
              onClick={onExportUfoPackage}
              className="studio-btn h-8 px-3 text-[11.5px] font-medium rounded-none flex items-center gap-1.5 cursor-pointer"
            >
              <Code className="w-3.5 h-3.5 text-accent-soft" />
              <span>{tr('Export UFO v3 (.ufo.zip)', 'تصدير UFO v3 (.ufo.zip)')}</span>
            </button>
          )}
        </div>

        {buildingLocalFont && (
          <StudioProgressBar
            size="xs"
            tone="accent"
            ariaLabel={tr('Compiling font binary', 'جارٍ تجميع ملف الخط')}
          />
        )}

        {blockingErrors > 0 && (
          <div
            className={`px-3 py-2 rounded-none text-[11px] flex items-center gap-2 ${
              exportLockedByQa
                ? 'bg-status-danger/[0.10] border border-status-danger/35 text-status-danger-soft'
                : 'bg-status-warn/[0.08] border border-status-warn/25 text-status-warn-soft'
            }`}
          >
            <WarningCircle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {exportLockedByQa
                ? tr(
                    `${blockingErrors} critical validation error(s). Export is blocked by Studio QA preferences until resolved.`,
                    `توجد ${blockingErrors} أخطاء فحص حرجة. التصدير محظور وفق تفضيلات الفحص حتى معالجتها.`,
                  )
                : tr(
                    `${blockingErrors} validation error(s) detected. You can still export a local draft, or resolve them in the Validation panel.`,
                    `توجد ${blockingErrors} أخطاء فحص. يمكنك تصدير نسخة تجريبية محلياً أو معالجتها من لوحة الفحص.`,
                  )}
            </span>
          </div>
        )}
      </div>

      {/* Format Output Matrix */}
      <div data-testid="local-format-matrix" className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            {tr('Compiled Format Matrix', 'مصفوفة الصيغ الجاهزة')}
          </h3>
          {activeCompiled && (
            <span dir="ltr" className="text-[10.5px] font-mono tabular-nums text-ink-subtle">
              {activeCompiled.glyphCount} glyphs
            </span>
          )}
        </div>

        <div className="rounded-none border border-white/[0.06] divide-y divide-white/[0.05] bg-surface-base overflow-hidden">
          {FORMAT_META.map((fmt) => {
            const compiled = formatMatrix[fmt.id];
            return (
              <div
                key={fmt.id}
                data-testid={`format-matrix-row-${fmt.id}`}
                className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    dir="ltr"
                    className="w-12 font-mono font-semibold text-ink-bright shrink-0"
                  >
                    .{fmt.id}
                  </span>
                  <span dir="ltr" className="font-mono text-[10.5px] text-ink-subtle truncate">
                    {compiled ? compiled.filename : tr('Compiling…', 'جارٍ البناء…')}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span dir="ltr" className="font-mono tabular-nums text-[10.5px] text-ink-secondary">
                    {compiled ? formatBytes(compiled.bytes.byteLength) : '—'}
                  </span>
                  <button
                    type="button"
                    data-testid={`format-matrix-download-${fmt.id}`}
                    disabled={!compiled || buildingLocalFont || exportLockedByQa}
                    onClick={() =>
                      void onBuildAndDownloadLocalFont({
                        ...localCompileOptions,
                        format: fmt.id,
                      })
                    }
                    className="studio-btn h-[24px] px-2.5 text-[10.5px] font-medium rounded-none disabled:opacity-40 cursor-pointer"
                  >
                    {tr('Download', 'تحميل')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inline @font-face Specimen + Live HarfBuzz WASM Shaping Run */}
      <div data-testid="build-inline-fontface-specimen" className="px-4 py-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkle className="w-3.5 h-3.5 text-ink-secondary" />
            <h3 className="text-[11.5px] font-semibold text-ink-bright">
              {tr('Live Shaping & Specimen Proof', 'اختبار الربط والمعاينة الفورية')}
            </h3>
          </div>
          <span
            data-testid="build-shaper-engine-indicator"
            dir="ltr"
            className="text-[10.5px] font-mono text-ink-subtle"
          >
            {isRemoteServerConnected
              ? 'HarfBuzz WASM + Server'
              : harfBuzzResult
                ? harfBuzzResult.shaperVersion.startsWith('HarfBuzz')
                  ? harfBuzzResult.shaperVersion
                  : `HarfBuzz WASM ${harfBuzzResult.shaperVersion}`
                : 'HarfBuzz WASM'}
          </span>
        </div>

        <input
          type="text"
          dir="rtl"
          value={inlineProofText}
          onChange={(e) => onSetInlineProofText(e.target.value)}
          className="w-full h-9 px-3 rounded-none bg-surface-input border border-white/[0.08] text-xs text-ink-bright focus:outline-none focus:border-accent-primary/60"
          placeholder={tr('Type Arabic proof text…', 'اكتب نصاً عربياً للاختبار…')}
        />

        {activeProofForProject?.loaded ? (
          <div className="p-4 rounded-none bg-surface-canvas border border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between text-[10.5px] text-ink-subtle">
              <span className="flex items-center gap-1.5 text-accent-soft">
                <CheckCircle className="w-3.5 h-3.5" />
                {tr('Loaded via @font-face', 'محمّل عبر @font-face')}
              </span>
              {isLocalProofStale && (
                <span className="text-status-warn-soft">
                  {tr('Project changed since last load', 'تغيّر المشروع منذ آخر تحميل')}
                </span>
              )}
            </div>
            <p
              dir="rtl"
              style={{ fontFamily: `"${activeProofForProject.fontFamily}", sans-serif` }}
              className="text-2xl leading-relaxed text-ink-bright break-words"
            >
              {inlineProofText}
            </p>
          </div>
        ) : (
          <div className="px-3.5 py-2.5 rounded-none bg-surface-base border border-white/[0.06] text-[11px] text-ink-subtle">
            {tr(
              'Click "Load Live Proof" to inspect the compiled binary directly in @font-face.',
              'اضغط «معاينة الخط مباشرة» لاختبار الملف المصرّف داخل المتصفح.',
            )}
          </div>
        )}

        {/* HarfBuzz WASM Glyph Run */}
        <div
          data-testid="build-harfbuzz-run"
          className="p-3 rounded-none bg-surface-base border border-white/[0.06] space-y-2"
        >
          <div className="flex items-center justify-between text-[10.5px] text-ink-subtle">
            <span>{tr('HarfBuzz Shaped Glyph Run', 'تسلسل المحارف بعد التشكيل والربط')}</span>
            <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
              {harfBuzzLoading
                ? tr('Shaping…', 'جارٍ الفحص…')
                : harfBuzzResult
                  ? `${harfBuzzResult.glyphs.length} glyphs · adv ${harfBuzzResult.totalAdvanceWidth}`
                  : '—'}
            </span>
          </div>
          {harfBuzzResult && harfBuzzResult.glyphs.length > 0 && (
            <div dir="ltr" className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
              {harfBuzzResult.glyphs.slice(0, 64).map((g, idx) => (
                <span
                  key={`${g.glyphName}-${g.cluster}-${idx}`}
                  className="px-1.5 py-0.5 rounded-none text-[10px] font-mono bg-[#1C212A] border border-white/[0.07] text-ink-primary"
                >
                  {g.glyphName}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

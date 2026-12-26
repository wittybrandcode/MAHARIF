import { useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  DownloadSimple,
  Play,
  SlidersHorizontal,
  Warning,
  XCircle,
} from '@phosphor-icons/react';
import type { FontProject } from '../../domain/types';
import {
  runVariableFontSmokeAudit,
  type BinarySmokeReport,
} from '../../domain/validation';
import {
  hasContrastAxis,
  hasKashidaAxis,
  hasWidthAxis,
} from '../../domain/variable/variableDesignSpace';
import type {
  VariableFontCompileOptions,
  VariableFontCompileResult,
} from '../../domain/variable/variableFontCompiler';
import type { VariableFontConfig } from '../../domain/variable/variableTypes';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioProgressBar } from '../ui/StudioProgressBar';
import { StudioSpinner } from '../ui/StudioSpinner';
import {
  compileVariableFontInWorker,
  isAbortError,
} from '../../services/fontCompilerWorkerClient';
import { shapeTextWithLocalHarfBuzz } from '../../services/localHarfBuzzShaper';
import { MasterCompatibilityPanel } from './MasterCompatibilityPanel';
import { NamedInstancesEditor } from './NamedInstancesEditor';

interface VariableFontSetupPanelProps {
  project: FontProject;
  staticWoff2Bytes?: number | null;
  buildingVariableFont?: boolean;
  formatBytes: (bytes: number) => string;
  onSyncVariableMasters?: () => void;
  onToggleContrastAxis?: (enable: boolean) => void;
  onToggleWidthAxis?: (enable: boolean) => void;
  onToggleKashidaAxis?: (enable: boolean) => void;
  onUpdateVariableFontConfig?: (next: VariableFontConfig) => void;
  onBuildAndPreviewVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onDownloadVariableFont?: (options?: VariableFontCompileOptions) => Promise<void>;
  onOpenGlyph?: (glyphId: string) => void;
  onNotify?: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
}

export function VariableFontSetupPanel({
  project,
  staticWoff2Bytes = null,
  buildingVariableFont = false,
  formatBytes,
  onSyncVariableMasters,
  onToggleContrastAxis,
  onToggleWidthAxis,
  onToggleKashidaAxis,
  onUpdateVariableFontConfig,
  onBuildAndPreviewVariableFont,
  onDownloadVariableFont,
  onOpenGlyph,
  onNotify,
}: VariableFontSetupPanelProps) {
  const { locale, tr, t } = useUiLocale();
  const vfConfig = project.variableFont;
  const enabled = Boolean(vfConfig?.enabled);

  const [vfTtf, setVfTtf] = useState<VariableFontCompileResult | null>(null);
  const [vfWoff2, setVfWoff2] = useState<VariableFontCompileResult | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [smokeReport, setSmokeReport] = useState<BinarySmokeReport | null>(null);
  const [smokeRunning, setSmokeRunning] = useState(false);
  const [smokeNonce, setSmokeNonce] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setVfTtf(null);
      setVfWoff2(null);
      setCompiling(false);
      setCompileError(null);
      setSmokeReport(null);
      return;
    }

    const controller = new AbortController();
    setCompiling(true);
    setCompileError(null);

    const run = async () => {
      try {
        const ttfRes = await compileVariableFontInWorker(
          project,
          { format: 'vf-ttf' },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setVfTtf(ttfRes);

        const woff2Res = await compileVariableFontInWorker(
          project,
          { format: 'vf-woff2' },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setVfWoff2(woff2Res);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        setCompileError(
          err instanceof Error
            ? err.message
            : tr('Failed to compile Variable Font.', 'تعذر بناء ملف الخط المتغير.'),
        );
      } finally {
        if (!controller.signal.aborted) {
          setCompiling(false);
        }
      }
    };

    void run();
    return () => controller.abort();
  }, [enabled, project, tr]);

  useEffect(() => {
    if (!enabled || !vfTtf) {
      setSmokeReport(null);
      setSmokeRunning(false);
      return;
    }

    let cancelled = false;
    setSmokeRunning(true);
    const timer = window.setTimeout(() => {
      runVariableFontSmokeAudit(
        vfTtf.bytes,
        project,
        (bytes, text, opts) => shapeTextWithLocalHarfBuzz(bytes, text, opts),
        { locale, formatLabel: 'VF-TTF' },
      )
        .then((report) => {
          if (!cancelled) {
            setSmokeReport(report);
            setSmokeRunning(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSmokeRunning(false);
          }
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, locale, project, smokeNonce, vfTtf]);

  const contrastEnabled = hasContrastAxis(vfConfig);
  const widthEnabled = hasWidthAxis(vfConfig);
  const kashidaEnabled = hasKashidaAxis(vfConfig);
  const axesSummaryText =
    vfConfig && vfConfig.axes.length > 0
      ? vfConfig.axes
          .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
          .join(' · ')
      : '';
  const staticEquivalentCount = Math.max(4, vfConfig?.masters.length ?? 4);
  const staticEstimateBytes =
    staticWoff2Bytes && staticWoff2Bytes > 0 ? staticWoff2Bytes * staticEquivalentCount : null;
  const savingsPercent =
    vfWoff2 && staticEstimateBytes && staticEstimateBytes > 0
      ? Math.max(
          0,
          Math.round(
            ((staticEstimateBytes - vfWoff2.bytes.byteLength) / staticEstimateBytes) * 100,
          ),
        )
      : null;

  return (
    <section
      data-testid="variable-font-setup-panel"
      className="bg-surface-panel border border-white/[0.08] rounded-none overflow-hidden"
    >
      {/* Panel Header */}
      <div className="px-4 py-3 bg-surface-well border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <SlidersHorizontal weight="bold" className="w-4 h-4 text-ink-secondary shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[12.5px] font-semibold text-ink-bright truncate">
              {tr('OpenType 1.9 Variable Font', 'الخط المتغير (OpenType 1.9 Variable Font)')}
            </h2>
            {enabled && vfConfig && axesSummaryText ? (
              <p
                data-testid="vf-axes-summary"
                className="text-[11px] text-ink-subtle mt-0.5 flex flex-wrap items-center gap-x-1.5"
              >
                <span dir="ltr" className="font-mono tabular-nums text-accent-soft">
                  {axesSummaryText}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                    {vfConfig.masters.length}
                  </span>{' '}
                  {tr('masters', 'ماسترز')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                    {vfConfig.instances.length}
                  </span>{' '}
                  {tr('instances', 'أنماط مسماة')}
                </span>
              </p>
            ) : (
              <p className="text-[11px] text-ink-subtle mt-0.5">
                {tr(
                  'Compile one continuous variable binary (fvar, STAT, gvar, HVAR, GDEF/GPOS) from Light 300 to Black 900.',
                  'بناء ملف خط متغير واحد (fvar, STAT, gvar, HVAR, GDEF/GPOS) بسماكة متصلة من خفيف 300 إلى سميك 900.',
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!enabled ? (
            onSyncVariableMasters && (
              <button
                type="button"
                data-testid="vf-enable-btn"
                onClick={onSyncVariableMasters}
                className="studio-btn-active inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                <span>
                  {tr('Enable Variable Font (300–900)', 'تفعيل الخط المتغير (300–900)')}
                </span>
              </button>
            )
          ) : (
            <>
              {onToggleContrastAxis && (
                <button
                  type="button"
                  data-testid="vf-toggle-cntr-btn"
                  aria-pressed={contrastEnabled}
                  onClick={() => onToggleContrastAxis(!contrastEnabled)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap transition-colors ${
                    contrastEnabled
                      ? 'studio-btn-active'
                      : 'studio-btn text-ink-primary'
                  }`}
                >
                  <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                  <span>
                    {contrastEnabled
                      ? tr('CNTR Active', 'تباين CNTR')
                      : tr('+ CNTR', '+ CNTR')}
                  </span>
                </button>
              )}
              {onToggleWidthAxis && (
                <button
                  type="button"
                  data-testid="vf-toggle-wdth-btn"
                  aria-pressed={widthEnabled}
                  onClick={() => onToggleWidthAxis(!widthEnabled)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap transition-colors ${
                    widthEnabled
                      ? 'studio-btn-active'
                      : 'studio-btn text-ink-primary'
                  }`}
                >
                  <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                  <span>
                    {widthEnabled
                      ? tr('wdth Active', 'عرض wdth')
                      : tr('+ wdth', '+ wdth')}
                  </span>
                </button>
              )}
              {onToggleKashidaAxis && (
                <button
                  type="button"
                  data-testid="vf-toggle-kash-btn"
                  aria-pressed={kashidaEnabled}
                  onClick={() => onToggleKashidaAxis(!kashidaEnabled)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap transition-colors ${
                    kashidaEnabled
                      ? 'studio-btn-active'
                      : 'studio-btn text-ink-primary'
                  }`}
                >
                  <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                  <span>
                    {kashidaEnabled
                      ? tr('KASH Active', 'كشيدة KASH')
                      : tr('+ KASH', '+ KASH')}
                  </span>
                </button>
              )}
              {onSyncVariableMasters && (
                <button
                  type="button"
                  data-testid="vf-sync-masters-btn"
                  onClick={onSyncVariableMasters}
                  className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap"
                >
                  <ArrowsClockwise weight="bold" className="w-3.5 h-3.5" />
                  <span>{tr('Sync Masters', 'مزامنة الأوزان')}</span>
                </button>
              )}
              {onBuildAndPreviewVariableFont && (
                <button
                  type="button"
                  data-testid="vf-load-proof-btn"
                  disabled={buildingVariableFont}
                  onClick={() => void onBuildAndPreviewVariableFont({ format: 'vf-ttf' })}
                  className="studio-btn-active inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {buildingVariableFont ? (
                    <StudioSpinner size="xs" tone="accent" />
                  ) : (
                    <Play weight="fill" className="w-3 h-3" />
                  )}
                  <span>
                    {buildingVariableFont
                      ? tr('Loading VF…', 'جارٍ التحميل…')
                      : tr('Load Live VF Proof', 'معاينة الخط المتغير مباشرة')}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {buildingVariableFont && (
        <StudioProgressBar
          size="xs"
          tone="accent"
          ariaLabel={tr('Compiling variable font', 'جارٍ تجميع الخط المتغير')}
        />
      )}

      {/* Body when Enabled */}
      {enabled && (
        <div className="p-4 space-y-3.5 bg-surface-panel">
          {compileError && (
            <div className="px-3 py-2 rounded-none border border-status-danger/30 bg-status-danger/[0.09] text-xs text-status-danger-soft">
              {compileError}
            </div>
          )}

          {/* Deliverables Grid: VF .TTF & VF .WOFF2 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Variable TTF */}
            <div className="rounded-none bg-surface-base border border-white/[0.07] p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="text-xs font-mono font-semibold text-ink-bright">
                    Variable .TTF
                  </span>
                  <span
                    dir="ltr"
                    data-testid="vf-ttf-size"
                    className="text-[11px] font-mono tabular-nums text-ink-secondary"
                  >
                    {vfTtf ? formatBytes(vfTtf.bytes.byteLength) : compiling ? '…' : '—'}
                  </span>
                </div>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  {tr(
                    'Desktop & design apps (Figma, Illustrator, macOS, Windows)',
                    'لسطح المكتب وبرامج التصميم (Figma، Illustrator، macOS، Windows)',
                  )}
                </p>
                {vfTtf && (
                  <p className="text-[10px] font-mono tabular-nums text-ink-subtle" dir="ltr">
                    {vfTtf.variableGlyphCount} variable · {vfTtf.staticFallbackGlyphCount} static ·{' '}
                    {vfTtf.tables.filter((t) => ['fvar', 'STAT', 'gvar', 'HVAR', 'GDEF', 'GPOS'].includes(t)).join('/')}
                  </p>
                )}
              </div>

              <button
                type="button"
                data-testid="vf-download-ttf-btn"
                disabled={buildingVariableFont || !onDownloadVariableFont}
                onClick={() => void onDownloadVariableFont?.({ format: 'vf-ttf' })}
                className="studio-btn w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                <span>
                  {t('common.download')} <span dir="ltr" className="font-mono">VF.TTF</span>
                </span>
              </button>
            </div>

            {/* Variable WOFF2 */}
            <div className="rounded-none bg-surface-base border border-white/[0.07] p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="text-xs font-mono font-semibold text-ink-bright">
                    Variable .WOFF2
                  </span>
                  <span
                    dir="ltr"
                    data-testid="vf-woff2-size"
                    className="text-[11px] font-mono tabular-nums text-ink-secondary"
                  >
                    {vfWoff2 ? formatBytes(vfWoff2.bytes.byteLength) : compiling ? '…' : '—'}
                  </span>
                </div>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  {contrastEnabled
                    ? tr(
                        `Production webfont (Brotli · 1 file replaces ${staticEquivalentCount} static masters)`,
                        `للويب (مضغوط بـ Brotli · ملف واحد يغني عن ${staticEquivalentCount} أوزان وتباينات)`,
                      )
                    : tr(
                        'Production webfont (Brotli compressed · 1 file replaces 4 weights)',
                        'للويب (مضغوط بـ Brotli · ملف واحد يغني عن 4 أوزان)',
                      )}
                </p>
                {vfWoff2 && staticEstimateBytes && savingsPercent !== null && (
                  <p
                    data-testid="vf-size-savings"
                    className="text-[10.5px] font-mono tabular-nums text-accent-soft"
                    dir="ltr"
                  >
                    {formatBytes(vfWoff2.bytes.byteLength)} vs {staticEquivalentCount}× static ~
                    {formatBytes(staticEstimateBytes)} ({savingsPercent}% smaller)
                  </p>
                )}
              </div>

              <button
                type="button"
                data-testid="vf-download-woff2-btn"
                disabled={buildingVariableFont || !onDownloadVariableFont}
                onClick={() => void onDownloadVariableFont?.({ format: 'vf-woff2' })}
                className="studio-btn-primary w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs rounded-none cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <DownloadSimple weight="bold" className="w-3.5 h-3.5" />
                <span>
                  {t('common.download')} <span dir="ltr" className="font-mono">VF.WOFF2</span>
                </span>
              </button>
            </div>
          </div>

          {/* Post-Build Variable Smoke Gate */}
          <div
            data-testid="vf-smoke-gate"
            className="rounded-none bg-surface-base border border-white/[0.07] overflow-hidden"
          >
            <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-ink-bright">
                  {tr('Variable Font Smoke Gate', 'بوابة فحص الخط المتغير')}
                </span>
                {smokeRunning ? (
                  <span className="text-[11px] text-ink-subtle">
                    {locale === 'ar' ? (
                      <>
                        جارٍ فحص <bdi dir="ltr">fvar</bdi> و <bdi dir="ltr">gvar</bdi> و{' '}
                        <bdi dir="ltr">HarfBuzz</bdi>…
                      </>
                    ) : (
                      'Verifying fvar / gvar / HarfBuzz…'
                    )}
                  </span>
                ) : smokeReport ? (
                  <span
                    data-testid="vf-smoke-summary"
                    className={`text-[11px] font-mono tabular-nums ${
                      smokeReport.failCount > 0
                        ? 'text-status-danger-soft'
                        : smokeReport.warningCount > 0
                          ? 'text-status-warn-soft'
                          : 'text-accent-soft'
                    }`}
                  >
                    {smokeReport.passCount}/{smokeReport.checks.length}{' '}
                    {tr('passed', 'ناجح')}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                data-testid="vf-smoke-rerun-btn"
                disabled={smokeRunning || !vfTtf}
                onClick={() => setSmokeNonce((n) => n + 1)}
                className="studio-btn h-6 px-2.5 text-[10.5px] rounded-none cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {tr('Re-run Gate', 'إعادة الفحص')}
              </button>
            </div>

            {smokeReport && (
              <div className="divide-y divide-white/[0.06]">
                {smokeReport.checks.map((check) => (
                  <div
                    key={check.id}
                    data-testid={`vf-smoke-check-${check.id}`}
                    className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-[11px]"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {check.status === 'pass' ? (
                        <CheckCircle
                          weight="fill"
                          className="w-3.5 h-3.5 text-accent-primary shrink-0 mt-0.5"
                        />
                      ) : check.status === 'warning' ? (
                        <Warning
                          weight="fill"
                          className="w-3.5 h-3.5 text-status-warn-soft shrink-0 mt-0.5"
                        />
                      ) : check.status === 'skipped' ? (
                        <Warning
                          weight="regular"
                          className="w-3.5 h-3.5 text-ink-subtle shrink-0 mt-0.5"
                        />
                      ) : (
                        <XCircle
                          weight="fill"
                          className="w-3.5 h-3.5 text-status-danger shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-ink-primary">
                          {locale === 'ar' ? check.titleAr : check.titleEn}
                        </div>
                        <div
                          className="text-[10.5px] text-ink-subtle font-mono break-words mt-0.5"
                          dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        >
                          {locale === 'ar' ? check.detailAr : check.detailEn}
                        </div>
                      </div>
                    </div>
                    <span
                      dir="ltr"
                      className={`shrink-0 text-[10px] font-mono uppercase tracking-[0.04em] mt-0.5 ${
                        check.status === 'pass'
                          ? 'text-accent-soft'
                          : check.status === 'warning'
                            ? 'text-status-warn-soft'
                            : check.status === 'fail'
                              ? 'text-status-danger'
                              : 'text-ink-subtle'
                      }`}
                    >
                      {check.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <NamedInstancesEditor
            project={project}
            onUpdateVariableFontConfig={onUpdateVariableFontConfig}
            onNotify={onNotify}
          />

          <MasterCompatibilityPanel
            project={project}
            onOpenGlyph={onOpenGlyph}
            onSyncVariableMasters={onSyncVariableMasters}
          />
        </div>
      )}
    </section>
  );
}

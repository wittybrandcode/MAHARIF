import { useMemo, useState } from 'react';
import {
  Check,
  Eye,
  Scan,
  ShieldCheck,
  WarningOctagon,
} from '@phosphor-icons/react';
import type {
  ArabicKerningScanResult,
  KerningAuditCategory,
  KerningAuditFinding,
} from '../../domain/opticalSpacingAssist';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioNumberInput } from '../ui/StudioNumberInput';

type ScannerFilter = 'all' | KerningAuditCategory;

interface KerningCollisionScannerProps {
  scanResult: ArabicKerningScanResult;
  targetGapUnits: number;
  activeRightName: string;
  activeLeftName: string;
  onChangeTargetGap: (nextGap: number) => void;
  onPreviewFinding: (finding: KerningAuditFinding) => void;
  onApplyFinding: (finding: KerningAuditFinding) => void;
  onApplyAllFindings: (findings: KerningAuditFinding[]) => void;
}

export function KerningCollisionScanner({
  scanResult,
  targetGapUnits,
  activeRightName,
  activeLeftName,
  onChangeTargetGap,
  onPreviewFinding,
  onApplyFinding,
  onApplyAllFindings,
}: KerningCollisionScannerProps) {
  const { tr, t } = useUiLocale();
  const [filter, setFilter] = useState<ScannerFilter>('all');

  const visibleFindings = useMemo(() => {
    if (filter === 'all') return scanResult.findings;
    return scanResult.findings.filter((f) => f.category === filter);
  }, [filter, scanResult.findings]);

  return (
    <div
      data-testid="kerning-collision-scanner"
      className="flex-1 min-h-0 flex flex-col bg-surface-raised"
    >
      {/* Controls & Target Optical Gap */}
      <div className="p-3 border-b border-line-default space-y-2.5 shrink-0 bg-[#1F232A]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label
            htmlFor="kern-scanner-target-gap"
            className="text-[11px] font-medium text-ink-secondary whitespace-nowrap"
          >
            {tr('Target Gap', 'الهدف البصري')}
          </label>
          <div dir="ltr" className="flex items-center gap-1">
            {[40, 60, 80].map((preset) => (
              <button
                key={preset}
                type="button"
                data-testid={`kern-scanner-preset-${preset}`}
                onClick={() => onChangeTargetGap(preset)}
                className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded-none border cursor-pointer transition-colors ${
                  targetGapUnits === preset
                    ? 'bg-[#253118] border-accent-primary text-accent-soft font-bold'
                    : 'bg-surface-well border-line-default text-ink-muted hover:text-ink-primary'
                }`}
              >
                {preset}u
              </button>
            ))}
            <StudioNumberInput
              id="kern-scanner-target-gap"
              size="sm"
              min={15}
              max={240}
              step={5}
              data-testid="kern-scanner-target-input"
              value={String(targetGapUnits)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 10 && v <= 260) {
                  onChangeTargetGap(Math.round(v));
                }
              }}
              className="w-14"
              inputClassName="text-center text-[11px]"
            />
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="grid grid-cols-3 gap-1 bg-surface-well p-0.5 border border-line-default">
          {(
            [
              {
                id: 'all',
                label: t('common.all'),
                count: scanResult.findings.length,
              },
              {
                id: 'collision',
                label: tr('Collision', 'تصادم'),
                count: scanResult.collisionCount,
              },
              {
                id: 'loose',
                label: tr('Loose', 'واسع'),
                count: scanResult.looseCount,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`kern-scanner-filter-${tab.id}`}
              onClick={() => setFilter(tab.id)}
              className={`py-1 px-1 text-[11px] rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? tab.id === 'collision' && tab.count > 0
                    ? 'bg-[#3A1A1F] text-status-danger-soft font-semibold'
                    : 'bg-surface-hover text-ink-primary font-semibold'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              {tab.label}{' '}
              <span dir="ltr" className="font-mono tabular-nums">
                ({tab.count})
              </span>
            </button>
          ))}
        </div>

        {/* Quiet Metadata Summary & Batch Apply */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-muted">
          <span>
            {tr('Scanned', 'تم فحص')}{' '}
            <span dir="ltr" className="font-mono tabular-nums text-ink-primary">
              {scanResult.scannedPairCount}
            </span>{' '}
            {tr('pairs', 'زوج')}
            {scanResult.usedEstimatedFallback && (
              <>
                {' · '}
                <span>{tr('sidebearing estimate', 'تقدير الهوامش')}</span>
              </>
            )}
          </span>

          {visibleFindings.length > 0 && (
            <button
              type="button"
              data-testid="kern-scanner-apply-all"
              onClick={() => onApplyAllFindings(visibleFindings)}
              className="studio-btn-primary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck weight="fill" className="w-3 h-3" />
              <span>
                {tr('Apply All', 'تطبيق الكل')} ({visibleFindings.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Findings List */}
      <div
        data-testid="kern-scanner-findings-list"
        className="flex-1 overflow-y-auto divide-y divide-surface-hover"
      >
        {visibleFindings.length === 0 ? (
          <div className="p-5 text-center space-y-2">
            <Scan className="w-6 h-6 mx-auto text-accent-primary" />
            <p className="text-xs font-medium text-ink-primary">
              {tr(
                'No optical spacing issues found',
                'لا توجد تصادمات أو فراغات زائدة حالياً',
              )}
            </p>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {tr(
                `All scanned Arabic pairs stay clear within your ${targetGapUnits}u optical target.`,
                `جميع الأزواج العربية المفحوصة متزنة ضمن الهدف البصري ${targetGapUnits}u.`,
              )}
            </p>
          </div>
        ) : (
          visibleFindings.map((finding) => {
            const isActive =
              finding.rightName === activeRightName && finding.leftName === activeLeftName;
            const isCollision = finding.category === 'collision';

            return (
              <div
                key={finding.id}
                data-testid={`kern-scan-row-${finding.id}`}
                data-category={finding.category}
                className={`px-3 py-2.5 space-y-2 transition-colors ${
                  isActive ? 'bg-accent-surface' : 'hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      dir="rtl"
                      className="font-arabic-specimen text-base text-ink-primary w-8 text-center shrink-0"
                    >
                      {finding.rightGlyph.baseChar}
                      {finding.leftGlyph.baseChar}
                    </span>
                    <div className="min-w-0">
                      <div dir="ltr" className="font-mono text-[11px] truncate text-ink-primary">
                        <span>{finding.rightName}</span>
                        <span className="text-ink-dim mx-1">←</span>
                        <span className="text-accent-primary">{finding.leftName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10.5px] mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isCollision ? 'text-status-danger' : 'text-status-info'
                          }`}
                        >
                          {isCollision && <WarningOctagon weight="fill" className="w-3 h-3" />}
                          <span>
                            {isCollision
                              ? tr('Collision', 'تصادم حبر')
                              : tr('Loose gap', 'فراغ شاسع')}
                          </span>
                        </span>
                        <span aria-hidden="true" className="text-[#4E5563]">
                          ·
                        </span>
                        <span
                          dir="ltr"
                          className={`font-mono tabular-nums ${
                            isCollision ? 'text-status-danger-soft' : 'text-status-info-soft'
                          }`}
                        >
                          {finding.currentGapUnits}u
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-end shrink-0">
                    <div className="text-[10px] text-ink-muted">
                      {tr('Suggest', 'المقترح')}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono tabular-nums text-xs font-bold text-accent-primary"
                    >
                      {finding.suggestedKern > 0
                        ? `+${finding.suggestedKern}`
                        : finding.suggestedKern}
                      u
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] text-ink-subtle">
                    {tr('Result gap', 'الفجوة بعد التطبيق')}{' '}
                    <span dir="ltr" className="font-mono tabular-nums text-ink-secondary">
                      {finding.projectedGapUnits}u
                    </span>
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`kern-scan-preview-${finding.id}`}
                      onClick={() => onPreviewFinding(finding)}
                      className="studio-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                    >
                      <Eye weight="bold" className="w-3 h-3" />
                      <span>{t('common.preview')}</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`kern-scan-apply-${finding.id}`}
                      onClick={() => onApplyFinding(finding)}
                      className="studio-btn-primary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-none cursor-pointer whitespace-nowrap"
                    >
                      <Check weight="bold" className="w-3 h-3" />
                      <span>{tr('Apply', 'تطبيق')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

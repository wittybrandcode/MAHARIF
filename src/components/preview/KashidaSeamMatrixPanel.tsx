import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, ArrowSquareOut, CheckCircle, Warning, XCircle } from '@phosphor-icons/react';
import {
  runKashidaSeamAudit,
  type KashidaSeamAuditCell,
  type KashidaSeamStatus,
  type KashidaStretchLevel,
} from '../../domain/shaping/kashidaSeamAudit';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview } from './primitives';

interface KashidaSeamMatrixPanelProps {
  project: FontProject;
  onOpenGlyph: (glyphId: string) => void;
}

type StatusFilter = 'all' | 'issues' | 'missing';

function statusMeta(status: KashidaSeamStatus, tr: (en: string, ar: string) => string) {
  switch (status) {
    case 'pass':
      return {
        label: tr('Clean', 'سليم'),
        textClass: 'text-accent-soft',
        borderClass: 'border-white/[0.08] hover:border-accent-soft/40',
        Icon: CheckCircle,
      };
    case 'warning':
      return {
        label: tr('Warning', 'تنبيه'),
        textClass: 'text-status-warn-soft',
        borderClass: 'border-status-warn-soft/30 hover:border-status-warn-soft/60',
        Icon: Warning,
      };
    case 'fail':
      return {
        label: tr('Seam Fault', 'خلل وصل'),
        textClass: 'text-status-danger',
        borderClass: 'border-status-danger/35 hover:border-status-danger/65',
        Icon: XCircle,
      };
    case 'missing':
    default:
      return {
        label: tr('Missing', 'ناقص'),
        textClass: 'text-ink-muted',
        borderClass: 'border-white/[0.06] hover:border-white/[0.16]',
        Icon: Warning,
      };
  }
}

function KashidaPairSvgProof({
  cell,
  baseline,
  unitsPerEm,
  tatweelBand,
}: {
  cell: KashidaSeamAuditCell;
  baseline: number;
  unitsPerEm: number;
  tatweelBand: { minY: number; maxY: number; thickness: number } | null;
}) {
  return (
    <div className="h-[104px] w-full bg-surface-input rounded-none border border-white/[0.06] overflow-hidden flex items-center justify-center px-2">
      <GlyphVectorPreview
        source={{
          kind: 'layers',
          layers: cell.previewGlyphLayers,
          advanceWidth: cell.previewTotalAdvance,
        }}
        framing="proof"
        baseline={baseline}
        unitsPerEm={unitsPerEm}
        totalAdvance={cell.previewTotalAdvance}
        fillColor={cell.status === 'fail' ? '#FCA5A5' : '#EEF2F8'}
        baselineColor="#FFFFFF"
        baselineOpacity={0.16}
        proofPadX={90}
        proofPadY={70}
        proofMinBelowBaseline={240}
        proofMinAboveBaseline={760}
        minWidth={240}
        minHeight={400}
        ariaLabel={cell.text}
        beforeLayers={
          tatweelBand && tatweelBand.thickness > 0
            ? ({ minX, width }) => (
                <rect
                  x={minX}
                  y={tatweelBand.minY}
                  width={width}
                  height={tatweelBand.thickness}
                  fill="#A8DC63"
                  fillOpacity={0.11}
                />
              )
            : undefined
        }
        emptyFallback={<span className="text-[11px] text-ink-dim font-mono">—</span>}
      />
    </div>
  );
}

export function KashidaSeamMatrixPanel({
  project,
  onOpenGlyph,
}: KashidaSeamMatrixPanelProps) {
  const { locale, tr } = useUiLocale();
  const [kashidaCount, setKashidaCount] = useState<KashidaStretchLevel>(1);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [auditNonce, setAuditNonce] = useState(0);

  const report = useMemo(() => {
    void auditNonce;
    return runKashidaSeamAudit(project, { kashidaCount });
  }, [auditNonce, kashidaCount, project]);

  const filteredCells = useMemo(() => {
    if (statusFilter === 'issues') {
      return report.cells.filter((c) => c.status === 'fail' || c.status === 'warning');
    }
    if (statusFilter === 'missing') {
      return report.cells.filter((c) => c.status === 'missing');
    }
    return report.cells;
  }, [report.cells, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-panel border border-white/[0.08] rounded-none">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11.5px] font-medium text-ink-muted whitespace-nowrap">
              {tr('Kashida Stretch', 'امتداد الكشيدة')}
            </span>
            <div
              role="group"
              aria-label={tr('Kashida stretch level', 'مستوى امتداد الكشيدة')}
              dir="ltr"
              className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
            >
              {([0, 1, 3] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  data-testid={`kashida-level-${lvl}`}
                  aria-pressed={kashidaCount === lvl}
                  onClick={() => setKashidaCount(lvl)}
                  className={`px-2.5 py-1 text-[11px] font-mono tabular-nums rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                    kashidaCount === lvl
                      ? 'bg-surface-elevated text-ink-bright font-medium'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {lvl === 0 ? tr('0× Direct', '0× مباشر') : `${lvl}× ـ`}
                </button>
              ))}
            </div>
          </div>

          <div
            role="group"
            aria-label={tr('Filter seam audit status', 'تصفية حالة تدقيق الوصلات')}
            className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            {(
              [
                { id: 'all', label: tr('All Pairs', 'كل الأزواج') },
                { id: 'issues', label: tr('Issues Only', 'المشكلات فقط') },
                { id: 'missing', label: tr('Missing', 'الناقصة') },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`kashida-filter-${f.id}`}
                aria-pressed={statusFilter === f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                  statusFilter === f.id
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report.tatweelGlyphId && (
            <button
              type="button"
              data-testid="kashida-open-tatweel-btn"
              onClick={() => onOpenGlyph(report.tatweelGlyphId!)}
              className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] rounded-none cursor-pointer whitespace-nowrap"
            >
              <ArrowSquareOut className="w-3.5 h-3.5" />
              <span>{tr('Edit Tatweel (ـ)', 'تعديل الكشيدة (ـ)')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="kashida-rerun-btn"
            onClick={() => setAuditNonce((n) => n + 1)}
            className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] rounded-none cursor-pointer whitespace-nowrap"
          >
            <ArrowCounterClockwise className="w-3.5 h-3.5" />
            <span>{tr('Re-run Audit', 'إعادة الفحص')}</span>
          </button>
        </div>
      </div>

      {/* Unboxed Quantitative Summary Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[12px] text-ink-secondary">
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="text-ink-primary font-medium">
            {report.counts.total} {tr('priority pairs', 'زوج اتصال')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-accent-soft font-medium">
            {report.counts.pass} {tr('clean', 'سليم')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-status-warn-soft font-medium">
            {report.counts.warning} {tr('warning', 'تنبيه')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-status-danger font-medium">
            {report.counts.fail} {tr('seam fault', 'خلل وصل')}
          </span>
          {report.counts.missing > 0 && (
            <>
              <span aria-hidden="true" className="text-line-strong">·</span>
              <span className="text-ink-muted">
                {report.counts.missing} {tr('missing', 'ناقص')}
              </span>
            </>
          )}
        </div>

        <div dir="ltr" className="text-[11px] font-mono tabular-nums text-ink-subtle">
          {report.tatweelBand
            ? `tatweel band Y: ${Math.round(report.tatweelBand.minY)}..${Math.round(report.tatweelBand.maxY)}u (${Math.round(report.tatweelBand.thickness)}u)`
            : tr('tatweel outline missing', 'مسار الكشيدة غير مرسوم')}
        </div>
      </div>

      {/* Matrix Grid */}
      {filteredCells.length === 0 ? (
        <div className="px-6 py-10 text-center bg-surface-panel border border-white/[0.07] rounded-none">
          <p className="text-[13px] font-medium text-ink-primary">
            {tr('No pairs match the selected filter.', 'لا توجد أزواج مطابقة للتصفية الحالية.')}
          </p>
          <p className="mt-1 text-[12px] text-ink-muted">
            {tr(
              'All audited seams in this category are clear.',
              'جميع الوصلات المفحوصة في هذه الفئة سليمة.',
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredCells.map((cell) => {
            const meta = statusMeta(cell.status, tr);
            const StatusIcon = meta.Icon;
            const firstIssue = cell.issues[0];

            return (
              <button
                key={cell.id}
                type="button"
                data-testid={`kashida-cell-${cell.pairId}`}
                disabled={!cell.primaryGlyphId}
                onClick={() => {
                  if (cell.primaryGlyphId) onOpenGlyph(cell.primaryGlyphId);
                }}
                className={`text-start bg-surface-panel border ${meta.borderClass} rounded-none p-3 flex flex-col gap-2.5 transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft/60`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span
                        dir="rtl"
                        className="text-[16px] font-arabic-specimen text-ink-bright leading-none"
                      >
                        {cell.text}
                      </span>
                      <span className="text-[11.5px] text-ink-secondary truncate">
                        {locale === 'ar' ? cell.labelAr : cell.labelEn}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${meta.textClass}`}
                  >
                    <StatusIcon weight="fill" className="w-3.5 h-3.5" />
                    <span>{meta.label}</span>
                  </span>
                </div>

                <KashidaPairSvgProof
                  cell={cell}
                  baseline={project.metrics.baseline}
                  unitsPerEm={project.metrics.unitsPerEm}
                  tatweelBand={report.tatweelBand}
                />

                {/* Tabular Technical Metrics */}
                <div
                  dir="ltr"
                  className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/[0.06] text-[10.5px] font-mono tabular-nums"
                >
                  <div>
                    <div className="text-ink-dim">{tr('Gap', 'الفراغ')}</div>
                    <div
                      className={
                        cell.seamGapU !== null && cell.seamGapU > 14
                          ? 'text-status-danger font-medium'
                          : cell.seamGapU !== null && cell.seamGapU > 4
                            ? 'text-status-warn-soft font-medium'
                            : 'text-ink-primary'
                      }
                    >
                      {cell.seamGapU !== null
                        ? `${cell.seamGapU > 0 ? '+' : ''}${cell.seamGapU}u`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-dim">{tr('Drift', 'انزياح')}</div>
                    <div
                      className={
                        cell.baselineDriftU !== null && cell.baselineDriftU > 45
                          ? 'text-status-danger font-medium'
                          : cell.baselineDriftU !== null && cell.baselineDriftU > 22
                            ? 'text-status-warn-soft font-medium'
                            : 'text-ink-primary'
                      }
                    >
                      {cell.baselineDriftU !== null ? `${cell.baselineDriftU}u` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-dim">{tr('Height Δ', 'فرق سماكة')}</div>
                    <div className="text-ink-primary">
                      {cell.strokeHeightDeltaU !== null ? `${cell.strokeHeightDeltaU}u` : '—'}
                    </div>
                  </div>
                </div>

                {firstIssue && (
                  <p className="text-[11px] text-ink-secondary leading-snug line-clamp-2">
                    {locale === 'ar' ? firstIssue.messageAr : firstIssue.messageEn}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

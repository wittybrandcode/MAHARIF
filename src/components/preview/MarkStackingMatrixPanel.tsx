import { useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  CheckCircle,
  Warning,
  XCircle,
} from '@phosphor-icons/react';
import {
  MARK_AUDIT_BASE_GROUPS,
  runMarkStackingAudit,
  type BaseLetterGroupId,
  type MarkStackingCell,
  type MarkStackingCellStatus,
} from '../../domain/shaping/markStackingAudit';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { GlyphVectorPreview, PreResolvedLayers } from './primitives';

interface MarkStackingMatrixPanelProps {
  project: FontProject;
  onOpenGlyph: (glyphId: string) => void;
}

type ComboScope = 'all' | 'mkmk' | 'single';
type StatusFilter = 'all' | 'issues' | 'clean' | 'missing';

function statusMeta(status: MarkStackingCellStatus, tr: (en: string, ar: string) => string) {
  switch (status) {
    case 'pass':
      return {
        label: tr('Clear', 'سليم'),
        textClass: 'text-accent-soft',
        borderClass: 'border-white/[0.08]',
        Icon: CheckCircle,
      };
    case 'collision':
      return {
        label: tr('Collision', 'تداخل'),
        textClass: 'text-status-danger',
        borderClass: 'border-status-danger/40',
        Icon: XCircle,
      };
    case 'unanchored':
      return {
        label: tr('Unanchored', 'بلا مرساة'),
        textClass: 'text-status-warn-soft',
        borderClass: 'border-status-warn-soft/35',
        Icon: Warning,
      };
    case 'missing':
    default:
      return {
        label: tr('Missing', 'ناقص'),
        textClass: 'text-ink-muted',
        borderClass: 'border-white/[0.06]',
        Icon: Warning,
      };
  }
}

function MarkStackSvgProof({
  cell,
  baseline,
}: {
  cell: MarkStackingCell;
  baseline: number;
}) {
  return (
    <div className="h-[112px] w-full bg-surface-input rounded-none border border-white/[0.06] overflow-hidden flex items-center justify-center px-2">
      <GlyphVectorPreview
        source={{
          kind: 'layers',
          layers: cell.baseLayers,
          bounds: cell.viewBounds,
        }}
        framing="proof"
        baseline={baseline}
        fillColor="#E6E9EF"
        baselineColor="#FFFFFF"
        baselineOpacity={0.14}
        proofPadX={110}
        proofPadY={95}
        proofMinBelowBaseline={220}
        proofMinAboveBaseline={820}
        proofIncludeOriginZero={false}
        minWidth={320}
        minHeight={540}
        ariaLabel={cell.sampleText}
        afterLayers={() => (
          <>
            {cell.markLayers.map((layer, lIdx) => {
              const fill = layer.colliding
                ? '#F87171'
                : layer.anchored
                  ? '#A8DC63'
                  : '#F2C97D';
              return (
                <PreResolvedLayers
                  key={`m_${lIdx}`}
                  layers={layer.renderLayers}
                  keyPrefix={`m_${lIdx}`}
                  fill={fill}
                  fillOpacity={layer.colliding ? 0.92 : 0.95}
                />
              );
            })}
          </>
        )}
        emptyFallback={<span className="text-[11px] text-ink-dim font-mono">—</span>}
      />
    </div>
  );
}

export function MarkStackingMatrixPanel({
  project,
  onOpenGlyph,
}: MarkStackingMatrixPanelProps) {
  const { locale, tr, t } = useUiLocale();
  const [baseGroup, setBaseGroup] = useState<'all' | BaseLetterGroupId>('all');
  const [comboScope, setComboScope] = useState<ComboScope>('mkmk');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [hideMissing, setHideMissing] = useState(true);
  const [auditNonce, setAuditNonce] = useState(0);

  const report = useMemo(() => {
    void auditNonce;
    return runMarkStackingAudit(project);
  }, [auditNonce, project]);

  const filteredCells = useMemo(() => {
    return report.cells.filter((cell) => {
      if (baseGroup !== 'all' && !cell.baseGroups.includes(baseGroup)) return false;
      if (comboScope === 'mkmk' && !cell.isMkmk) return false;
      if (comboScope === 'single' && cell.isMkmk) return false;
      if (statusFilter === 'issues' && cell.status !== 'collision' && cell.status !== 'unanchored') {
        return false;
      }
      if (statusFilter === 'clean' && cell.status !== 'pass') return false;
      if (statusFilter === 'missing' && cell.status !== 'missing') return false;
      if (statusFilter === 'all' && hideMissing && cell.status === 'missing') return false;
      return true;
    });
  }, [baseGroup, comboScope, hideMissing, report.cells, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-panel border border-white/[0.08] rounded-none">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scope: mkmk / Single / All */}
          <div
            role="group"
            aria-label={tr('Mark stacking scope', 'نطاق فحص التشكيل')}
            className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            {(
              [
                { id: 'mkmk', label: tr('mkmk Stacked', 'تكديس mkmk') },
                { id: 'single', label: tr('Single Marks', 'حركات مفردة') },
                { id: 'all', label: t('common.all') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`mark-scope-${opt.id}`}
                aria-pressed={comboScope === opt.id}
                onClick={() => setComboScope(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                  comboScope === opt.id
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Base Group Filter */}
          <div
            role="group"
            aria-label={tr('Base letter group filter', 'تصفية مجموعة الحروف الأساسية')}
            className="inline-flex flex-wrap p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            <button
              type="button"
              data-testid="mark-group-all"
              aria-pressed={baseGroup === 'all'}
              onClick={() => setBaseGroup('all')}
              className={`px-2 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                baseGroup === 'all'
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              {tr('All Letters', 'كل الحروف')}
            </button>
            {MARK_AUDIT_BASE_GROUPS.map((grp) => (
              <button
                key={grp.id}
                type="button"
                data-testid={`mark-group-${grp.id}`}
                aria-pressed={baseGroup === grp.id}
                onClick={() => setBaseGroup(grp.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                  baseGroup === grp.id
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {locale === 'ar' ? grp.labelAr : grp.labelEn}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div
            role="group"
            aria-label={tr('Collision status filter', 'تصفية حالة التداخل')}
            className="inline-flex p-0.5 bg-surface-input border border-white/[0.08] rounded-none gap-0.5"
          >
            {(
              [
                { id: 'all', label: tr('Drawn', 'المرسومة') },
                { id: 'issues', label: tr('Issues', 'مشكلات') },
                { id: 'clean', label: tr('Clean', 'سليمة') },
                { id: 'missing', label: tr('Missing', 'ناقصة') },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                data-testid={`mark-status-${st.id}`}
                aria-pressed={statusFilter === st.id}
                onClick={() => {
                  setStatusFilter(st.id);
                  if (st.id === 'missing') setHideMissing(false);
                }}
                className={`px-2 py-1 text-[11px] font-medium rounded-none cursor-pointer transition-colors whitespace-nowrap ${
                  statusFilter === st.id
                    ? 'bg-surface-elevated text-ink-bright'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          data-testid="mark-rerun-btn"
          onClick={() => setAuditNonce((n) => n + 1)}
          className="studio-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] rounded-none cursor-pointer whitespace-nowrap"
        >
          <ArrowCounterClockwise className="w-3.5 h-3.5" />
          <span>{tr('Re-run Audit', 'إعادة الفحص')}</span>
        </button>
      </div>

      {/* Unboxed Quantitative Summary & Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[12px] text-ink-secondary">
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="text-ink-primary font-medium">
            {filteredCells.length} / {report.counts.total} {tr('combinations', 'تركيبة')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-accent-soft font-medium">
            {report.counts.pass} {tr('clear', 'سليم')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-status-danger font-medium">
            {report.counts.collision} {tr('collision', 'تداخل')}
          </span>
          <span aria-hidden="true" className="text-line-strong">·</span>
          <span className="text-status-warn-soft font-medium">
            {report.counts.unanchored} {tr('unanchored', 'بلا مرساة')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-none bg-accent-soft" />
            {tr('Anchored & Clear', 'مربوط وسليم')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-none bg-status-danger" />
            {tr('Ink Collision', 'تداخل حبر')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-none bg-status-warn-soft" />
            {tr('Missing Anchor', 'مرساة مفقودة')}
          </span>
        </div>
      </div>

      {/* Grid of Audited Base × Diacritic Cells */}
      {filteredCells.length === 0 ? (
        <div className="px-6 py-10 text-center bg-surface-panel border border-white/[0.07] rounded-none">
          <p className="text-[13px] font-medium text-ink-primary">
            {tr('No mark combinations match this filter.', 'لا توجد تركيبات تشكيل مطابقة لهذه التصفية.')}
          </p>
          <p className="mt-1 text-[12px] text-ink-muted">
            {tr(
              'Try switching to All combinations or inspecting missing diacritic slots.',
              'جرّب الانتقال إلى عرض الكل أو فحص خانات الحركات الناقصة.',
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredCells.map((cell) => {
            const meta = statusMeta(cell.status, tr);
            const StatusIcon = meta.Icon;
            const firstMarkId = cell.markGlyphIds[0] ?? null;

            return (
              <div
                key={cell.id}
                data-testid={`mark-cell-${cell.id}`}
                className={`bg-surface-panel border ${meta.borderClass} rounded-none p-3 flex flex-col gap-2.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span
                        dir="rtl"
                        className="text-[18px] font-arabic-specimen text-ink-bright leading-none"
                      >
                        {cell.sampleText}
                      </span>
                      <span className="text-[11px] text-ink-secondary truncate">
                        {locale === 'ar'
                          ? `${cell.baseLabelAr} · ${cell.comboLabelAr}`
                          : `${cell.baseLabelEn} · ${cell.comboLabelEn}`}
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

                <MarkStackSvgProof cell={cell} baseline={project.metrics.baseline} />

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                  <div dir="ltr" className="text-[10.5px] font-mono tabular-nums text-ink-muted">
                    {cell.status === 'collision' ? (
                      <span className="text-status-danger font-medium">
                        {cell.baseMarkOverlapPx > 0 ? `B↔M ${cell.baseMarkOverlapPx}px` : ''}
                        {cell.baseMarkOverlapPx > 0 && cell.markMarkOverlapPx > 0 ? ' · ' : ''}
                        {cell.markMarkOverlapPx > 0 ? `M↔M ${cell.markMarkOverlapPx}px` : ''}
                      </span>
                    ) : cell.status === 'unanchored' ? (
                      <span className="text-status-warn-soft">
                        {tr('No GPOS anchor', 'بدون مرساة GPOS')}
                      </span>
                    ) : cell.status === 'pass' ? (
                      <span className="text-accent-soft">0px overlap</span>
                    ) : (
                      <span>{tr('Undrawn slot', 'خانة غير مرسومة')}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {cell.baseGlyphId && (
                      <button
                        type="button"
                        onClick={() => onOpenGlyph(cell.baseGlyphId!)}
                        className="studio-btn px-2 py-0.5 text-[10.5px] rounded-none cursor-pointer whitespace-nowrap"
                      >
                        {tr('Base', 'الأساس')}
                      </button>
                    )}
                    {firstMarkId && (
                      <button
                        type="button"
                        onClick={() => onOpenGlyph(firstMarkId)}
                        className="studio-btn px-2 py-0.5 text-[10.5px] rounded-none cursor-pointer whitespace-nowrap"
                      >
                        {tr('Mark', 'الحركة')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

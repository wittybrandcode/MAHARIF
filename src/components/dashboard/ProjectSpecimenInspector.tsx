import { useMemo } from 'react';
import {
  Archive,
  ClockCounterClockwise,
  DownloadSimple,
  FolderOpen,
  PencilSimple,
} from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
} from '../../domain/componentResolver';
import { fontYToSvgY } from '../../domain/fontUnits';
import { computeProjectProgress } from '../../domain/projectFactory';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ShapedArabicTokensLayer } from '../preview/primitives';

interface ProjectSpecimenInspectorProps {
  project: FontProject | null;
  formatCoverageSummary: (project: FontProject) => string;
  onOpenProject: (projectId: string) => void;
  onOpenSnapshots: (project: FontProject) => void;
  onOpenRenameDialog: (project: FontProject) => void;
  onExportArchive: (project: FontProject) => void;
  onToggleArchive: (projectId: string) => Promise<void>;
}

const SPECIMEN_SAMPLE = 'بسم الله سلام';

export function ProjectSpecimenInspector({
  project,
  formatCoverageSummary,
  onOpenProject,
  onOpenSnapshots,
  onOpenRenameDialog,
  onExportArchive,
  onToggleArchive,
}: ProjectSpecimenInspectorProps) {
  const { locale, tr } = useUiLocale();

  const specimen = useMemo(() => {
    if (!project) return null;
    const shaped = shapeArabicTextForPreview(SPECIMEN_SAMPLE, project);
    const glyphsById = buildGlyphLookupMap(project.glyphs);
    const m = project.metrics;
    const padX = Math.max(120, Math.round(m.unitsPerEm * 0.14));
    const topFontY = m.ascender + m.unitsPerEm * 0.14;
    const bottomFontY = m.descender - m.unitsPerEm * 0.14;
    const viewHeight = Math.max(320, topFontY - bottomFontY);
    const contentW = Math.max(m.unitsPerEm * 2.5, shaped.totalAdvanceWidth);
    const minX = -padX;
    const viewWidth = contentW + padX * 2;
    const lineStartX = Math.max(0, (contentW - shaped.totalAdvanceWidth) / 2);

    return {
      shaped,
      glyphsById,
      minX,
      viewWidth,
      viewHeight,
      topFontY,
      lineStartX,
      baselineSvgY: fontYToSvgY(m.baseline, topFontY),
      bodySvgY: fontYToSvgY(m.arabicBodyHeight, topFontY),
    };
  }, [project]);

  if (!project || !specimen) {
    return (
      <aside
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="h-full bg-surface-well flex items-center justify-center p-6 text-center text-xs text-ink-subtle"
      >
        {tr('Select a font project to inspect specimen & metrics.', 'اختر مشروع خط لمعاينة عينة النص والمقاييس.')}
      </aside>
    );
  }

  const progress = computeProjectProgress(project);
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const outlinedTotal = project.glyphs.filter((g) =>
    glyphHasResolvedArtwork(g, glyphsById),
  ).length;
  const vfAxesSummary = project.variableFont?.enabled
    ? project.variableFont.axes
        .map((a) => `${a.tag} ${Math.round(a.minValue)}–${Math.round(a.maxValue)}`)
        .join(' · ')
    : null;

  return (
    <aside
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="dashboard-specimen-inspector"
      className="h-full bg-surface-well flex flex-col overflow-y-auto text-xs select-none"
    >
      {/* Inspector Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.07] bg-surface-well space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink-bright truncate">
              {project.metadata.familyName}
            </div>
            <div className="text-[11px] font-mono text-ink-muted tabular-nums mt-0.5">
              {project.metadata.styleName} · v{project.metadata.version} · {project.metrics.unitsPerEm} UPM
            </div>
            {vfAxesSummary && (
              <div dir="ltr" className="text-[10.5px] font-mono text-accent-soft tabular-nums mt-1">
                VF · {vfAxesSummary}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenProject(project.id)}
            className="h-[28px] px-3 inline-flex items-center gap-1.5 text-[11px] font-medium studio-btn-elevated rounded-none cursor-pointer shrink-0"
          >
            <FolderOpen weight="regular" className="w-3.5 h-3.5 text-accent-soft" />
            <span>{tr('Open', 'فتح')}</span>
          </button>
        </div>
      </div>

      {/* Live Specimen Well */}
      <div className="p-3.5 border-b border-white/[0.07] bg-surface-base">
        <div className="flex items-center justify-between text-[10.5px] text-ink-subtle mb-2">
          <span className="font-medium uppercase tracking-wider">{tr('Live Specimen', 'معاينة حيّة')}</span>
          <span className="font-mono tabular-nums text-ink-secondary">
            {outlinedTotal}/{progress.total} {tr('drawn', 'مرسوم')}
          </span>
        </div>
        <div
          dir="ltr"
          className="h-[100px] bg-surface-canvas border border-white/[0.08] rounded-none flex items-center justify-center px-2.5 overflow-hidden"
        >
          <svg
            viewBox={`${specimen.minX} 0 ${specimen.viewWidth} ${specimen.viewHeight}`}
            className="w-full h-full"
            preserveAspectRatio="xMidYMid meet"
            aria-label={tr('Project font specimen preview', 'معاينة عينة خط المشروع')}
          >
            <line
              x1={specimen.minX}
              y1={specimen.bodySvgY}
              x2={specimen.minX + specimen.viewWidth}
              y2={specimen.bodySvgY}
              stroke="#3A3E47"
              strokeDasharray="10 10"
              strokeWidth={2}
            />
            <line
              x1={specimen.minX}
              y1={specimen.baselineSvgY}
              x2={specimen.minX + specimen.viewWidth}
              y2={specimen.baselineSvgY}
              stroke="#494F5C"
              strokeWidth={2.5}
            />
            {specimen.shaped.tokens.some((t) => t.hasArtwork) ? (
              <ShapedArabicTokensLayer
                shaped={specimen.shaped}
                glyphsById={specimen.glyphsById}
                fontMetrics={project.metrics}
                topFontY={specimen.topFontY}
                lineStartX={specimen.lineStartX}
                inkColor="#DCE0E8"
                anchoredMarkColor="#8CC63F"
                unanchoredMarkColor="#DCE0E8"
                mutedColor="#6E7582"
                uncoveredColor="#6E7582"
                fallbackFontScale={0.45}
                fallbackOpacity={1}
                showMarks={false}
              />
            ) : (
              <text
                x={specimen.minX + specimen.viewWidth / 2}
                y={specimen.baselineSvgY}
                textAnchor="middle"
                direction="rtl"
                fill="#8E95A2"
                fontSize={project.metrics.unitsPerEm * 0.48}
                fontFamily="Noto Naskh Arabic, serif"
              >
                {SPECIMEN_SAMPLE}
              </text>
            )}
          </svg>
        </div>
      </div>

      {/* Metrics & Coverage Breakdown */}
      <div className="p-4 space-y-3.5 border-b border-white/[0.07]">
        <div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1.5">
            <span className="text-ink-secondary font-sans">{tr('Completion', 'الإنجاز')}</span>
            <span className="flex items-center gap-2">
              <span className="text-ink-muted">
                {outlinedTotal}/{progress.total}
              </span>
              <span className="text-accent-soft font-semibold">
                {progress.total > 0 ? Math.round((outlinedTotal / progress.total) * 100) : 0}%
              </span>
            </span>
          </div>
          <div className="h-1.5 bg-surface-canvas border border-white/[0.07] rounded-none overflow-hidden">
            <div
              className="h-full bg-accent-primary rounded-none transition-all"
              style={{
                width: `${progress.total > 0 ? Math.round((outlinedTotal / progress.total) * 100) : 0}%`,
              }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
          <div className="flex justify-between">
            <dt className="text-ink-subtle">{tr('Ascender', 'الصاعد')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
              {project.metrics.ascender}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-subtle">{tr('Body', 'الجسم')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
              {project.metrics.arabicBodyHeight}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-subtle">{tr('Descender', 'الهابط')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
              {project.metrics.descender}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-subtle">{tr('Kerning', 'التقارب')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-ink-primary">
              {project.kerningPairs.length}
            </dd>
          </div>
        </dl>

        <div className="pt-2.5 border-t border-white/[0.06] text-[11px] space-y-1">
          <div className="text-ink-subtle">{tr('Script Coverage', 'التغطية')}</div>
          <div className="text-[11px] text-ink-secondary leading-relaxed">
            {formatCoverageSummary(project)}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="p-4 space-y-2">
        <button
          type="button"
          onClick={() => onOpenSnapshots(project)}
          className="w-full h-[30px] px-3 flex items-center justify-between text-[11px] studio-btn-elevated rounded-none cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <ClockCounterClockwise weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
            <span>{tr('Restore Points (Snapshots)', 'نقاط الاسترجاع')}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onExportArchive(project)}
          className="w-full h-[30px] px-3 flex items-center justify-between text-[11px] studio-btn rounded-none cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <DownloadSimple weight="regular" className="w-3.5 h-3.5 text-ink-secondary" />
            <span>{tr('Export .mft Archive', 'تصدير أرشيف .mft')}</span>
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onOpenRenameDialog(project)}
            className="h-[28px] px-2 flex items-center justify-center gap-1.5 text-[11px] studio-btn rounded-none cursor-pointer"
          >
            <PencilSimple weight="regular" className="w-3 h-3 text-ink-secondary" />
            <span>{tr('Rename', 'تسمية')}</span>
          </button>

          <button
            type="button"
            onClick={() => void onToggleArchive(project.id)}
            className="h-[28px] px-2 flex items-center justify-center gap-1.5 text-[11px] studio-btn rounded-none cursor-pointer"
          >
            <Archive weight="regular" className="w-3 h-3 text-ink-secondary" />
            <span>{project.archived ? tr('Restore', 'استعادة') : tr('Archive', 'أرشفة')}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

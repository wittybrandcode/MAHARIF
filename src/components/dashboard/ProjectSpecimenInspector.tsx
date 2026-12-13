import { useMemo } from 'react';
import {
  Archive,
  ClockCounterClockwise,
  DownloadSimple,
  FolderOpen,
  PencilSimple,
} from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap, resolveGlyphComposite } from '../../domain/componentResolver';
import { fontYToSvgY } from '../../domain/fontUnits';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import { computeProjectProgress } from '../../domain/projectFactory';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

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
        className="h-full bg-[#242830] flex items-center justify-center p-6 text-center text-xs text-[#8E95A2]"
      >
        {tr('Select a font project to inspect specimen & metrics.', 'اختر مشروع خط لمعاينة عينة النص والمقاييس.')}
      </aside>
    );
  }

  const progress = computeProjectProgress(project);
  const outlinedTotal =
    progress.counts.imported +
    progress.counts.needs_review +
    progress.counts.invalid +
    progress.counts.ready;

  return (
    <aside
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="dashboard-specimen-inspector"
      className="h-full bg-[#242830] flex flex-col overflow-y-auto text-xs select-none"
    >
      {/* Inspector Header */}
      <div className="px-3.5 py-3 border-b border-[#434853] bg-[#2A2E37] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#DCE0E8] truncate">
              {project.metadata.familyName}
            </div>
            <div className="text-[11px] font-mono text-[#8E95A2] tabular-nums">
              {project.metadata.styleName} · v{project.metadata.version} · {project.metrics.unitsPerEm} UPM
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenProject(project.id)}
            className="h-[26px] px-2.5 inline-flex items-center gap-1.5 text-[11px] studio-btn-primary rounded-none cursor-pointer shrink-0"
          >
            <FolderOpen weight="fill" className="w-3.5 h-3.5" />
            <span>{tr('Open', 'فتح')}</span>
          </button>
        </div>
      </div>

      {/* Live Specimen Well */}
      <div className="p-3 border-b border-[#434853] bg-[#1B1E24]">
        <div className="flex items-center justify-between text-[10px] font-mono text-[#8E95A2] mb-1.5">
          <span>{tr('LIVE SPECIMEN', 'معاينة حيّة')}</span>
          <span className="tabular-nums text-[#DCE0E8]">
            {outlinedTotal}/{progress.total} {tr('drawn', 'مرسوم')}
          </span>
        </div>
        <div
          dir="ltr"
          className="h-[92px] bg-[#14171C] border border-[#3A3E47] rounded-none flex items-center justify-center px-2 overflow-hidden"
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
              specimen.shaped.tokens.map((tok) => {
                if (tok.kind === 'whitespace') return null;
                const tokenX = specimen.lineStartX + tok.originX;
                if (tok.hasArtwork && tok.glyph) {
                  const own = resolvePreviewDisplayPathsForGlyph(tok.glyph);
                  return (
                    <g key={tok.id}>
                      {own.d && (
                        <g
                          transform={`translate(${tokenX + tok.glyph.metrics.offsetX}, ${specimen.topFontY - tok.glyph.metrics.offsetY}) scale(${tok.glyph.metrics.scaleX}, ${-tok.glyph.metrics.scaleY})`}
                        >
                          <path
                            d={own.d}
                            fill="#DCE0E8"
                            fillRule={own.fillRule}
                          />
                        </g>
                      )}
                      {resolveGlyphComposite(tok.glyph, specimen.glyphsById).layers.map((layer) => {
                        if (layer.cycleBlocked || layer.pathData.length === 0) return null;
                        const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
                        if (!resolved.d) return null;
                        return (
                          <g
                            key={layer.componentId}
                            transform={`translate(${tokenX}, ${specimen.topFontY}) scale(1, -1)`}
                          >
                            <path
                              d={resolved.d}
                              fill="#DCE0E8"
                              fillRule={resolved.fillRule}
                            />
                          </g>
                        );
                      })}
                    </g>
                  );
                }
                if (tok.glyph?.productionName === 'space') return null;
                return (
                  <text
                    key={tok.id}
                    x={tokenX + tok.advanceWidth / 2}
                    y={specimen.baselineSvgY}
                    textAnchor="middle"
                    fill="#6E7582"
                    fontSize={project.metrics.unitsPerEm * 0.45}
                    fontFamily="Noto Naskh Arabic, serif"
                  >
                    {tok.glyph?.referenceDisplay ?? tok.sourceText}
                  </text>
                );
              })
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
      <div className="p-3.5 space-y-3 border-b border-[#434853]">
        <div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1.5">
            <span className="text-[#B8BEC9]">{tr('Readiness', 'الجاهزية')}</span>
            <span className="text-[#8CC63F] font-semibold">{progress.percentReady}%</span>
          </div>
          <div className="h-1.5 bg-[#16181D] border border-[#3A3E47] rounded-none overflow-hidden">
            <div
              className="h-full bg-[#8CC63F] transition-all"
              style={{ width: `${progress.percentReady}%` }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <dt className="text-[#8E95A2]">{tr('Ascender', 'الصاعد')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-[#DCE0E8]">
              {project.metrics.ascender}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#8E95A2]">{tr('Body', 'الجسم')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-[#DCE0E8]">
              {project.metrics.arabicBodyHeight}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#8E95A2]">{tr('Descender', 'الهابط')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-[#DCE0E8]">
              {project.metrics.descender}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#8E95A2]">{tr('Kerning', 'التقارب')}</dt>
            <dd dir="ltr" className="font-mono tabular-nums text-[#DCE0E8]">
              {project.kerningPairs.length}
            </dd>
          </div>
        </dl>

        <div className="pt-2 border-t border-[#3A3E47] text-[11px] space-y-1.5">
          <div className="text-[#8E95A2]">{tr('Script Coverage', 'التغطية')}</div>
          <div className="flex flex-wrap gap-1">
            {formatCoverageSummary(project)
              .split(' · ')
              .filter(Boolean)
              .map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 bg-[#1B1E24] border border-[#3A3E47] rounded-none text-[10px] font-medium text-[#DCE0E8]"
                >
                  {tag}
                </span>
              ))}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="p-3.5 space-y-1.5">
        <button
          type="button"
          onClick={() => onOpenSnapshots(project)}
          className="w-full h-[29px] px-2.5 flex items-center justify-between text-[11px] studio-btn-elevated rounded-none cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <ClockCounterClockwise weight="fill" className="w-3.5 h-3.5 text-[#8CC63F]" />
            <span>{tr('Restore Points (Snapshots)', 'نقاط الاسترجاع')}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onExportArchive(project)}
          className="w-full h-[29px] px-2.5 flex items-center justify-between text-[11px] studio-btn rounded-none cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <DownloadSimple weight="fill" className="w-3.5 h-3.5 text-[#B8BEC9]" />
            <span>{tr('Export .mft Archive', 'تصدير أرشيف .mft')}</span>
          </span>
        </button>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onOpenRenameDialog(project)}
            className="h-[28px] px-2 flex items-center justify-center gap-1.5 text-[11px] studio-btn rounded-none cursor-pointer"
          >
            <PencilSimple weight="fill" className="w-3 h-3" />
            <span>{tr('Rename', 'تسمية')}</span>
          </button>

          <button
            type="button"
            onClick={() => void onToggleArchive(project.id)}
            className="h-[28px] px-2 flex items-center justify-center gap-1.5 text-[11px] studio-btn rounded-none cursor-pointer"
          >
            <Archive weight="fill" className="w-3 h-3" />
            <span>{project.archived ? tr('Restore', 'استعادة') : tr('Archive', 'أرشفة')}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

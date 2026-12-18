import { useEffect, useMemo, useRef } from 'react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap, resolveGlyphComposite } from '../../domain/componentResolver';
import { fontYToSvgY } from '../../domain/fontUnits';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';

export interface PreviewSvgGeometry {
  minX: number;
  viewWidth: number;
  viewHeight: number;
  topFontY: number;
  bottomFontY: number;
  lineStartX: number;
  baselineSvgY: number;
  ascenderSvgY: number;
  bodySvgY: number;
  descenderSvgY: number;
  topMarkTopSvgY: number;
  topMarkBottomSvgY: number;
  bottomMarkTopSvgY: number;
  bottomMarkBottomSvgY: number;
}

interface PreviewVectorCanvasProps {
  project: FontProject;
  shaped: ArabicShapingPreviewResult;
  svgGeometry: PreviewSvgGeometry;
  zoomHeightPx: number;
  showMetricGuides: boolean;
  showAdvanceBoxes: boolean;
  onOpenGlyph: (glyphId: string) => void;
}

export function PreviewVectorCanvas({
  project,
  shaped,
  svgGeometry,
  zoomHeightPx,
  showMetricGuides,
  showAdvanceBoxes,
  onOpenGlyph,
}: PreviewVectorCanvasProps) {
  const { tr } = useUiLocale();
  const m = project.metrics;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
  }, [shaped.tokens.length, shaped.totalAdvanceWidth, zoomHeightPx]);

  return (
    <section className="w-full min-w-0 bg-[#0F1115] border border-white/[0.07] rounded-[8px] overflow-hidden">
      <div className="px-4 py-2 border-b border-white/[0.06] bg-[#181C24] flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-[#7C8596]">
        <div className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-mono text-[#DCE0E8]">
            {project.metadata.familyName} {project.metadata.styleName} · {m.unitsPerEm} UPM
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span
            data-testid="preview-vector-engine-badge"
            className="text-[#8E95A2]"
          >
            {tr('JS Preview Engine', 'محرك المعاينة السريع (JS)')}
          </span>
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[#DCE0E8]">
            <span className="font-mono">{shaped.stats.artworkImportedOrReady}</span> {tr('outlined', 'مرسوم')}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <span className="font-mono">{shaped.stats.missingArtwork}</span> {tr('empty', 'فارغ')}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <span className="font-mono">{shaped.stats.ligaturesFormed}</span> {tr('lig', 'رباط')}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <span className="font-mono">{shaped.stats.marksAnchored}/{shaped.stats.marksAttached}</span> {tr('marks', 'تشكيل')}
          </span>
        </span>
      </div>

      <div ref={scrollContainerRef} dir="rtl" className="overflow-x-auto px-5 py-5">
        <svg
          data-testid="text-preview-svg-canvas"
          direction="ltr"
          viewBox={`${svgGeometry.minX} 0 ${svgGeometry.viewWidth} ${svgGeometry.viewHeight}`}
          style={{
            height: `${zoomHeightPx}px`,
            width: `${Math.max(100, Math.round((svgGeometry.viewWidth / Math.max(1, svgGeometry.viewHeight)) * zoomHeightPx))}px`,
            minWidth: '100%',
          }}
          className="block mx-auto"
          role="img"
          aria-label={tr('Shaped Arabic vector specimen preview', 'معاينة العينة المتجهية العربية المشكّلة')}
        >
          {showMetricGuides && (
            <g pointerEvents="none">
              <rect
                x={svgGeometry.minX}
                y={Math.min(svgGeometry.topMarkTopSvgY, svgGeometry.topMarkBottomSvgY)}
                width={svgGeometry.viewWidth}
                height={Math.abs(svgGeometry.topMarkBottomSvgY - svgGeometry.topMarkTopSvgY)}
                fill="rgba(255, 255, 255, 0.025)"
              />
              <rect
                x={svgGeometry.minX}
                y={Math.min(svgGeometry.bottomMarkTopSvgY, svgGeometry.bottomMarkBottomSvgY)}
                width={svgGeometry.viewWidth}
                height={Math.abs(svgGeometry.bottomMarkBottomSvgY - svgGeometry.bottomMarkTopSvgY)}
                fill="rgba(255, 255, 255, 0.025)"
              />
              <line
                x1={svgGeometry.minX}
                y1={svgGeometry.ascenderSvgY}
                x2={svgGeometry.minX + svgGeometry.viewWidth}
                y2={svgGeometry.ascenderSvgY}
                stroke="rgba(255, 255, 255, 0.14)"
                strokeWidth={2.5}
              />
              <line
                x1={svgGeometry.minX}
                y1={svgGeometry.bodySvgY}
                x2={svgGeometry.minX + svgGeometry.viewWidth}
                y2={svgGeometry.bodySvgY}
                stroke="rgba(140, 198, 63, 0.24)"
                strokeDasharray="12 10"
                strokeWidth={2}
              />
              <line
                x1={svgGeometry.minX}
                y1={svgGeometry.baselineSvgY}
                x2={svgGeometry.minX + svgGeometry.viewWidth}
                y2={svgGeometry.baselineSvgY}
                stroke="rgba(255, 255, 255, 0.42)"
                strokeWidth={2.5}
              />
              <line
                x1={svgGeometry.minX}
                y1={svgGeometry.descenderSvgY}
                x2={svgGeometry.minX + svgGeometry.viewWidth}
                y2={svgGeometry.descenderSvgY}
                stroke="rgba(255, 255, 255, 0.14)"
                strokeWidth={2.5}
              />
            </g>
          )}

          {shaped.tokens.map((tok) => {
            if (tok.kind === 'whitespace') return null;
            const tokenX = svgGeometry.lineStartX + tok.originX;
            const isSpace = tok.glyph?.productionName === 'space';

            return (
              <g
                key={tok.id}
                data-testid={`preview-svg-token-${tok.expectedProductionName}`}
                data-origin-x={tok.originX}
                data-kern-to-next={tok.kernToNext}
                onClick={() => {
                  if (tok.glyph) onOpenGlyph(tok.glyph.id);
                }}
                className={tok.glyph ? 'cursor-pointer' : undefined}
              >
                {showAdvanceBoxes && (
                  <g>
                    <rect
                      x={tokenX}
                      y={svgGeometry.ascenderSvgY}
                      width={tok.advanceWidth}
                      height={Math.max(40, svgGeometry.descenderSvgY - svgGeometry.ascenderSvgY)}
                      fill={
                        tok.hasArtwork || isSpace
                          ? 'rgba(255, 255, 255, 0.015)'
                          : 'rgba(255, 255, 255, 0.02)'
                      }
                      stroke={
                        tok.kind === 'uncovered'
                          ? 'rgba(239, 68, 68, 0.65)'
                          : tok.hasArtwork || isSpace
                            ? 'rgba(255, 255, 255, 0.13)'
                            : 'rgba(255, 255, 255, 0.08)'
                      }
                      strokeDasharray={tok.hasArtwork || isSpace ? undefined : '14 10'}
                      strokeWidth={2}
                    />
                    <text
                      x={tokenX + tok.advanceWidth / 2}
                      y={svgGeometry.descenderSvgY + 48}
                      textAnchor="middle"
                      fill={tok.hasArtwork ? '#9FA7B5' : '#6D7482'}
                      fontSize={32}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {tok.expectedProductionName}
                    </text>
                  </g>
                )}

                {tok.hasArtwork && tok.glyph ? (
                  <g>
                    {(() => {
                      const own = resolvePreviewDisplayPathsForGlyph(tok.glyph);
                      if (!own.d) return null;
                      return (
                        <g
                          transform={`translate(${tokenX + tok.glyph.metrics.offsetX}, ${svgGeometry.topFontY - tok.glyph.metrics.offsetY}) scale(${tok.glyph.metrics.scaleX}, ${-tok.glyph.metrics.scaleY})`}
                        >
                          <path
                            d={own.d}
                            fill="#F3F5F8"
                            fillRule={own.fillRule}
                          />
                        </g>
                      );
                    })()}
                    {resolveGlyphComposite(tok.glyph, glyphsById).layers.map((layer) => {
                      if (layer.cycleBlocked || layer.pathData.length === 0) return null;
                      const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
                      if (!resolved.d) return null;
                      return (
                        <g
                          key={layer.componentId}
                          transform={`translate(${tokenX}, ${svgGeometry.topFontY}) scale(1, -1)`}
                        >
                          <path
                            d={resolved.d}
                            fill="#F3F5F8"
                            fillRule={resolved.fillRule}
                          />
                        </g>
                      );
                    })}
                  </g>
                ) : !isSpace ? (
                  <text
                    x={tokenX + tok.advanceWidth / 2}
                    y={svgGeometry.baselineSvgY}
                    textAnchor="middle"
                    fill={tok.kind === 'uncovered' ? '#F87171' : '#6D7482'}
                    fillOpacity={0.65}
                    fontSize={m.unitsPerEm * 0.48}
                    fontFamily="Noto Naskh Arabic, serif"
                  >
                    {tok.glyph?.referenceDisplay ?? tok.sourceText}
                  </text>
                ) : null}

                {tok.attachedMarks.map((mark, markIdx) => {
                  const fallbackY =
                    mark.glyph?.productionName.includes('kasra')
                      ? m.bottomMarkZoneTop
                      : m.topMarkZoneBottom + markIdx * 90;

                  if (mark.hasArtwork && mark.glyph) {
                    const dx = mark.attachmentPreview
                      ? mark.attachmentPreview.deltaX
                      : Math.round(tok.advanceWidth / 2);
                    const dy = mark.attachmentPreview
                      ? mark.attachmentPreview.deltaY
                      : fallbackY;
                    const markFill = mark.anchored ? '#8CC63F' : '#E6C47A';

                    return (
                      <g key={`${tok.id}_m_${markIdx}`}>
                        {(() => {
                          const ownMark = resolvePreviewDisplayPathsForGlyph(mark.glyph);
                          if (!ownMark.d) return null;
                          return (
                            <g
                              transform={`translate(${tokenX + mark.glyph.metrics.offsetX + dx}, ${svgGeometry.topFontY - (mark.glyph.metrics.offsetY + dy)}) scale(${mark.glyph.metrics.scaleX}, ${-mark.glyph.metrics.scaleY})`}
                            >
                              <path
                                d={ownMark.d}
                                fill={markFill}
                                fillRule={ownMark.fillRule}
                              />
                            </g>
                          );
                        })()}
                        {resolveGlyphComposite(mark.glyph, glyphsById).layers.map((layer) => {
                          if (layer.cycleBlocked || layer.pathData.length === 0) return null;
                          const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
                          if (!resolved.d) return null;
                          return (
                            <g
                              key={layer.componentId}
                              transform={`translate(${tokenX + dx}, ${svgGeometry.topFontY - dy}) scale(1, -1)`}
                            >
                              <path
                                d={resolved.d}
                                fill={markFill}
                                fillRule={resolved.fillRule}
                              />
                            </g>
                          );
                        })}
                      </g>
                    );
                  }

                  const markScreenX = mark.attachmentPreview
                    ? tokenX + mark.attachmentPreview.baseAnchor.x
                    : tokenX + tok.advanceWidth / 2;
                  const markScreenY = fontYToSvgY(
                    mark.attachmentPreview ? mark.attachmentPreview.baseAnchor.y : fallbackY,
                    svgGeometry.topFontY,
                  );

                  return (
                    <text
                      key={`${tok.id}_m_${markIdx}`}
                      x={markScreenX}
                      y={markScreenY}
                      textAnchor="middle"
                      fill={mark.anchored ? '#8CC63F' : '#8E95A2'}
                      fillOpacity={0.8}
                      fontSize={m.unitsPerEm * 0.36}
                      fontFamily="Noto Naskh Arabic, serif"
                    >
                      {mark.char}
                    </text>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

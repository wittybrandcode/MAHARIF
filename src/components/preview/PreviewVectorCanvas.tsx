import { useEffect, useMemo, useRef } from 'react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import type { FontProject } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ShapedArabicTokensLayer } from './primitives';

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
    <section className="w-full min-w-0 bg-surface-canvas border border-white/[0.07] rounded-none overflow-hidden">
      <div className="px-4 py-2 border-b border-white/[0.06] bg-surface-well flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-ink-subtle">
        <div className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="font-mono text-ink-primary">
            {project.metadata.familyName} {project.metadata.styleName} · {m.unitsPerEm} UPM
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span
            data-testid="preview-vector-engine-badge"
            className="text-ink-muted"
          >
            {tr('JS Preview Engine', 'محرك المعاينة السريع (JS)')}
          </span>
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-ink-primary">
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

          <ShapedArabicTokensLayer
            shaped={shaped}
            glyphsById={glyphsById}
            fontMetrics={m}
            topFontY={svgGeometry.topFontY}
            lineStartX={svgGeometry.lineStartX}
            inkColor="#F3F5F8"
            anchoredMarkColor="#8CC63F"
            unanchoredMarkColor="#E6C47A"
            mutedColor="#6D7482"
            uncoveredColor="#F87171"
            fallbackFontScale={0.48}
            fallbackOpacity={0.65}
            showAdvanceBoxes={showAdvanceBoxes}
            ascenderSvgY={svgGeometry.ascenderSvgY}
            descenderSvgY={svgGeometry.descenderSvgY}
            showFallbackMarks
            tokenTestIdPrefix="preview-svg-token-"
            onOpenGlyph={onOpenGlyph}
          />
        </svg>
      </div>
    </section>
  );
}

import { fontYToSvgY } from '../../domain/fontUnits';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import { resolveGlyphComposite } from '../../domain/componentResolver';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import type { FontMetrics, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

export interface ContextSvgGeometry {
  minX: number;
  viewWidth: number;
  viewHeight: number;
  topFontY: number;
  lineStartX: number;
  baselineSvgY: number;
  bodySvgY: number;
}

interface KerningContextStripProps {
  metrics: FontMetrics;
  glyphsById: ReadonlyMap<string, GlyphDefinition>;
  rightName: string;
  leftName: string;
  contextWord: string;
  contextShaped: ArabicShapingPreviewResult;
  contextSvgGeometry: ContextSvgGeometry;
  onSetContextWord: (word: string) => void;
}

export function KerningContextStrip({
  metrics: m,
  glyphsById,
  rightName,
  leftName,
  contextWord,
  contextShaped,
  contextSvgGeometry,
  onSetContextWord,
}: KerningContextStripProps) {
  const { tr } = useUiLocale();

  const hasAnyArtwork = contextShaped.tokens.some((t) => t.hasArtwork);

  return (
    <div className="h-full bg-[#1A1E26] flex flex-col overflow-hidden">
      <div className="h-[34px] shrink-0 px-3.5 border-b border-white/[0.07] bg-[#181C24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A8B0BE]">{tr('Context', 'سياق')}</span>
          <span dir="ltr" className="text-[11px] font-mono tabular-nums text-[#7D8594]">
            {contextShaped.totalAdvanceWidth}u
          </span>
        </div>
        <input
          type="text"
          dir="rtl"
          data-testid="kerning-context-input"
          aria-label={tr('Arabic kerning context test word', 'كلمة اختبار سياق التقارب العربي')}
          value={contextWord}
          onChange={(e) => onSetContextWord(e.target.value)}
          className={`w-48 h-[24px] px-2.5 py-0.5 text-xs font-arabic-specimen text-right ${STUDIO_TEXT_INPUT_BASE}`}
        />
      </div>

      <div dir="ltr" className="flex-1 min-h-[58px] bg-[#0F1115] px-3 py-1 flex items-center justify-center overflow-x-auto">
        <svg
          data-testid="kerning-context-svg"
          viewBox={`${contextSvgGeometry.minX} 0 ${contextSvgGeometry.viewWidth} ${contextSvgGeometry.viewHeight}`}
          className="w-full h-full max-w-[820px]"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={tr('Live Arabic kerning word context', 'معاينة حية لكلمة سياق التقارب العربي')}
        >
          <line
            x1={contextSvgGeometry.minX}
            y1={contextSvgGeometry.bodySvgY}
            x2={contextSvgGeometry.minX + contextSvgGeometry.viewWidth}
            y2={contextSvgGeometry.bodySvgY}
            stroke="#4A6B29"
            strokeDasharray="10 10"
            strokeWidth={2}
          />
          <line
            x1={contextSvgGeometry.minX}
            y1={contextSvgGeometry.baselineSvgY}
            x2={contextSvgGeometry.minX + contextSvgGeometry.viewWidth}
            y2={contextSvgGeometry.baselineSvgY}
            stroke="#434853"
            strokeWidth={2.5}
          />
          {hasAnyArtwork ? (
            contextShaped.tokens.map((tok) => {
              if (tok.kind === 'whitespace') return null;
              const tokenX = contextSvgGeometry.lineStartX + tok.originX;
              const isHighlighted =
                tok.expectedProductionName === rightName ||
                tok.expectedProductionName === leftName;
              return (
                <g key={tok.id} data-kern-to-next={tok.kernToNext}>
                  <rect
                    x={tokenX}
                    y={fontYToSvgY(m.ascender, contextSvgGeometry.topFontY)}
                    width={tok.advanceWidth}
                    height={Math.max(
                      40,
                      fontYToSvgY(m.descender, contextSvgGeometry.topFontY) -
                        fontYToSvgY(m.ascender, contextSvgGeometry.topFontY),
                    )}
                    fill={isHighlighted ? 'rgba(140, 198, 63, 0.08)' : 'transparent'}
                    stroke={isHighlighted ? '#8CC63F' : '#3A3E47'}
                    strokeDasharray={isHighlighted ? undefined : '8 6'}
                    strokeWidth={isHighlighted ? 2.5 : 1.5}
                  />
                  {tok.hasArtwork && tok.glyph ? (
                    <g>
                      {(() => {
                        const own = resolvePreviewDisplayPathsForGlyph(tok.glyph);
                        if (!own.d) return null;
                        return (
                          <g
                            transform={`translate(${tokenX + tok.glyph.metrics.offsetX}, ${contextSvgGeometry.topFontY - tok.glyph.metrics.offsetY}) scale(${tok.glyph.metrics.scaleX}, ${-tok.glyph.metrics.scaleY})`}
                          >
                            <path
                              d={own.d}
                              fill={isHighlighted ? '#FFFFFF' : '#B8BEC9'}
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
                            transform={`translate(${tokenX}, ${contextSvgGeometry.topFontY}) scale(1, -1)`}
                          >
                            <path
                              d={resolved.d}
                              fill={isHighlighted ? '#FFFFFF' : '#B8BEC9'}
                              fillRule={resolved.fillRule}
                            />
                          </g>
                        );
                      })}
                    </g>
                  ) : (
                    <text
                      x={tokenX + tok.advanceWidth / 2}
                      y={contextSvgGeometry.baselineSvgY}
                      textAnchor="middle"
                      fill={isHighlighted ? '#8CC63F' : '#8E95A2'}
                      fillOpacity={0.85}
                      fontSize={m.unitsPerEm * 0.48}
                      fontFamily="Noto Naskh Arabic, serif"
                    >
                      {tok.glyph?.referenceDisplay ?? tok.sourceText}
                    </text>
                  )}
                </g>
              );
            })
          ) : (
            <text
              x={contextSvgGeometry.minX + contextSvgGeometry.viewWidth / 2}
              y={contextSvgGeometry.baselineSvgY}
              textAnchor="middle"
              direction="rtl"
              fill="#B8BEC9"
              fillOpacity={0.85}
              fontSize={m.unitsPerEm * 0.52}
              fontFamily="Noto Naskh Arabic, serif"
            >
              {contextWord}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}

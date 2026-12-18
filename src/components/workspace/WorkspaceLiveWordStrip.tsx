import { useMemo, useState } from 'react';
import { CaretDown, CaretUp, Selection, Sparkle } from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap, resolveGlyphComposite } from '../../domain/componentResolver';
import { fontYToSvgY } from '../../domain/fontUnits';
import { suggestContextWordForGlyph } from '../../domain/pathGeometry';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

interface WorkspaceLiveWordStripProps {
  project: FontProject;
  glyph: GlyphDefinition;
  onSelectGlyph: (glyphId: string) => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const QUICK_TEST_WORDS = ['بسم', 'سلام', 'لا', 'بِسْمِ'];

export function WorkspaceLiveWordStrip({
  project,
  glyph,
  onSelectGlyph,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
}: WorkspaceLiveWordStripProps) {
  const { locale, tr } = useUiLocale();
  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const collapsed = controlledCollapsed ?? uncontrolledCollapsed;
  const toggleCollapsed = () => {
    if (onToggleCollapsed) {
      onToggleCollapsed();
    } else {
      setUncontrolledCollapsed((prev) => !prev);
    }
  };
  const [mode, setMode] = useState<'auto' | 'custom'>('auto');
  const [customText, setCustomText] = useState('');
  const [showBoxes, setShowBoxes] = useState(true);

  const autoWord = useMemo(() => suggestContextWordForGlyph(glyph), [glyph]);
  const effectiveText = mode === 'auto' ? autoWord : customText;

  const effectiveProject = useMemo(() => {
    const existing = project.glyphs.find((g) => g.id === glyph.id);
    if (!existing || existing === glyph) return project;
    return {
      ...project,
      glyphs: project.glyphs.map((g) => (g.id === glyph.id ? glyph : g)),
    };
  }, [glyph, project]);

  const shaped = useMemo(
    () => shapeArabicTextForPreview(effectiveText, effectiveProject),
    [effectiveProject, effectiveText],
  );

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(effectiveProject.glyphs),
    [effectiveProject.glyphs],
  );

  const m = project.metrics;

  const svgGeometry = useMemo(() => {
    const padX = Math.max(140, Math.round(m.unitsPerEm * 0.14));
    const topFontY = Math.max(m.ascender, m.topMarkZoneTop) + m.unitsPerEm * 0.12;
    const bottomFontY = Math.min(m.descender, m.bottomMarkZoneBottom) - m.unitsPerEm * 0.12;
    const viewHeight = Math.max(320, topFontY - bottomFontY);
    const contentW = Math.max(m.unitsPerEm * 2.2, shaped.totalAdvanceWidth);
    const minX = -padX;
    const viewWidth = contentW + padX * 2;
    const lineStartX = Math.max(0, (contentW - shaped.totalAdvanceWidth) / 2);

    return {
      minX,
      viewWidth,
      viewHeight,
      topFontY,
      lineStartX,
      baselineSvgY: fontYToSvgY(m.baseline, topFontY),
      bodySvgY: fontYToSvgY(m.arabicBodyHeight, topFontY),
      ascenderSvgY: fontYToSvgY(m.ascender, topFontY),
      descenderSvgY: fontYToSvgY(m.descender, topFontY),
    };
  }, [m, shaped.totalAdvanceWidth]);

  return (
    <section
      data-testid="workspace-live-word-strip"
      aria-label={tr('Live Arabic word strip', 'شريط الكلمة الحية')}
      className={`border-t border-white/[0.07] bg-[#181C24] select-none flex flex-col ${
        collapsed ? 'shrink-0' : 'flex-1 min-h-0'
      }`}
    >
      {/* Strip Header / Toolbar */}
      <div
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="h-8 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-white/[0.06]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-testid="live-word-strip-toggle"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium studio-btn rounded-[5px] cursor-pointer whitespace-nowrap"
          >
            {collapsed ? (
              <CaretUp weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            ) : (
              <CaretDown weight="bold" className="w-3 h-3 text-[#8E95A2]" />
            )}
            <span>{tr('Live Word Strip', 'شريط الكلمة الحية')}</span>
          </button>

          {collapsed ? (
            <span
              dir="rtl"
              className="text-xs font-arabic-specimen text-[#B8BEC9] truncate max-w-[180px]"
            >
              {effectiveText}
            </span>
          ) : (
            <div className="flex items-center gap-1.5">
              <StudioTooltip
                label={tr(
                  "Auto-pick Arabic word matching this slot's positional form",
                  'اختيار كلمة عربية تلقائياً تطابق موضع الحرف',
                )}
                side="top"
              >
                <button
                  type="button"
                  data-testid="live-word-strip-auto"
                  onClick={() => setMode('auto')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-[5px] cursor-pointer transition-colors border ${
                    mode === 'auto'
                      ? 'bg-white/[0.10] border-white/[0.15] text-[#F5F7FA]'
                      : 'studio-btn'
                  }`}
                >
                  <Sparkle weight="fill" className={`w-2.5 h-2.5 ${mode === 'auto' ? 'text-[#8CC63F]' : 'text-[#8E95A2]'}`} />
                  <span>{tr('Auto', 'تلقائي')}</span>
                </button>
              </StudioTooltip>

              <div className="hidden xl:flex items-center gap-1">
                {QUICK_TEST_WORDS.map((word) => (
                  <button
                    key={word}
                    type="button"
                    dir="rtl"
                    onClick={() => {
                      setMode('custom');
                      setCustomText(word);
                    }}
                    className={`px-2 py-0.5 text-[11px] font-arabic-specimen rounded-[5px] cursor-pointer transition-colors border ${
                      mode === 'custom' && customText === word
                        ? 'bg-white/[0.10] border-white/[0.15] text-[#F5F7FA]'
                        : 'studio-chip'
                    }`}
                  >
                    {word}
                  </button>
                ))}
              </div>

              <input
                type="text"
                dir="rtl"
                data-testid="live-word-strip-input"
                aria-label={tr('Live Arabic word strip test input', 'حقل اختبار الكلمة الحية')}
                value={effectiveText}
                onChange={(e) => {
                  setMode('custom');
                  setCustomText(e.target.value);
                }}
                placeholder="اكتب كلمة عربية…"
                className={`w-40 px-2 py-0.5 text-xs font-arabic-specimen text-right ${STUDIO_TEXT_INPUT_BASE}`}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            dir="ltr"
            data-testid="live-word-strip-metrics"
            className="text-[10px] font-mono tabular-nums text-[#8E95A2]"
          >
            AW {glyph.metrics.advanceWidth}u · LSB {glyph.metrics.leftSideBearing} · RSB{' '}
            {glyph.metrics.rightSideBearing}
          </span>

          {!collapsed && (
            <StudioTooltip
              label={tr('Toggle glyph advance boxes', 'إظهار/إخفاء مربعات العرض (Advance)')}
              side="top"
            >
              <button
                type="button"
                aria-label={tr(
                  'Toggle advance boxes in word strip',
                  'إظهار/إخفاء مربعات العرض في الشريط',
                )}
                aria-pressed={showBoxes}
                onClick={() => setShowBoxes((prev) => !prev)}
                className={`p-1 rounded-[5px] cursor-pointer transition-colors border ${
                  showBoxes
                    ? 'bg-white/[0.10] border-white/[0.15] text-[#F5F7FA]'
                    : 'studio-btn'
                }`}
              >
                <Selection weight="fill" className="w-3 h-3" />
              </button>
            </StudioTooltip>
          )}
        </div>
      </div>

      {/* Live SVG Specimen Strip */}
      {!collapsed && (
        <div
          dir="ltr"
          className="flex-1 min-h-[56px] bg-[#0F1115] overflow-x-auto overflow-y-hidden flex items-center justify-center px-3"
        >
          <svg
            data-testid="live-word-strip-svg"
            viewBox={`${svgGeometry.minX} 0 ${svgGeometry.viewWidth} ${svgGeometry.viewHeight}`}
            className="w-full h-full max-w-[900px]"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={tr('Live Arabic word context preview', 'معاينة سياق الكلمة العربية')}
          >
            {/* Reference metric guides */}
            <line
              x1={svgGeometry.minX}
              y1={svgGeometry.bodySvgY}
              x2={svgGeometry.minX + svgGeometry.viewWidth}
              y2={svgGeometry.bodySvgY}
              stroke="rgba(255, 255, 255, 0.11)"
              strokeDasharray="10 10"
              strokeWidth={2}
            />
            <line
              x1={svgGeometry.minX}
              y1={svgGeometry.baselineSvgY}
              x2={svgGeometry.minX + svgGeometry.viewWidth}
              y2={svgGeometry.baselineSvgY}
              stroke="rgba(255, 255, 255, 0.24)"
              strokeWidth={2.5}
            />

            {shaped.tokens.map((tok) => {
              if (tok.kind === 'whitespace') return null;
              const tokenX = svgGeometry.lineStartX + tok.originX;
              const isActive = tok.glyph?.id === glyph.id;
              const isSpace = tok.glyph?.productionName === 'space';

              return (
                <g
                  key={tok.id}
                  data-testid={isActive ? 'live-word-strip-active-token' : undefined}
                  data-advance-width={tok.advanceWidth}
                  onClick={() => {
                    if (tok.glyph && !isActive) {
                      onSelectGlyph(tok.glyph.id);
                    }
                  }}
                  className={tok.glyph && !isActive ? 'cursor-pointer' : undefined}
                >
                  {showBoxes && (
                    <rect
                      x={tokenX}
                      y={svgGeometry.ascenderSvgY}
                      width={tok.advanceWidth}
                      height={Math.max(40, svgGeometry.descenderSvgY - svgGeometry.ascenderSvgY)}
                      fill={isActive ? 'rgba(140, 198, 63, 0.08)' : 'transparent'}
                      stroke={isActive ? 'rgba(140, 198, 63, 0.72)' : 'rgba(255, 255, 255, 0.12)'}
                      strokeDasharray={isActive ? undefined : '10 8'}
                      strokeWidth={isActive ? 2.5 : 2}
                    />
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
                              fill={isActive ? '#FFFFFF' : '#B8BEC9'}
                              fillRule={own.fillRule}
                            />
                          </g>
                        );
                      })()}
                      {resolveGlyphComposite(tok.glyph, glyphsById).layers.map((layer) => {
                        if (layer.cycleBlocked || !layer.visible || layer.pathData.length === 0) {
                          return null;
                        }
                        const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
                        if (!resolved.d) return null;
                        return (
                          <g
                            key={layer.componentId}
                            transform={`translate(${tokenX}, ${svgGeometry.topFontY}) scale(1, -1)`}
                          >
                            <path
                              d={resolved.d}
                              fill={isActive ? '#FFFFFF' : '#B8BEC9'}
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
                      fill={isActive ? '#8CC63F' : '#6E7582'}
                      fillOpacity={0.8}
                      fontSize={m.unitsPerEm * 0.48}
                      fontFamily="Noto Naskh Arabic, serif"
                    >
                      {tok.glyph?.referenceDisplay ?? tok.sourceText}
                    </text>
                  ) : null}

                  {/* Active entry/exit cursive anchors preview */}
                  {isActive &&
                    tok.glyph?.anchors
                      .filter((a) => a.anchorClass === 'entry' || a.anchorClass === 'exit')
                      .map((anc) => (
                        <circle
                          key={anc.id}
                          cx={tokenX + anc.x}
                          cy={fontYToSvgY(anc.y, svgGeometry.topFontY)}
                          r={14}
                          fill="#8CC63F"
                        />
                      ))}

                  {/* Attached marks */}
                  {tok.attachedMarks.map((mark, markIdx) => {
                    const fallbackY = mark.glyph?.productionName.includes('kasra')
                      ? m.bottomMarkZoneTop
                      : m.topMarkZoneBottom + markIdx * 90;

                    if (mark.hasArtwork && mark.glyph) {
                      const dx = mark.attachmentPreview
                        ? mark.attachmentPreview.deltaX
                        : Math.round(tok.advanceWidth / 2);
                      const dy = mark.attachmentPreview
                        ? mark.attachmentPreview.deltaY
                        : fallbackY;
                      const markFill = mark.anchored ? '#8CC63F' : '#B8BEC9';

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
                            if (layer.cycleBlocked || !layer.visible || layer.pathData.length === 0) {
                              return null;
                            }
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

                    const markX = mark.attachmentPreview
                      ? tokenX + mark.attachmentPreview.baseAnchor.x
                      : tokenX + tok.advanceWidth / 2;
                    const markY = fontYToSvgY(
                      mark.attachmentPreview ? mark.attachmentPreview.baseAnchor.y : fallbackY,
                      svgGeometry.topFontY,
                    );

                    return (
                      <text
                        key={`${tok.id}_m_${markIdx}`}
                        x={markX}
                        y={markY}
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
      )}
    </section>
  );
}

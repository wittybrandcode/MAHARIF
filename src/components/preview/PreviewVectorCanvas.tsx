import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type {
  ArabicShapingPreviewResult,
  ShapedPreviewToken,
} from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import { resolveAlternateChoicesForGlyph } from '../../domain/stylisticAlternates';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { PreviewAlternatePopover } from './PreviewAlternatePopover';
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
  onSelectTokenAlternate?: (tokenIndex: number, glyph: GlyphDefinition, isBase: boolean) => void;
  onOpenGlyph: (glyphId: string) => void;
}

interface OpenAlternatePopoverState {
  tokenIndex: number;
  anchorCenterX: number;
  anchorTopY: number;
  anchorBottomY: number;
}

export function PreviewVectorCanvas({
  project,
  shaped,
  svgGeometry,
  zoomHeightPx,
  showMetricGuides,
  showAdvanceBoxes,
  onSelectTokenAlternate,
  onOpenGlyph,
}: PreviewVectorCanvasProps) {
  const { tr } = useUiLocale();
  const m = project.metrics;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [popoverState, setPopoverState] = useState<OpenAlternatePopoverState | null>(null);

  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const alternateChoicesByBaseId = useMemo(() => {
    const cache = new Map<string, { baseGlyph: GlyphDefinition; alternates: GlyphDefinition[] }>();
    for (const tok of shaped.tokens) {
      const refGlyph = tok.baseGlyph ?? tok.glyph;
      if (!refGlyph) continue;
      if (cache.has(refGlyph.id)) continue;
      const resolved = resolveAlternateChoicesForGlyph(project, refGlyph);
      if (resolved.baseGlyph && resolved.alternates.length > 0) {
        cache.set(refGlyph.id, {
          baseGlyph: resolved.baseGlyph,
          alternates: resolved.alternates,
        });
      }
    }
    return cache;
  }, [project, shaped.tokens]);

  const tokenHasAlternates = useCallback(
    (tok: ShapedPreviewToken) => {
      const refGlyph = tok.baseGlyph ?? tok.glyph;
      return Boolean(refGlyph && alternateChoicesByBaseId.has(refGlyph.id));
    },
    [alternateChoicesByBaseId],
  );

  const tokensWithAlternatesCount = useMemo(
    () => shaped.tokens.filter((tok) => tokenHasAlternates(tok)).length,
    [shaped.tokens, tokenHasAlternates],
  );

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
  }, [shaped.tokens.length, shaped.totalAdvanceWidth, zoomHeightPx]);

  useEffect(() => {
    if (popoverState === null) return;
    const stillExists = shaped.tokens.some(
      (tok) => tok.tokenIndex === popoverState.tokenIndex && tokenHasAlternates(tok),
    );
    if (!stillExists) {
      setPopoverState(null);
    }
  }, [popoverState, shaped.tokens, tokenHasAlternates]);

  const handleSelectToken = useCallback(
    (tok: ShapedPreviewToken, event: MouseEvent<SVGGElement>) => {
      if (!onSelectTokenAlternate) {
        if (tok.glyph) onOpenGlyph(tok.glyph.id);
        return;
      }
      if (popoverState?.tokenIndex === tok.tokenIndex) {
        setPopoverState(null);
        return;
      }
      const tokenRect = event.currentTarget.getBoundingClientRect();
      setPopoverState({
        tokenIndex: tok.tokenIndex,
        anchorCenterX: tokenRect.left + tokenRect.width / 2,
        anchorTopY: tokenRect.top,
        anchorBottomY: tokenRect.bottom,
      });
    },
    [onOpenGlyph, onSelectTokenAlternate, popoverState?.tokenIndex],
  );

  const activePopoverToken = useMemo(() => {
    if (!popoverState) return null;
    return shaped.tokens.find((tok) => tok.tokenIndex === popoverState.tokenIndex) ?? null;
  }, [popoverState, shaped.tokens]);

  const activePopoverChoices = useMemo(() => {
    if (!activePopoverToken) return null;
    const refGlyph = activePopoverToken.baseGlyph ?? activePopoverToken.glyph;
    if (!refGlyph) return null;
    return alternateChoicesByBaseId.get(refGlyph.id) ?? null;
  }, [activePopoverToken, alternateChoicesByBaseId]);

  return (
    <div className="relative w-full min-w-0">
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
            {tokensWithAlternatesCount > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span className="text-accent-soft">
                  {tr(
                    `Click green-underlined letters for alternates (${tokensWithAlternatesCount})`,
                    `انقر على الحروف المخططة بالأخضر للتبديل بين بدائلها (${tokensWithAlternatesCount})`,
                  )}
                </span>
              </>
            )}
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
              tokenHasAlternates={tokenHasAlternates}
              activePopoverTokenIndex={popoverState?.tokenIndex ?? null}
              onSelectToken={handleSelectToken}
              onOpenGlyph={onOpenGlyph}
            />
          </svg>
        </div>
      </section>

      {popoverState && activePopoverToken && activePopoverToken.glyph && activePopoverChoices && (
        <PreviewAlternatePopover
          project={project}
          glyphsById={glyphsById}
          baseGlyph={activePopoverChoices.baseGlyph}
          activeGlyph={activePopoverToken.glyph}
          alternates={activePopoverChoices.alternates}
          anchorCenterX={popoverState.anchorCenterX}
          anchorTopY={popoverState.anchorTopY}
          anchorBottomY={popoverState.anchorBottomY}
          onSelectGlyph={(chosen) => {
            onSelectTokenAlternate?.(
              activePopoverToken.tokenIndex,
              chosen,
              chosen.id === activePopoverChoices.baseGlyph.id,
            );
          }}
          onOpenGlyphInWorkspace={onOpenGlyph}
          onClose={() => setPopoverState(null)}
        />
      )}
    </div>
  );
}

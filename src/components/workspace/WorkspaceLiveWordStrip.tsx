import { memo, useMemo, useState, type KeyboardEvent } from 'react';
import {
  ArrowUpRight,
  CaretDown,
  CaretUp,
  MagnifyingGlassPlus,
  Selection,
  Sparkle,
  X,
} from '@phosphor-icons/react';
import { shapeArabicTextForPreview } from '../../domain/arabicShapingEngine';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import { fontYToSvgY } from '../../domain/fontUnits';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import {
  buildLiveContextWordPresets,
  describeStripGlyph,
  getPositionalFormMeta,
  type StripTokenDescriptor,
} from '../../domain/workspace/liveContextWords';
import { useUiLocale } from '../../i18n/uiLocale';
import {
  GlyphCompositeLayers,
  type LiveFastPreviewOverride,
} from '../preview/primitives';
import { StudioTooltip } from '../StudioTooltip';
import { STUDIO_TEXT_INPUT_BASE } from '../ui/studioFieldClasses';

interface WorkspaceLiveWordStripProps {
  project: FontProject;
  glyph: GlyphDefinition;
  onSelectGlyph: (glyphId: string) => void;
  /** Optional active Live Spine fast-preview ID during live width/node drags. */
  fastPreviewSpineId?: string | null;
  /** Optional active Live Spine font-space preview path during live drags. */
  fastPreviewPath?: string | null;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  mode?: 'auto' | 'custom';
  onModeChange?: (mode: 'auto' | 'custom') => void;
  customText?: string;
  onCustomTextChange?: (text: string) => void;
}

export const WorkspaceLiveWordStrip = memo(function WorkspaceLiveWordStrip({
  project,
  glyph,
  onSelectGlyph,
  fastPreviewSpineId = null,
  fastPreviewPath = null,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
  mode: controlledMode,
  onModeChange,
  customText: controlledCustomText,
  onCustomTextChange,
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

  const [uncontrolledMode, setUncontrolledMode] = useState<'auto' | 'custom'>('auto');
  const [uncontrolledCustomText, setUncontrolledCustomText] = useState('');
  const mode = controlledMode ?? uncontrolledMode;
  const customText = controlledCustomText ?? uncontrolledCustomText;
  const setMode = (next: 'auto' | 'custom') => {
    if (onModeChange) onModeChange(next);
    else setUncontrolledMode(next);
  };
  const setCustomText = (next: string) => {
    if (onCustomTextChange) onCustomTextChange(next);
    else setUncontrolledCustomText(next);
  };

  const [showBoxes, setShowBoxes] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [hoveredDescriptor, setHoveredDescriptor] = useState<StripTokenDescriptor | null>(null);

  const effectiveProject = useMemo(() => {
    const existing = project.glyphs.find((g) => g.id === glyph.id);
    if (!existing || existing === glyph) return project;
    return {
      ...project,
      glyphs: project.glyphs.map((g) => (g.id === glyph.id ? glyph : g)),
    };
  }, [glyph, project]);

  // Tailored real Arabic context words matching this glyph's exact positional form
  const contextPresets = useMemo(
    () => buildLiveContextWordPresets(glyph, effectiveProject, 4),
    [effectiveProject, glyph],
  );
  const autoWord = contextPresets[0]?.text ?? glyph.baseChar ?? 'بسم';
  const effectiveText = mode === 'auto' ? autoWord : customText;

  const formMeta = useMemo(() => getPositionalFormMeta(glyph.form), [glyph.form]);

  const liveFastPreview = useMemo<LiveFastPreviewOverride | null>(() => {
    if (!fastPreviewSpineId || !fastPreviewPath) return null;
    return { spineId: fastPreviewSpineId, fontSpacePath: fastPreviewPath };
  }, [fastPreviewPath, fastPreviewSpineId]);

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
    const padX = Math.max(100, Math.round(m.unitsPerEm * (zoomed ? 0.06 : 0.11)));
    const verticalPadRatio = zoomed ? 0.04 : 0.08;
    const topFontY = Math.max(m.ascender, m.topMarkZoneTop) + m.unitsPerEm * verticalPadRatio;
    const bottomFontY =
      Math.min(m.descender, m.bottomMarkZoneBottom) - m.unitsPerEm * verticalPadRatio;
    const viewHeight = Math.max(280, topFontY - bottomFontY);
    const minContentSpan = m.unitsPerEm * (zoomed ? 1.35 : 1.85);
    const contentW = Math.max(minContentSpan, shaped.totalAdvanceWidth);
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
  }, [m, shaped.totalAdvanceWidth, zoomed]);

  const handleNeighborKeyDown = (e: KeyboardEvent<SVGGElement>, targetGlyphId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setHoveredDescriptor(null);
      onSelectGlyph(targetGlyphId);
    }
  };

  const activeHoverText = hoveredDescriptor
    ? locale === 'ar'
      ? hoveredDescriptor.hintAr
      : hoveredDescriptor.hintEn
    : null;

  return (
    <section
      data-testid="workspace-live-word-strip"
      data-live-spine-active={liveFastPreview ? 'true' : 'false'}
      aria-label={tr('Live Arabic context strip', 'شريط الكلمة السياقية الحية')}
      className={`border-t border-white/[0.08] bg-surface-well select-none flex flex-col ${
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
            className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium studio-btn rounded-none cursor-pointer whitespace-nowrap"
          >
            {collapsed ? (
              <CaretUp weight="bold" className="w-3 h-3 text-ink-muted" />
            ) : (
              <CaretDown weight="bold" className="w-3 h-3 text-ink-muted" />
            )}
            <span>{tr('Live Context', 'السياق الحي')}</span>
          </button>

          {/* Active positional form architectural readout (zero pill) */}
          <span
            data-testid="live-word-strip-form"
            className="hidden sm:inline-flex items-center gap-1.5 ps-2 border-s border-white/[0.09] text-[10px] font-mono uppercase tracking-[0.06em] text-ink-secondary whitespace-nowrap"
          >
            <span className="text-accent-primary font-semibold">{formMeta.code}</span>
            <span className="text-ink-muted font-sans normal-case tracking-normal">
              {locale === 'ar' ? formMeta.labelAr : formMeta.labelEn}
            </span>
          </span>

          {collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              dir="rtl"
              className="text-xs font-arabic-specimen text-ink-secondary hover:text-ink-bright truncate max-w-[200px] cursor-pointer transition-colors"
            >
              {effectiveText}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <StudioTooltip
                label={tr(
                  "Auto-pick Arabic word matching this glyph's positional form",
                  'اختيار كلمة عربية تلقائياً تطابق موضع الحرف الحالي',
                )}
                side="top"
              >
                <button
                  type="button"
                  data-testid="live-word-strip-auto"
                  aria-pressed={mode === 'auto'}
                  onClick={() => setMode('auto')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-none cursor-pointer transition-colors border whitespace-nowrap ${
                    mode === 'auto'
                      ? 'bg-white/[0.10] border-white/[0.16] text-ink-bright'
                      : 'studio-btn'
                  }`}
                >
                  <Sparkle
                    weight="fill"
                    className={`w-2.5 h-2.5 ${mode === 'auto' ? 'text-accent-primary' : 'text-ink-muted'}`}
                  />
                  <span>{tr('Auto', 'تلقائي')}</span>
                </button>
              </StudioTooltip>

              {/* Dynamic positional Arabic word presets tailored to the active glyph */}
              <div
                data-testid="live-word-strip-presets"
                className="hidden lg:flex items-center gap-1"
              >
                {contextPresets.map((preset) => {
                  const isSelected =
                    (mode === 'auto' && preset.isPrimary) ||
                    (mode === 'custom' && customText === preset.text);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      dir="rtl"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (preset.isPrimary) {
                          setMode('auto');
                        } else {
                          setMode('custom');
                          setCustomText(preset.text);
                        }
                      }}
                      className={`px-2 py-0.5 text-[11px] font-arabic-specimen rounded-none cursor-pointer transition-colors border whitespace-nowrap ${
                        isSelected
                          ? 'bg-accent-primary/14 border-accent-primary/45 text-ink-bright'
                          : 'studio-chip'
                      }`}
                    >
                      {preset.text}
                    </button>
                  );
                })}
              </div>

              {/* Custom Arabic context word input */}
              <div className="relative flex items-center">
                <input
                  type="text"
                  dir="rtl"
                  data-testid="live-word-strip-input"
                  aria-label={tr(
                    'Custom Arabic context word',
                    'كلمة سياقية عربية مخصّصة',
                  )}
                  value={effectiveText}
                  onChange={(e) => {
                    setMode('custom');
                    setCustomText(e.target.value);
                  }}
                  placeholder={tr('Type Arabic word…', 'اكتب كلمة عربية…')}
                  className={`w-36 sm:w-44 pl-6 pr-2.5 py-0.5 text-xs font-arabic-specimen text-right ${STUDIO_TEXT_INPUT_BASE}`}
                />
                {mode === 'custom' && (
                  <button
                    type="button"
                    aria-label={tr('Reset to Auto word', 'العودة للكلمة التلقائية')}
                    onClick={() => {
                      setCustomText('');
                      setMode('auto');
                    }}
                    className="absolute left-1.5 p-0.5 text-ink-muted hover:text-ink-bright cursor-pointer transition-colors"
                  >
                    <X weight="bold" className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right telemetry: hover neighbor jump hint or live glyph metrics + strip display controls */}
        <div className="flex items-center gap-2 shrink-0">
          {activeHoverText ? (
            <span
              data-testid="live-word-strip-hover-hint"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-accent-primary whitespace-nowrap"
            >
              <ArrowUpRight weight="bold" className="w-3 h-3 shrink-0" />
              <span>{activeHoverText}</span>
            </span>
          ) : (
            <span
              dir="ltr"
              data-testid="live-word-strip-metrics"
              className="text-[10px] font-mono tabular-nums text-ink-secondary whitespace-nowrap"
            >
              AW {glyph.metrics.advanceWidth}u · LSB {glyph.metrics.leftSideBearing} · RSB{' '}
              {glyph.metrics.rightSideBearing}
            </span>
          )}

          {!collapsed && (
            <div className="flex items-center gap-1">
              <StudioTooltip
                label={tr('Toggle specimen magnification', 'تكبير / تصغير معاينة الكلمة')}
                side="top"
              >
                <button
                  type="button"
                  data-testid="live-word-strip-zoom"
                  aria-label={tr('Toggle strip magnification', 'تكبير/تصغير شريط الكلمة')}
                  aria-pressed={zoomed}
                  onClick={() => setZoomed((prev) => !prev)}
                  className={`p-1 rounded-none cursor-pointer transition-colors border ${
                    zoomed
                      ? 'bg-white/[0.10] border-white/[0.16] text-ink-bright'
                      : 'studio-btn'
                  }`}
                >
                  <MagnifyingGlassPlus weight="bold" className="w-3 h-3" />
                </button>
              </StudioTooltip>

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
                  className={`p-1 rounded-none cursor-pointer transition-colors border ${
                    showBoxes
                      ? 'bg-white/[0.10] border-white/[0.16] text-ink-bright'
                      : 'studio-btn'
                  }`}
                >
                  <Selection weight="fill" className="w-3 h-3" />
                </button>
              </StudioTooltip>
            </div>
          )}
        </div>
      </div>

      {/* Live SVG Specimen Strip */}
      {!collapsed && (
        <div
          dir="ltr"
          className="flex-1 min-h-[56px] bg-surface-canvas overflow-x-auto overflow-y-hidden flex items-center justify-center px-3"
        >
          <svg
            data-testid="live-word-strip-svg"
            viewBox={`${svgGeometry.minX} 0 ${svgGeometry.viewWidth} ${svgGeometry.viewHeight}`}
            className="w-full h-full max-w-[960px]"
            preserveAspectRatio="xMidYMid meet"
            role="group"
            aria-label={tr('Live Arabic word context preview', 'معاينة سياق الكلمة العربية')}
          >
            {/* Reference metric guides */}
            <line
              x1={svgGeometry.minX}
              y1={svgGeometry.bodySvgY}
              x2={svgGeometry.minX + svgGeometry.viewWidth}
              y2={svgGeometry.bodySvgY}
              stroke="rgba(255, 255, 255, 0.10)"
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
              const descriptor =
                tok.glyph && !isSpace ? describeStripGlyph(tok.glyph, glyph.id) : null;
              const isInteractiveNeighbor = Boolean(tok.glyph && !isActive && !isSpace);
              const isHovered =
                Boolean(descriptor) && hoveredDescriptor?.glyphId === descriptor?.glyphId;
              const hasActiveLiveFastPreview = isActive && Boolean(liveFastPreview);
              const boxHeight = Math.max(
                40,
                svgGeometry.descenderSvgY - svgGeometry.ascenderSvgY,
              );

              const tokenFill = isActive
                ? 'var(--color-ink-bright)'
                : isHovered
                  ? 'var(--color-ink-bright)'
                  : 'var(--color-ink-secondary)';

              return (
                <g
                  key={tok.id}
                  data-testid={
                    isActive
                      ? 'live-word-strip-active-token'
                      : isInteractiveNeighbor
                        ? 'live-word-strip-neighbor-token'
                        : undefined
                  }
                  data-glyph-id={tok.glyph?.id}
                  data-advance-width={tok.advanceWidth}
                  role={isInteractiveNeighbor ? 'button' : undefined}
                  tabIndex={isInteractiveNeighbor ? 0 : undefined}
                  aria-label={
                    descriptor
                      ? locale === 'ar'
                        ? descriptor.ariaLabelAr
                        : descriptor.ariaLabelEn
                      : undefined
                  }
                  onMouseEnter={() => {
                    if (isInteractiveNeighbor && descriptor) {
                      setHoveredDescriptor(descriptor);
                    }
                  }}
                  onMouseLeave={() => {
                    if (hoveredDescriptor?.glyphId === descriptor?.glyphId) {
                      setHoveredDescriptor(null);
                    }
                  }}
                  onFocus={() => {
                    if (isInteractiveNeighbor && descriptor) {
                      setHoveredDescriptor(descriptor);
                    }
                  }}
                  onBlur={() => {
                    if (hoveredDescriptor?.glyphId === descriptor?.glyphId) {
                      setHoveredDescriptor(null);
                    }
                  }}
                  onClick={() => {
                    if (isInteractiveNeighbor && tok.glyph) {
                      setHoveredDescriptor(null);
                      onSelectGlyph(tok.glyph.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (isInteractiveNeighbor && tok.glyph) {
                      handleNeighborKeyDown(e, tok.glyph.id);
                    }
                  }}
                  className={
                    isInteractiveNeighbor
                      ? 'cursor-pointer focus:outline-none'
                      : undefined
                  }
                >
                  {descriptor && (
                    <title>
                      {locale === 'ar' ? descriptor.hintAr : descriptor.hintEn}
                    </title>
                  )}

                  {/* Full hit-target + advance box frame */}
                  <rect
                    x={tokenX}
                    y={svgGeometry.ascenderSvgY}
                    width={Math.max(60, tok.advanceWidth)}
                    height={boxHeight}
                    fill={
                      isActive
                        ? 'rgba(140, 198, 63, 0.09)'
                        : isHovered
                          ? 'rgba(255, 255, 255, 0.06)'
                          : 'transparent'
                    }
                    stroke={
                      isActive
                        ? showBoxes
                          ? 'rgba(140, 198, 63, 0.78)'
                          : 'rgba(140, 198, 63, 0.35)'
                        : isHovered
                          ? 'rgba(255, 255, 255, 0.42)'
                          : showBoxes
                            ? 'rgba(255, 255, 255, 0.11)'
                            : 'none'
                    }
                    strokeDasharray={isActive || isHovered ? undefined : '10 8'}
                    strokeWidth={isActive ? 3 : isHovered ? 2.5 : 2}
                  />

                  {/* Subtle architectural top bar indicating active or hovered neighbor slot */}
                  {(isActive || isHovered) && (
                    <rect
                      x={tokenX}
                      y={svgGeometry.ascenderSvgY}
                      width={Math.max(60, tok.advanceWidth)}
                      height={14}
                      fill={isActive ? 'var(--color-accent-primary)' : 'rgba(255, 255, 255, 0.45)'}
                    />
                  )}

                  {(tok.hasArtwork || hasActiveLiveFastPreview) && tok.glyph ? (
                    <GlyphCompositeLayers
                      glyph={tok.glyph}
                      glyphsById={glyphsById}
                      originX={tokenX}
                      topFontY={svgGeometry.topFontY}
                      liveFastPreview={isActive ? liveFastPreview : null}
                      fill={tokenFill}
                    />
                  ) : !isSpace ? (
                    <text
                      x={tokenX + tok.advanceWidth / 2}
                      y={svgGeometry.baselineSvgY}
                      textAnchor="middle"
                      fill={
                        isActive
                          ? 'var(--color-accent-primary)'
                          : isHovered
                            ? 'var(--color-ink-bright)'
                            : 'var(--color-ink-muted)'
                      }
                      fillOpacity={isActive || isHovered ? 0.95 : 0.72}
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
                          fill="var(--color-accent-primary)"
                        />
                      ))}

                  {/* Attached diacritic marks — also clickable to jump directly to editing the mark */}
                  {tok.attachedMarks.map((mark, markIdx) => {
                    const isActiveMark = mark.glyph?.id === glyph.id;
                    const markDesc = mark.glyph
                      ? describeStripGlyph(mark.glyph, glyph.id)
                      : null;
                    const isMarkNeighbor = Boolean(mark.glyph && !isActiveMark);
                    const isMarkHovered =
                      Boolean(markDesc) && hoveredDescriptor?.glyphId === markDesc?.glyphId;

                    const fallbackY = mark.glyph?.productionName.includes('kasra')
                      ? m.bottomMarkZoneTop
                      : m.topMarkZoneBottom + markIdx * 90;

                    const markFill = isActiveMark
                      ? 'var(--color-accent-primary)'
                      : isMarkHovered
                        ? 'var(--color-ink-bright)'
                        : mark.anchored
                          ? 'var(--color-accent-primary)'
                          : 'var(--color-ink-secondary)';

                    if ((mark.hasArtwork || (isActiveMark && liveFastPreview)) && mark.glyph) {
                      const dx = mark.attachmentPreview
                        ? mark.attachmentPreview.deltaX
                        : Math.round(tok.advanceWidth / 2);
                      const dy = mark.attachmentPreview
                        ? mark.attachmentPreview.deltaY
                        : fallbackY;

                      return (
                        <g
                          key={`${tok.id}_m_${markIdx}`}
                          data-testid={
                            isActiveMark ? 'live-word-strip-active-token' : undefined
                          }
                          role={isMarkNeighbor ? 'button' : undefined}
                          tabIndex={isMarkNeighbor ? 0 : undefined}
                          aria-label={
                            markDesc
                              ? locale === 'ar'
                                ? markDesc.ariaLabelAr
                                : markDesc.ariaLabelEn
                              : undefined
                          }
                          onMouseEnter={(e) => {
                            if (isMarkNeighbor && markDesc) {
                              e.stopPropagation();
                              setHoveredDescriptor(markDesc);
                            }
                          }}
                          onMouseLeave={() => {
                            if (hoveredDescriptor?.glyphId === markDesc?.glyphId) {
                              setHoveredDescriptor(null);
                            }
                          }}
                          onClick={(e) => {
                            if (isMarkNeighbor && mark.glyph) {
                              e.stopPropagation();
                              setHoveredDescriptor(null);
                              onSelectGlyph(mark.glyph.id);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (isMarkNeighbor && mark.glyph) {
                              handleNeighborKeyDown(e, mark.glyph.id);
                            }
                          }}
                          className={isMarkNeighbor ? 'cursor-pointer' : undefined}
                        >
                          {markDesc && (
                            <title>
                              {locale === 'ar' ? markDesc.hintAr : markDesc.hintEn}
                            </title>
                          )}
                          <GlyphCompositeLayers
                            glyph={mark.glyph}
                            glyphsById={glyphsById}
                            originX={tokenX + dx}
                            originY={dy}
                            topFontY={svgGeometry.topFontY}
                            liveFastPreview={isActiveMark ? liveFastPreview : null}
                            fill={markFill}
                          />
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
                      <g
                        key={`${tok.id}_m_${markIdx}`}
                        data-testid={
                          isActiveMark ? 'live-word-strip-active-token' : undefined
                        }
                        role={isMarkNeighbor ? 'button' : undefined}
                        tabIndex={isMarkNeighbor ? 0 : undefined}
                        aria-label={
                          markDesc
                            ? locale === 'ar'
                              ? markDesc.ariaLabelAr
                              : markDesc.ariaLabelEn
                            : undefined
                        }
                        onMouseEnter={(e) => {
                          if (isMarkNeighbor && markDesc) {
                            e.stopPropagation();
                            setHoveredDescriptor(markDesc);
                          }
                        }}
                        onMouseLeave={() => {
                          if (hoveredDescriptor?.glyphId === markDesc?.glyphId) {
                            setHoveredDescriptor(null);
                          }
                        }}
                        onClick={(e) => {
                          if (isMarkNeighbor && mark.glyph) {
                            e.stopPropagation();
                            setHoveredDescriptor(null);
                            onSelectGlyph(mark.glyph.id);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (isMarkNeighbor && mark.glyph) {
                            handleNeighborKeyDown(e, mark.glyph.id);
                          }
                        }}
                        className={isMarkNeighbor ? 'cursor-pointer' : undefined}
                      >
                        {markDesc && (
                          <title>
                            {locale === 'ar' ? markDesc.hintAr : markDesc.hintEn}
                          </title>
                        )}
                        <text
                          x={markX}
                          y={markY}
                          textAnchor="middle"
                          fill={markFill}
                          fillOpacity={isActiveMark || isMarkHovered ? 0.95 : 0.8}
                          fontSize={m.unitsPerEm * 0.36}
                          fontFamily="Noto Naskh Arabic, serif"
                        >
                          {mark.char}
                        </text>
                      </g>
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
});

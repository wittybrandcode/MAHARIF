import { useMemo, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { ArrowCounterClockwise, ArrowsLeftRight, Trash } from '@phosphor-icons/react';
import type { ArabicShapingPreviewResult } from '../../domain/arabicShapingEngine';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  resolveGlyphComposite,
} from '../../domain/componentResolver';
import {
  resolvePreviewDisplayPaths,
  resolvePreviewDisplayPathsForGlyph,
} from '../../domain/previewPathResolver';
import type { FontProject, GlyphDefinition, KerningClass, KerningPair } from '../../domain/types';
import { localizeGlyphForm, useUiLocale, type UiLocale } from '../../i18n/uiLocale';
import { StudioTooltip } from '../StudioTooltip';
import { StudioNumberInput } from '../ui/StudioNumberInput';
import { StudioSelect } from '../ui/StudioSelect';
import { KerningContextStrip, type ContextSvgGeometry } from './KerningContextStrip';

function getGlyphLabel(glyph: GlyphDefinition, locale: UiLocale): string {
  const form = localizeGlyphForm(glyph.form, locale);
  const name = locale === 'ar' ? glyph.arabicName : glyph.transliteration;
  return `${glyph.productionName} · ${glyph.referenceDisplay} (${name} - ${form})`;
}

interface StageGeometry {
  viewMinX: number;
  viewWidth: number;
  viewHeight: number;
  topFontY: number;
  rightOriginX: number;
  leftOriginX: number;
  baselineSvgY: number;
  ascenderSvgY: number;
  bodySvgY: number;
  descenderSvgY: number;
}

interface KerningStageCanvasProps {
  project: FontProject;
  classes: KerningClass[];
  importedGlyphs: GlyphDefinition[];
  emptyGlyphs: GlyphDefinition[];
  rightName: string;
  leftName: string;
  rightGlyph: GlyphDefinition | null;
  leftGlyph: GlyphDefinition | null;
  rightAw: number;
  leftAw: number;
  exactPair: KerningPair | null;
  effectiveKern: number;
  isDragging?: boolean;
  dragDelta?: number;
  dragSource?: 'left' | 'right' | 'bridge' | null;
  draftValueText: string;
  contextWord: string;
  stageSvgRef: RefObject<SVGSVGElement | null>;
  stageGeometry: StageGeometry;
  contextShaped: ArabicShapingPreviewResult;
  contextSvgGeometry: ContextSvgGeometry;
  onSelectLeftName: (nextLeft: string) => void;
  onSelectRightName: (nextRight: string) => void;
  onSwapPair: () => void;
  onSetDraftValueText: (raw: string) => void;
  onCommitKernValue: (nextVal: number, immediate?: boolean) => void;
  onRemovePair: (pairId: string) => void;
  onSetContextWord: (word: string) => void;
  onStartDragLeftGlyph: (e: ReactMouseEvent) => void;
  onStartDragRightGlyph?: (e: ReactMouseEvent) => void;
  onStartDragBridge?: (e: ReactMouseEvent) => void;
  onOpenGlyph: (glyphId: string) => void;
  hideContextStrip?: boolean;
}

export function KerningStageCanvas({
  project,
  classes,
  importedGlyphs,
  emptyGlyphs,
  rightName,
  leftName,
  rightGlyph,
  leftGlyph,
  rightAw,
  leftAw,
  exactPair,
  effectiveKern,
  isDragging = false,
  dragDelta = 0,
  dragSource = null,
  draftValueText,
  contextWord,
  stageSvgRef,
  stageGeometry,
  contextShaped,
  contextSvgGeometry,
  onSelectLeftName,
  onSelectRightName,
  onSwapPair,
  onSetDraftValueText,
  onCommitKernValue,
  onRemovePair,
  onSetContextWord,
  onStartDragLeftGlyph,
  onStartDragRightGlyph,
  onStartDragBridge,
  onOpenGlyph,
  hideContextStrip = false,
}: KerningStageCanvasProps) {
  const { locale, tr } = useUiLocale();
  const m = project.metrics;
  const glyphsById = useMemo(
    () => buildGlyphLookupMap(project.glyphs),
    [project.glyphs],
  );

  const renderGlyphArtworkOrSpecimen = (
    glyph: GlyphDefinition | null,
    originX: number,
    aw: number,
    topFontY: number,
    baselineSvgY: number,
    isLeftInteractive: boolean,
  ) => {
    const fill = isLeftInteractive ? '#8CC63F' : '#ECEFF4';
    if (glyph && glyphHasResolvedArtwork(glyph, glyphsById)) {
      const composite = resolveGlyphComposite(glyph, glyphsById);
      const own = resolvePreviewDisplayPathsForGlyph(glyph);
      return (
        <g>
          {own.d && (
            <g
              transform={`translate(${originX + glyph.metrics.offsetX}, ${topFontY - glyph.metrics.offsetY}) scale(${glyph.metrics.scaleX}, ${-glyph.metrics.scaleY})`}
            >
              <path
                d={own.d}
                fill={fill}
                fillRule={own.fillRule}
              />
            </g>
          )}
          {composite.layers.map((layer) => {
            if (layer.cycleBlocked || layer.pathData.length === 0) return null;
            const resolved = resolvePreviewDisplayPaths(layer.pathData, layer.fillRule);
            if (!resolved.d) return null;
            return (
              <g
                key={layer.componentId}
                transform={`translate(${originX}, ${topFontY}) scale(1, -1)`}
              >
                <path
                  d={resolved.d}
                  fill={fill}
                  fillRule={resolved.fillRule}
                />
              </g>
            );
          })}
        </g>
      );
    }
    return (
      <text
        x={originX + aw / 2}
        y={baselineSvgY}
        textAnchor="middle"
        fill={isLeftInteractive ? '#8CC63F' : '#B8BEC9'}
        fillOpacity={0.82}
        fontSize={m.unitsPerEm * 0.56}
        fontFamily="Noto Naskh Arabic, serif"
      >
        {glyph?.referenceDisplay ?? '?'}
      </text>
    );
  };

  const renderSelectOptions = () => (
    <>
      {classes.length > 0 && (
        <optgroup label={tr('Kerning Classes', 'فئات التقارب')}>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.name}>
              {cls.name} ({cls.members.length} {tr('glyphs', 'حرف')})
            </option>
          ))}
        </optgroup>
      )}
      {importedGlyphs.length > 0 && (
        <optgroup label={tr('Imported Outlines', 'المسارات المستوردة')}>
          {importedGlyphs.map((g) => (
            <option key={g.id} value={g.productionName}>
              {getGlyphLabel(g, locale)}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup
        label={
          importedGlyphs.length > 0
            ? tr('Other Inventory Slots', 'بقية خانات المخزون')
            : tr('All Glyph Slots', 'جميع خانات الحروف')
        }
      >
        {emptyGlyphs.map((g) => (
          <option key={g.id} value={g.productionName}>
            {getGlyphLabel(g, locale)}
          </option>
        ))}
      </optgroup>
    </>
  );

  const bridgeLeftX = Math.min(stageGeometry.rightOriginX, stageGeometry.leftOriginX + leftAw);
  const bridgeWidth = Math.abs(stageGeometry.rightOriginX - (stageGeometry.leftOriginX + leftAw));
  const seamCenterX = (stageGeometry.rightOriginX + (stageGeometry.leftOriginX + leftAw)) / 2;
  const bridgeHitWidth = Math.max(58, bridgeWidth);
  const bridgeHitX = seamCenterX - bridgeHitWidth / 2;
  const stageBandHeight = Math.max(40, stageGeometry.descenderSvgY - stageGeometry.ascenderSvgY);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3.5 gap-3">
      <div className="w-full max-w-4xl mx-auto bg-[#242830] border border-[#434853] rounded-none p-2.5 flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="kern-left-select" className="block text-[10px] font-bold text-[#8CC63F] mb-1">
            {tr('Left (2nd RTL)', 'اليسار (الثاني RTL)')}
          </label>
          <StudioSelect
            id="kern-left-select"
            dir="ltr"
            wrapperClassName="w-full"
            data-testid="kern-left-select"
            value={leftName}
            onChange={(e) => onSelectLeftName(e.target.value)}
            className="font-mono"
          >
            {renderSelectOptions()}
          </StudioSelect>
        </div>

        <div className="pt-4">
          <StudioTooltip label={tr('Swap Right and Left glyphs', 'تبديل الحرفين اليميني واليساري')} side="top">
            <button
              type="button"
              data-testid="kern-swap-pair"
              aria-label={tr('Swap pair order', 'تبديل ترتيب الزوج')}
              onClick={onSwapPair}
              className="studio-btn p-2 rounded-none cursor-pointer"
            >
              <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />
            </button>
          </StudioTooltip>
        </div>

        <div className="flex-1 min-w-[200px]">
          <label htmlFor="kern-right-select" className="block text-[10px] font-bold text-[#B8BEC9] mb-1">
            {tr('Right (1st RTL)', 'اليمين (الأول RTL)')}
          </label>
          <StudioSelect
            id="kern-right-select"
            dir="ltr"
            wrapperClassName="w-full"
            data-testid="kern-right-select"
            value={rightName}
            onChange={(e) => onSelectRightName(e.target.value)}
            className="font-mono"
          >
            {renderSelectOptions()}
          </StudioSelect>
        </div>
      </div>

      <div
        dir="ltr"
        tabIndex={0}
        aria-label={tr(
          'Interactive Arabic kerning stage. Use Left and Right arrow keys to adjust kerning.',
          'منصة التقارب العربية التفاعلية. استخدم أسهم اليسار واليمين لضبط المسافة.',
        )}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onCommitKernValue(effectiveKern - (e.shiftKey ? 10 : 1), true);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onCommitKernValue(effectiveKern + (e.shiftKey ? 10 : 1), true);
          }
        }}
        className={`bg-[#16181D] border focus:outline-none rounded-none overflow-hidden flex flex-col transition-colors ${
          isDragging
            ? 'border-[#8CC63F]'
            : 'border-[#434853] focus:border-[#8CC63F]'
        }`}
      >
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="px-3.5 py-1.5 border-b border-[#3A3E47] bg-[#242830] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E95A2]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>{tr('RTL Pair:', 'زوج RTL:')}</span>
            <span dir="ltr" className="inline-flex items-center gap-1.5 font-mono">
              <span className="text-[#DCE0E8]">{rightName}</span>
              <span className="text-[#6E7582]">←</span>
              <span className="text-[#8CC63F] font-semibold">{leftName}</span>
            </span>
            {!exactPair && !isDragging && effectiveKern !== 0 && (
              <span className="text-[#B8BEC9]">
                {tr('· inherited from class', '· موروث من الفئة')}
              </span>
            )}
            <span className="hidden md:inline text-[10px] text-[#6E7582]">
              · {tr('Drag glyphs/seam · Shift 10u · Alt fine', 'اسحب الحرف أو الفاصل · Shift 10u · Alt دقيق')}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span dir="ltr" className="font-mono tabular-nums">
              AW(R) {rightAw}u
            </span>
            <span dir="ltr" className="font-mono tabular-nums">
              AW(L) {leftAw}u
            </span>
            <span
              data-testid="kern-stage-readout"
              className={`inline-flex items-center gap-1 ${
                effectiveKern !== 0 || isDragging
                  ? 'text-[#8CC63F] font-bold'
                  : 'text-[#8E95A2]'
              }`}
            >
              <span>{tr('Kern', 'التقارب')}</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {effectiveKern > 0 ? `+${effectiveKern}` : effectiveKern}u
              </span>
            </span>
          </div>
        </div>

        <div className="p-3 bg-[#16181D]">
          <svg
            ref={stageSvgRef}
            data-testid="kerning-stage-svg"
            viewBox={`${stageGeometry.viewMinX} 0 ${stageGeometry.viewWidth} ${stageGeometry.viewHeight}`}
            className="w-full h-[280px] block select-none"
            role="img"
            aria-label={tr(
              `Kerning pair preview ${rightName} and ${leftName}`,
              `معاينة تقارب الزوج ${rightName} و ${leftName}`,
            )}
          >
            <line
              x1={stageGeometry.viewMinX}
              y1={stageGeometry.ascenderSvgY}
              x2={stageGeometry.viewMinX + stageGeometry.viewWidth}
              y2={stageGeometry.ascenderSvgY}
              stroke="#6E7582"
              strokeOpacity={0.35}
              strokeWidth={2}
            />
            <line
              x1={stageGeometry.viewMinX}
              y1={stageGeometry.bodySvgY}
              x2={stageGeometry.viewMinX + stageGeometry.viewWidth}
              y2={stageGeometry.bodySvgY}
              stroke="#8CC63F"
              strokeOpacity={0.32}
              strokeDasharray="10 8"
              strokeWidth={2}
            />
            <line
              x1={stageGeometry.viewMinX}
              y1={stageGeometry.baselineSvgY}
              x2={stageGeometry.viewMinX + stageGeometry.viewWidth}
              y2={stageGeometry.baselineSvgY}
              stroke="#DCE0E8"
              strokeOpacity={0.6}
              strokeWidth={2.5}
            />
            <line
              x1={stageGeometry.viewMinX}
              y1={stageGeometry.descenderSvgY}
              x2={stageGeometry.viewMinX + stageGeometry.viewWidth}
              y2={stageGeometry.descenderSvgY}
              stroke="#6E7582"
              strokeOpacity={0.3}
              strokeWidth={2}
            />

            {effectiveKern !== 0 && (
              <rect
                x={bridgeLeftX}
                y={stageGeometry.ascenderSvgY}
                width={Math.max(2, bridgeWidth)}
                height={stageBandHeight}
                fill={
                  effectiveKern < 0
                    ? isDragging
                      ? 'rgba(230, 196, 122, 0.24)'
                      : 'rgba(230, 196, 122, 0.14)'
                    : isDragging
                      ? 'rgba(140, 198, 63, 0.24)'
                      : 'rgba(140, 198, 63, 0.14)'
                }
                stroke={effectiveKern < 0 ? '#E6C47A' : '#8CC63F'}
                strokeOpacity={isDragging ? 0.95 : 0.65}
                strokeDasharray="8 6"
                strokeWidth={isDragging ? 3 : 2}
                pointerEvents="none"
              />
            )}

            <g
              data-testid="kerning-right-drag-handle"
              onMouseDown={onStartDragRightGlyph}
              className="cursor-ew-resize"
            >
              <rect
                x={stageGeometry.rightOriginX}
                y={stageGeometry.ascenderSvgY}
                width={rightAw}
                height={stageBandHeight}
                fill={
                  dragSource === 'right'
                    ? 'rgba(236, 239, 244, 0.08)'
                    : 'rgba(255, 255, 255, 0.02)'
                }
                stroke={dragSource === 'right' ? '#DCE0E8' : '#434853'}
                strokeWidth={dragSource === 'right' ? 3 : 2}
              />
              {renderGlyphArtworkOrSpecimen(
                rightGlyph,
                stageGeometry.rightOriginX,
                rightAw,
                stageGeometry.topFontY,
                stageGeometry.baselineSvgY,
                false,
              )}
              <text
                x={stageGeometry.rightOriginX + rightAw / 2}
                y={stageGeometry.descenderSvgY + 46}
                textAnchor="middle"
                fill="#B8BEC9"
                fontSize={30}
                fontFamily="IBM Plex Mono, monospace"
                className="cursor-pointer"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (rightGlyph) onOpenGlyph(rightGlyph.id);
                }}
              >
                {rightName}
              </text>
            </g>

            <g
              data-testid="kerning-left-drag-handle"
              onMouseDown={onStartDragLeftGlyph}
              className="cursor-ew-resize"
            >
              <rect
                x={stageGeometry.leftOriginX}
                y={stageGeometry.ascenderSvgY}
                width={leftAw}
                height={stageBandHeight}
                fill={
                  dragSource === 'left'
                    ? 'rgba(140, 198, 63, 0.13)'
                    : 'rgba(140, 198, 63, 0.06)'
                }
                stroke="#8CC63F"
                strokeOpacity={dragSource === 'left' ? 1 : 0.85}
                strokeWidth={dragSource === 'left' ? 3.5 : 2.5}
              />
              {renderGlyphArtworkOrSpecimen(
                leftGlyph,
                stageGeometry.leftOriginX,
                leftAw,
                stageGeometry.topFontY,
                stageGeometry.baselineSvgY,
                true,
              )}
              <text
                x={stageGeometry.leftOriginX + leftAw / 2}
                y={stageGeometry.descenderSvgY + 46}
                textAnchor="middle"
                fill="#8CC63F"
                fontSize={30}
                fontFamily="IBM Plex Mono, monospace"
              >
                {leftName}
              </text>
            </g>

            {/* Central Interactive Kerning Seam / Bridge Drag Handle */}
            <g
              data-testid="kerning-bridge-drag-handle"
              onMouseDown={onStartDragBridge ?? onStartDragLeftGlyph}
              className="cursor-ew-resize"
            >
              <rect
                x={bridgeHitX}
                y={stageGeometry.ascenderSvgY}
                width={bridgeHitWidth}
                height={stageBandHeight}
                fill="transparent"
              />
              <line
                x1={seamCenterX}
                y1={stageGeometry.ascenderSvgY}
                x2={seamCenterX}
                y2={stageGeometry.descenderSvgY}
                stroke={
                  dragSource === 'bridge' || isDragging
                    ? '#38BDF8'
                    : effectiveKern < 0
                      ? '#E6C47A'
                      : '#8CC63F'
                }
                strokeOpacity={dragSource === 'bridge' || isDragging ? 0.95 : 0.55}
                strokeWidth={dragSource === 'bridge' || isDragging ? 3 : 2}
              />
              <rect
                x={seamCenterX - 24}
                y={stageGeometry.ascenderSvgY - 14}
                width={48}
                height={28}
                fill={isDragging ? '#8CC63F' : '#242830'}
                stroke={isDragging ? '#8CC63F' : '#4A5160'}
                strokeWidth={2}
              />
              <text
                x={seamCenterX}
                y={stageGeometry.ascenderSvgY + 7}
                textAnchor="middle"
                fill={isDragging ? '#14171C' : '#DCE0E8'}
                fontSize={22}
                fontWeight="bold"
                fontFamily="IBM Plex Mono, monospace"
              >
                ↔
              </text>
            </g>

            {/* Live Floating Kerning Readout Badge during Active Visual Drag */}
            {isDragging && (
              <g data-testid="kerning-drag-badge" pointerEvents="none">
                <rect
                  x={seamCenterX - 135}
                  y={stageGeometry.ascenderSvgY + 24}
                  width={270}
                  height={58}
                  fill="#16181D"
                  fillOpacity={0.96}
                  stroke="#8CC63F"
                  strokeWidth={2.5}
                />
                <text
                  x={seamCenterX}
                  y={stageGeometry.ascenderSvgY + 64}
                  textAnchor="middle"
                  fill="#8CC63F"
                  fontSize={34}
                  fontWeight="bold"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {effectiveKern > 0 ? `+${effectiveKern}` : effectiveKern}u
                  {dragDelta !== 0
                    ? ` (Δ${dragDelta > 0 ? `+${dragDelta}` : dragDelta})`
                    : ''}
                </text>
              </g>
            )}
          </svg>
        </div>

        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="px-3.5 py-2.5 border-t border-[#3A3E47] bg-[#242830] flex flex-wrap items-center justify-between gap-2.5"
        >
          <div dir="ltr" className="flex flex-wrap items-center gap-1">
            {[-20, -5, -1].map((delta) => (
              <button
                key={delta}
                type="button"
                data-testid={`kern-step-${delta}`}
                onClick={() => onCommitKernValue(effectiveKern + delta, true)}
                className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-none cursor-pointer"
              >
                {delta}
              </button>
            ))}

            <StudioNumberInput
              size="sm"
              step={1}
              data-testid="kern-value-input"
              aria-label={tr('Kerning value in font units', 'قيمة التقارب بوحدات الخط')}
              value={draftValueText}
              className="w-24 mx-1"
              inputClassName="text-center"
              onChange={(e) => {
                const raw = e.target.value;
                onSetDraftValueText(raw);
                if (raw === '' || raw === '-') return;
                const parsed = Number(raw);
                if (Number.isFinite(parsed)) {
                  onCommitKernValue(parsed, true);
                }
              }}
              onBlur={() => {
                const parsed = Number(draftValueText);
                if (Number.isFinite(parsed)) {
                  onCommitKernValue(parsed, true);
                } else {
                  onSetDraftValueText(String(effectiveKern));
                }
              }}
            />

            {[1, 5, 20].map((delta) => (
              <button
                key={delta}
                type="button"
                data-testid={`kern-step-+${delta}`}
                onClick={() => onCommitKernValue(effectiveKern + delta, true)}
                className="studio-btn px-2 py-1 text-xs font-mono tabular-nums rounded-none cursor-pointer"
              >
                +{delta}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="kern-reset-zero"
              onClick={() => onCommitKernValue(0, true)}
              className="studio-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-none cursor-pointer"
            >
              <ArrowCounterClockwise weight="fill" className="w-3 h-3" />
              <span>0u</span>
            </button>
            {exactPair && (
              <button
                type="button"
                onClick={() => onRemovePair(exactPair.id)}
                className="studio-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-none cursor-pointer"
              >
                <Trash weight="fill" className="w-3 h-3" />
                <span>{tr('Remove', 'حذف')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {!hideContextStrip && (
        <KerningContextStrip
          metrics={m}
          glyphsById={glyphsById}
          rightName={rightName}
          leftName={leftName}
          contextWord={contextWord}
          contextShaped={contextShaped}
          contextSvgGeometry={contextSvgGeometry}
          onSetContextWord={onSetContextWord}
        />
      )}
    </div>
  );
}

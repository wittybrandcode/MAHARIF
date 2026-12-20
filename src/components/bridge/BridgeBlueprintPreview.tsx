import React, { useMemo, useState } from 'react';
import {
  DownloadSimple,
  Eye,
  GridFour,
  Layout,
  MagnifyingGlass,
} from '@phosphor-icons/react';
import {
  computeBridgeArtboardSpec,
  computeGlyphArtboardWidth,
  computeIllustratorDocChunks,
  resolveMasterGlyphData,
} from '../../domain/bridge/bridgeMath';
import type { BridgeFormat, BridgeKitOptions } from '../../domain/bridge/bridgeTypes';
import { buildUniversalSvgSheet } from '../../domain/bridge/svgSheetGenerator';
import { buildGlyphLookupMap } from '../../domain/componentResolver';
import type { FontProject, GlyphDefinition } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';
import { BridgeSheetPreviewCanvas } from './BridgeSheetPreviewCanvas';

export interface BridgeBlueprintPreviewProps {
  project: FontProject;
  glyphs: GlyphDefinition[];
  format: BridgeFormat;
  options: BridgeKitOptions;
  onDownload: () => void;
  isGenerating: boolean;
}

const PREVIEW_PAGE_SIZE = 32;

export const BridgeBlueprintPreview: React.FC<BridgeBlueprintPreviewProps> = ({
  project,
  glyphs,
  format,
  options,
  onDownload,
  isGenerating,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'sheet'>('grid');

  const spec = useMemo(() => computeBridgeArtboardSpec(project.metrics), [project.metrics]);
  const glyphsById = useMemo(() => buildGlyphLookupMap(project.glyphs), [project.glyphs]);

  const filteredGlyphs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return glyphs;
    return glyphs.filter(
      (g) =>
        g.productionName.toLowerCase().includes(q) ||
        g.arabicName.includes(q) ||
        g.transliteration.toLowerCase().includes(q) ||
        g.referenceDisplay.includes(q),
    );
  }, [glyphs, searchQuery]);

  const visibleGlyphs = useMemo(
    () => (showAll ? filteredGlyphs : filteredGlyphs.slice(0, PREVIEW_PAGE_SIZE)),
    [filteredGlyphs, showAll],
  );

  const showRulers = options.includeRulersAndBearings !== false;
  const showGrid = Boolean(options.includeDraftingGrid);

  const { drawnCount, docChunks } = useMemo(() => {
    let count = 0;
    const widths: number[] = [];
    for (const g of glyphs) {
      const resolved = resolveMasterGlyphData(project, g, options.masterId, glyphsById);
      if (resolved.paths.length > 0) count += 1;
      widths.push(computeGlyphArtboardWidth(resolved.advanceWidth, spec));
    }
    const layout = computeIllustratorDocChunks(
      widths,
      spec.height,
      options.gridColumns,
      options.artboardGapPt,
      1000,
      showRulers,
      project.metrics.unitsPerEm,
      options.layoutDensity,
    );
    return { drawnCount: count, docChunks: layout.docChunks };
  }, [
    glyphs,
    project,
    options.masterId,
    options.gridColumns,
    options.artboardGapPt,
    options.layoutDensity,
    glyphsById,
    spec,
    showRulers,
  ]);

  const fullSheet = useMemo(() => {
    if (viewMode !== 'sheet' || glyphs.length === 0) return null;
    return buildUniversalSvgSheet(project, options);
  }, [viewMode, glyphs.length, project, options]);

  return (
    <section
      className="flex-1 min-w-0 bg-surface-canvas flex flex-col overflow-hidden"
      aria-label={isArabic ? 'معاينة الكراسة الهندسية' : 'Artboard blueprint preview'}
    >
      {/* Top Action & Metric Summary Bar */}
      <div className="px-5 py-3.5 border-b border-white/[0.06] bg-surface-base/80 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-[14px] font-semibold text-ink-bright tracking-[-0.01em]">
              {isArabic ? 'معاينة الكراسة والألواح الهندسية' : 'Artboard Blueprint Preview'}
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-ink-muted">
              {glyphs.length} {isArabic ? 'لوحاً' : 'artboards'} · {drawnCount}{' '}
              {isArabic ? 'مرسوم' : 'drawn'}
              {format === 'illustrator_jsx_kit'
                ? docChunks === 1
                  ? ` · ${isArabic ? 'ملف واحد' : '1 doc'}`
                  : ` · ${docChunks} ${isArabic ? 'ملفات' : 'docs'}`
                : ''}
            </span>
          </div>
          <p dir="ltr" className="mt-0.5 text-[11.5px] text-ink-subtle font-mono tabular-nums text-start">
            1pt = 1u · UPM {project.metrics.unitsPerEm} · ASC +{spec.ascender} · BODY +{spec.arabicBodyHeight} · BASE 0 · DESC {spec.descender}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div
            className="inline-flex items-center p-0.5 rounded-none bg-surface-input border border-white/[0.07]"
            role="tablist"
            aria-label={isArabic ? 'وضع معاينة الكراسة' : 'Blueprint preview mode'}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'grid'}
              data-testid="bridge-view-grid"
              onClick={() => setViewMode('grid')}
              className={`h-7 px-2.5 rounded-none text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <GridFour size={13} weight="bold" />
              <span>{isArabic ? 'البطاقات' : 'Cards Grid'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'sheet'}
              data-testid="bridge-view-sheet"
              onClick={() => setViewMode('sheet')}
              className={`h-7 px-2.5 rounded-none text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-surface-elevated text-ink-bright'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              <Layout size={13} weight="bold" />
              <span>{isArabic ? 'الكراسة الكاملة' : 'Full Sheet'}</span>
            </button>
          </div>

          {viewMode === 'grid' && (
            <div className="relative">
              <MagnifyingGlass
                size={13}
                className="absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-dim pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isArabic ? 'تصفية الحروف...' : 'Filter glyphs...'}
                className="h-8 w-36 ps-7 pe-2.5 rounded-none bg-surface-input border border-white/[0.08] text-[12px] text-ink-bright placeholder:text-[#636C7C] focus:outline-none focus:border-white/[0.2]"
              />
            </div>
          )}

          <button
            type="button"
            onClick={onDownload}
            disabled={glyphs.length === 0 || isGenerating}
            data-testid="bridge-download-cta"
            className="h-8 px-3.5 rounded-none bg-accent-primary hover:bg-accent-hover disabled:opacity-40 text-surface-canvas text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <DownloadSimple size={15} weight="bold" />
            <span>
              {format === 'illustrator_jsx_kit'
                ? isArabic
                  ? 'تحميل حزمة Illustrator (.zip)'
                  : 'Download Illustrator Kit (.zip)'
                : isArabic
                  ? 'تحميل لوحة SVG الشاملة'
                  : 'Download Universal SVG Sheet'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Preview Stage: Full Sheet Canvas or RTL Card Grid */}
      {viewMode === 'sheet' && fullSheet ? (
        <BridgeSheetPreviewCanvas
          svgText={fullSheet.svgText}
          sheetWidth={fullSheet.sheetWidth}
          sheetHeight={fullSheet.sheetHeight}
          glyphCount={fullSheet.glyphs.length}
          docChunks={docChunks}
          layoutDensity={options.layoutDensity ?? 'balanced'}
        />
      ) : (
      <div className="flex-1 overflow-y-auto p-5">
        {visibleGlyphs.length === 0 ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-white/[0.08] rounded-none p-8">
            <Eye size={28} className="text-[#596274] mb-2" />
            <p className="text-[13px] font-medium text-[#C2C8D4]">
              {isArabic ? 'لا توجد محارف مطابقة للنطاق الحالي.' : 'No glyphs match the current scope.'}
            </p>
            <p className="mt-1 text-[11.5px] text-[#788294]">
              {isArabic
                ? 'غيّر نطاق المحارف أو نص التصفية لمعاينة الألواح.'
                : 'Adjust the glyph scope or search filter to inspect artboards.'}
            </p>
          </div>
        ) : (
          <>
            <div
              dir="rtl"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-3"
            >
              {visibleGlyphs.map((glyph, idx) => {
                const resolved = resolveMasterGlyphData(project, glyph, options.masterId, glyphsById);
                const cellW = computeGlyphArtboardWidth(resolved.advanceWidth, spec);
                const aw = Math.round(resolved.advanceWidth);
                const lsb = Math.round(resolved.leftSideBearing);
                const rsb = Math.round(resolved.rightSideBearing);
                const baselineY = spec.baselineFromTop;
                const ascY = baselineY - spec.ascender;
                const descY = baselineY - spec.descender;
                const bodyY = baselineY - spec.arabicBodyHeight;
                const topMarkTopY = baselineY - spec.topMarkZoneTop;
                const topMarkBotY = baselineY - spec.topMarkZoneBottom;
                const botMarkTopY = baselineY - spec.bottomMarkZoneTop;
                const botMarkBotY = baselineY - spec.bottomMarkZoneBottom;
                const rsbX = aw - rsb;
                const padL = showRulers ? Math.round(spec.height * 0.1) : 0;
                const padR = showRulers ? Math.round(spec.height * 0.08) : 0;
                const padB = showRulers ? Math.round(spec.height * 0.09) : 0;
                const step = project.metrics.unitsPerEm >= 1600 ? 400 : 200;
                const minTickY = Math.ceil((baselineY - spec.height) / step) * step;
                const maxTickY = Math.floor(baselineY / step) * step;
                const yTicks: number[] = [];
                if (showRulers) {
                  for (let fy = minTickY; fy <= maxTickY; fy += step) yTicks.push(fy);
                }
                const xTicks: number[] = [];
                if (showRulers) {
                  for (let fx = 0; fx <= cellW; fx += step) xTicks.push(fx);
                }
                const hasArtworkPaths =
                  options.includeExistingOutlines && resolved.paths.length > 0;

                const formShort =
                  glyph.form === 'initial'
                    ? 'INIT'
                    : glyph.form === 'medial'
                      ? 'MEDI'
                      : glyph.form === 'final'
                        ? 'FINA'
                        : glyph.form === 'mark'
                          ? 'MARK'
                          : glyph.form === 'ligature'
                            ? 'LIGA'
                            : 'ISOL';

                return (
                  <div
                    key={glyph.id}
                    className="rounded-none bg-surface-base border border-white/[0.06] overflow-hidden flex flex-col"
                  >
                    {/* Cell Header with Name, Form & Unicode */}
                    <div
                      dir="ltr"
                      className="px-2.5 py-1.5 border-b border-white/[0.05] bg-surface-well flex items-center justify-between gap-1.5"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[9.5px] font-mono text-ink-dim shrink-0">
                          #{String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-[10.5px] font-mono text-ink-primary truncate">
                          {glyph.productionName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[9px] font-mono text-[#0EA5C8]">{formShort}</span>
                        {(glyph.unicode || glyph.baseUnicode) && (
                          <span className="text-[9.5px] font-mono tabular-nums text-ink-subtle">
                            {glyph.unicode ?? glyph.baseUnicode}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Artboard Engineering Metric Canvas */}
                    <div className="relative h-[142px] bg-surface-canvas flex items-center justify-center p-2">
                      <svg
                        viewBox={`${-padL} 0 ${cellW + padL + padR} ${spec.height + padB}`}
                        className="w-full h-full max-h-[126px]"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        <rect
                          x={0}
                          y={0}
                          width={cellW}
                          height={spec.height}
                          fill="#12151B"
                          stroke="#323A4A"
                          strokeWidth={Math.max(4, spec.height * 0.004)}
                        />

                        {options.includeGuideLabels && showGrid && (
                          <g stroke="#1E2432" strokeWidth={Math.max(2, spec.height * 0.002)}>
                            {yTicks.map((fy) => (
                              <line
                                key={`gy_${fy}`}
                                x1={0}
                                y1={baselineY - fy}
                                x2={cellW}
                                y2={baselineY - fy}
                              />
                            ))}
                            {xTicks.map((fx) => (
                              <line key={`gx_${fx}`} x1={fx} y1={0} x2={fx} y2={spec.height} />
                            ))}
                          </g>
                        )}

                        {options.includeGuideLabels && showRulers && (
                          <>
                            {/* Shaded Mark Zones */}
                            {topMarkBotY > topMarkTopY && (
                              <rect
                                x={0}
                                y={topMarkTopY}
                                width={cellW}
                                height={topMarkBotY - topMarkTopY}
                                fill="#EC4899"
                                fillOpacity={0.09}
                              />
                            )}
                            {botMarkBotY > botMarkTopY && (
                              <rect
                                x={0}
                                y={botMarkTopY}
                                width={cellW}
                                height={botMarkBotY - botMarkTopY}
                                fill="#EC4899"
                                fillOpacity={0.09}
                              />
                            )}

                            {/* LSB & RSB vertical bearing guides */}
                            {glyph.form !== 'mark' && lsb > 0 && lsb < cellW && (
                              <line
                                x1={lsb}
                                y1={0}
                                x2={lsb}
                                y2={spec.height}
                                stroke="#D98A1C"
                                strokeOpacity={0.75}
                                strokeWidth={Math.max(3, spec.height * 0.003)}
                                strokeDasharray="16 12"
                              />
                            )}
                            {glyph.form !== 'mark' && rsb > 0 && rsbX > 10 && rsbX < cellW - 10 && (
                              <line
                                x1={rsbX}
                                y1={0}
                                x2={rsbX}
                                y2={spec.height}
                                stroke="#D98A1C"
                                strokeOpacity={0.75}
                                strokeWidth={Math.max(3, spec.height * 0.003)}
                                strokeDasharray="16 12"
                              />
                            )}

                            {/* Left Y-Ruler & Bottom X-Ruler */}
                            <line
                              x1={-padL * 0.35}
                              y1={0}
                              x2={-padL * 0.35}
                              y2={spec.height}
                              stroke="#525D73"
                              strokeWidth={Math.max(3, spec.height * 0.0025)}
                            />
                            {yTicks.map((fy) => (
                              <line
                                key={`yt_${fy}`}
                                x1={-padL * 0.72}
                                y1={baselineY - fy}
                                x2={-padL * 0.35}
                                y2={baselineY - fy}
                                stroke={fy === 0 ? '#8CC63F' : '#525D73'}
                                strokeWidth={Math.max(3, spec.height * 0.0025)}
                              />
                            ))}
                            <line
                              x1={0}
                              y1={spec.height + padB * 0.38}
                              x2={cellW}
                              y2={spec.height + padB * 0.38}
                              stroke="#525D73"
                              strokeWidth={Math.max(3, spec.height * 0.0025)}
                            />
                            {xTicks.map((fx) => (
                              <line
                                key={`xt_${fx}`}
                                x1={fx}
                                y1={spec.height + padB * 0.38}
                                x2={fx}
                                y2={spec.height + padB * 0.8}
                                stroke="#525D73"
                                strokeWidth={Math.max(3, spec.height * 0.0025)}
                              />
                            ))}
                          </>
                        )}

                        {options.includeGuideLabels && (
                          <>
                            <line
                              x1={0}
                              y1={ascY}
                              x2={cellW}
                              y2={ascY}
                              stroke="#3B4457"
                              strokeWidth={Math.max(3, spec.height * 0.003)}
                            />
                            <line
                              x1={0}
                              y1={bodyY}
                              x2={cellW}
                              y2={bodyY}
                              stroke="#5B7EB8"
                              strokeWidth={Math.max(3, spec.height * 0.003)}
                              strokeDasharray="18 14"
                            />
                            <line
                              x1={0}
                              y1={descY}
                              x2={cellW}
                              y2={descY}
                              stroke="#3B4457"
                              strokeWidth={Math.max(3, spec.height * 0.003)}
                            />
                            <line
                              x1={0}
                              y1={baselineY}
                              x2={cellW}
                              y2={baselineY}
                              stroke="#8CC63F"
                              strokeOpacity={0.85}
                              strokeWidth={Math.max(5, spec.height * 0.005)}
                            />
                            {showRulers && (glyph.form === 'initial' || glyph.form === 'medial') && (
                              <circle
                                cx={0}
                                cy={baselineY}
                                r={Math.max(16, spec.height * 0.015)}
                                fill="#0EA5C8"
                              />
                            )}
                            {showRulers && (glyph.form === 'final' || glyph.form === 'medial') && (
                              <circle
                                cx={cellW}
                                cy={baselineY}
                                r={Math.max(16, spec.height * 0.015)}
                                fill="#0EA5C8"
                              />
                            )}
                          </>
                        )}

                        {hasArtworkPaths ? (
                          <ResolvedPathsLayer
                            paths={resolved.paths}
                            fillRule={glyph.asset?.fillRule ?? 'nonzero'}
                            artboardBaselineFromTop={baselineY}
                            fill="#F4F6FA"
                          />
                        ) : (
                          <text
                            x={cellW / 2}
                            y={baselineY - spec.arabicBodyHeight * 0.15}
                            textAnchor="middle"
                            fill="#434C5E"
                            fontSize={Math.round(spec.arabicBodyHeight * 0.9)}
                            fontFamily="sans-serif"
                          >
                            {glyph.referenceDisplay}
                          </text>
                        )}

                        {options.includeAnchorLayer &&
                          resolved.anchors.map((a, aIdx) => (
                            <circle
                              key={`${glyph.id}_${a.id}_${aIdx}`}
                              cx={a.x}
                              cy={baselineY - a.y}
                              r={Math.max(14, spec.height * 0.014)}
                              fill="#EC4899"
                            />
                          ))}
                      </svg>
                    </div>

                    {/* Footer Engineering Metrics Strip */}
                    <div className="px-2.5 py-1.5 border-t border-white/[0.04] flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-[#A8B1C1] truncate">{glyph.arabicName}</span>
                      <span dir="ltr" className="font-mono tabular-nums text-ink-subtle shrink-0">
                        AW {aw} · L{lsb}/R{rsb}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {!showAll && filteredGlyphs.length > PREVIEW_PAGE_SIZE && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="h-8 px-4 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-[12px] text-ink-primary transition-colors cursor-pointer"
                >
                  {isArabic
                    ? `عرض جميع الألواح (${filteredGlyphs.length})`
                    : `Show all ${filteredGlyphs.length} artboards`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      )}
    </section>
  );
};

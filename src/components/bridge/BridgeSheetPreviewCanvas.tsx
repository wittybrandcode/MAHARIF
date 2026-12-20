import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsIn,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
} from '@phosphor-icons/react';
import {
  ILLUSTRATOR_MAX_PASTEBOARD_PT,
  computeSheetUtilizationPct,
} from '../../domain/bridge/bridgeMath';
import type { BridgeLayoutDensity } from '../../domain/bridge/bridgeTypes';
import { useUiLocale } from '../../i18n/uiLocale';

export interface BridgeSheetPreviewCanvasProps {
  svgText: string;
  sheetWidth: number;
  sheetHeight: number;
  glyphCount: number;
  docChunks: number;
  layoutDensity: BridgeLayoutDensity;
}

const MIN_ZOOM = 0.04;
const MAX_ZOOM = 2.5;

export const BridgeSheetPreviewCanvas: React.FC<BridgeSheetPreviewCanvasProps> = ({
  svgText,
  sheetWidth,
  sheetHeight,
  glyphCount,
  docChunks,
  layoutDensity,
}) => {
  const { locale } = useUiLocale();
  const isArabic = locale === 'ar';
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const [zoom, setZoom] = useState(0.18);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // Render the exact generated SVG sheet via Blob URL (XSS-safe + fast compositor pan/zoom)
  const svgUrl = useMemo(() => {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [svgText]);

  useEffect(() => {
    return () => URL.revokeObjectURL(svgUrl);
  }, [svgUrl]);

  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el || sheetWidth <= 0 || sheetHeight <= 0) return;
    const pad = 40;
    const availW = Math.max(120, el.clientWidth - pad * 2);
    const availH = Math.max(120, el.clientHeight - pad * 2);
    const nextZoom = Math.max(MIN_ZOOM, Math.min(1, Math.min(availW / sheetWidth, availH / sheetHeight)));
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, [sheetWidth, sheetHeight]);

  useEffect(() => {
    fitToStage();
  }, [fitToStage]);

  const utilizationPct = computeSheetUtilizationPct(
    sheetWidth,
    sheetHeight,
    ILLUSTRATOR_MAX_PASTEBOARD_PT,
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev * factor)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Toolbar & Pasteboard Dimensions Summary */}
      <div className="shrink-0 px-4 py-2 bg-surface-base border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
        <div
          dir={isArabic ? 'rtl' : 'ltr'}
          className="text-[11px] font-mono tabular-nums text-[#B4BCCB] flex flex-wrap items-center gap-2"
          data-testid="bridge-sheet-dimensions"
        >
          <span dir="ltr" className="text-ink-bright font-semibold">
            {Math.round(sheetWidth).toLocaleString()} × {Math.round(sheetHeight).toLocaleString()} pt
          </span>
          <span className="text-ink-dim">·</span>
          <span
            className={
              utilizationPct > 95
                ? 'text-status-warn'
                : 'text-accent-primary'
            }
          >
            {isArabic
              ? `${utilizationPct}% من ${ILLUSTRATOR_MAX_PASTEBOARD_PT.toLocaleString()}pt`
              : `${utilizationPct}% of ${ILLUSTRATOR_MAX_PASTEBOARD_PT.toLocaleString()}pt`}
          </span>
          <span className="text-ink-dim">·</span>
          <span dir={isArabic ? 'rtl' : 'ltr'}>
            {docChunks === 1
              ? isArabic
                ? 'ملف Illustrator واحد'
                : '1 Illustrator doc'
              : isArabic
                ? `${docChunks} ملفات Illustrator`
                : `${docChunks} docs`}
          </span>
          <span className="text-ink-dim">·</span>
          <span className={`${isArabic ? '' : 'uppercase'} text-ink-muted`}>
            {isArabic
              ? layoutDensity === 'compact'
                ? 'مضغوط'
                : layoutDensity === 'spacious'
                  ? 'واسع'
                  : 'متوازن'
              : layoutDensity}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z / 1.25))}
            aria-label={isArabic ? 'تصغير' : 'Zoom out'}
            className="h-7 w-7 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-ink-primary inline-flex items-center justify-center cursor-pointer"
          >
            <MagnifyingGlassMinus size={14} />
          </button>
          <span
            dir="ltr"
            data-testid="bridge-sheet-zoom-pct"
            className="min-w-[46px] text-center text-[11px] font-mono tabular-nums text-ink-secondary"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z * 1.25))}
            aria-label={isArabic ? 'تكبير' : 'Zoom in'}
            className="h-7 w-7 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-ink-primary inline-flex items-center justify-center cursor-pointer"
          >
            <MagnifyingGlassPlus size={14} />
          </button>
          <button
            type="button"
            onClick={fitToStage}
            data-testid="bridge-sheet-fit"
            className="h-7 px-2 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-[11px] text-ink-primary inline-flex items-center gap-1 ms-1 cursor-pointer"
          >
            <ArrowsIn size={13} />
            <span>{isArabic ? 'ملاءمة' : 'Fit'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="h-7 px-2 rounded-none bg-surface-panel hover:bg-surface-elevated border border-white/[0.08] text-[11px] font-mono text-ink-primary cursor-pointer"
          >
            100%
          </button>
        </div>
      </div>

      {/* Authentic Illustrator #606060 Drafting Canvas */}
      <div
        ref={stageRef}
        data-testid="bridge-sheet-canvas"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex-1 min-h-0 overflow-hidden bg-[#606060] select-none flex items-center justify-center ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <img
          src={svgUrl}
          alt={
            isArabic
              ? `معاينة الكراسة الكاملة (${glyphCount} محرفاً)`
              : `Full workbook sheet preview (${glyphCount} glyphs)`
          }
          draggable={false}
          className="max-w-none shadow-[0_12px_48px_rgba(0,0,0,0.45)] pointer-events-none"
          style={{
            width: `${sheetWidth}px`,
            height: `${sheetHeight}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        />
        <div className="pointer-events-none absolute bottom-3 end-3 px-2.5 py-1 rounded-none bg-surface-base/80 border border-white/[0.08] text-[10.5px] text-[#BEC8D6]">
          {isArabic
            ? 'اسحب للتحريك · عجلة الفأرة للتكبير'
            : 'Drag to pan · Scroll to zoom'}
        </div>
      </div>
    </div>
  );
};

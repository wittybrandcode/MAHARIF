import { useMemo, useState } from 'react';
import type { FontMetrics } from '../../domain/types';
import type { GlyphCompatibilityAuditEntry } from '../../domain/variable/masterCompatibilityAudit';
import { useUiLocale } from '../../i18n/uiLocale';
import { ResolvedPathsLayer } from '../preview/primitives';

interface MasterOnionSkinCanvasProps {
  entry: GlyphCompatibilityAuditEntry;
  metrics: FontMetrics;
}

const MASTER_PALETTE = [
  '#60A5FA', // blue (light)
  '#A8DC63', // lime (regular/default)
  '#F59E0B', // amber (bold)
  '#F87171', // coral (black)
  '#C084FC', // violet
  '#2DD4BF', // teal
  '#FB7185', // rose
  '#FACC15', // yellow
  '#38BDF8', // sky
  '#A3E635', // chartreuse
];

function formatLocationShort(loc: Record<string, number>): string {
  return Object.entries(loc)
    .map(([k, v]) => `${k} ${Math.round(v)}`)
    .join(' · ');
}

export function MasterOnionSkinCanvas({ entry, metrics }: MasterOnionSkinCanvasProps) {
  const { locale, tr } = useUiLocale();
  const [renderStyle, setRenderStyle] = useState<'stroke' | 'tint'>('stroke');
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());

  const toggleMaster = (masterId: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(masterId)) {
        next.delete(masterId);
      } else {
        // Keep at least one layer visible
        if (next.size < entry.layers.length - 1) {
          next.add(masterId);
        }
      }
      return next;
    });
  };

  const viewBox = useMemo(() => {
    const padX = Math.max(120, Math.round(metrics.unitsPerEm * 0.14));
    const padY = Math.max(90, Math.round(metrics.unitsPerEm * 0.1));
    const minX = Math.min(-padX, (entry.unionBounds?.minX ?? 0) - padX);
    const maxX = Math.max(entry.maxAdvanceWidth + padX, (entry.unionBounds?.maxX ?? 400) + padX);
    const fontMinY = Math.min(metrics.descender - padY, (entry.unionBounds?.minY ?? metrics.descender) - padY);
    const fontMaxY = Math.max(metrics.ascender + padY, (entry.unionBounds?.maxY ?? metrics.ascender) + padY);
    // SVG is rendered with Y-down coordinates via `y = -fontY`
    return {
      x: minX,
      y: -fontMaxY,
      w: Math.max(200, maxX - minX),
      h: Math.max(200, fontMaxY - fontMinY),
      fontMinY,
      fontMaxY,
    };
  }, [entry.maxAdvanceWidth, entry.unionBounds, metrics.ascender, metrics.descender, metrics.unitsPerEm]);

  const strokeWidth = Math.max(2.5, Math.round(viewBox.w * 0.0045));
  const defaultLayer = entry.layers.find((l) => l.isDefault) ?? entry.layers[0];

  return (
    <div
      data-testid="vf-onion-skin-canvas"
      className="rounded-none bg-surface-canvas border border-white/[0.08] overflow-hidden flex flex-col"
    >
      {/* Controls Bar */}
      <div className="px-3 py-2 bg-surface-well border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-arabic-specimen text-base text-ink-bright leading-none">
            {entry.baseChar}
          </span>
          <span dir="ltr" className="text-[11px] font-mono text-ink-primary truncate">
            {entry.productionName}
          </span>
          <span className="text-[10px] font-mono text-ink-subtle" dir="ltr">
            {entry.contourCount} {tr('contours', 'مسارات')}
          </span>
        </div>

        <div
          dir="ltr"
          className="inline-flex p-0.5 bg-surface-input border border-white/[0.07] rounded-none text-[10px] gap-0.5"
        >
          <button
            type="button"
            aria-pressed={renderStyle === 'stroke'}
            onClick={() => setRenderStyle('stroke')}
            className={`px-2 py-0.5 rounded-none cursor-pointer transition-colors ${
              renderStyle === 'stroke'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-subtle hover:text-ink-primary'
            }`}
          >
            {tr('Outline', 'حدود')}
          </button>
          <button
            type="button"
            aria-pressed={renderStyle === 'tint'}
            onClick={() => setRenderStyle('tint')}
            className={`px-2 py-0.5 rounded-none cursor-pointer transition-colors ${
              renderStyle === 'tint'
                ? 'bg-surface-elevated text-ink-bright'
                : 'text-ink-subtle hover:text-ink-primary'
            }`}
          >
            {tr('Tint', 'شفاف')}
          </button>
        </div>
      </div>

      {/* SVG Overlay Stage */}
      <div className="relative h-[220px] w-full flex items-center justify-center p-2">
        <svg
          direction="ltr"
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          className="w-full h-full select-none"
          role="img"
          aria-label={tr(
            `Onion skin master overlay for ${entry.productionName}`,
            `تراكب الماسترز لمحرف ${entry.productionName}`,
          )}
        >
          {/* Baseline, Ascender, Descender guides */}
          <line
            x1={viewBox.x}
            y1={-metrics.baseline}
            x2={viewBox.x + viewBox.w}
            y2={-metrics.baseline}
            stroke="#8CC63F"
            strokeOpacity={0.35}
            strokeWidth={strokeWidth * 0.7}
            strokeDasharray={`${strokeWidth * 4} ${strokeWidth * 3}`}
          />
          <line
            x1={viewBox.x}
            y1={-metrics.ascender}
            x2={viewBox.x + viewBox.w}
            y2={-metrics.ascender}
            stroke="#FFFFFF"
            strokeOpacity={0.14}
            strokeWidth={strokeWidth * 0.6}
          />
          <line
            x1={viewBox.x}
            y1={-metrics.descender}
            x2={viewBox.x + viewBox.w}
            y2={-metrics.descender}
            stroke="#FFFFFF"
            strokeOpacity={0.14}
            strokeWidth={strokeWidth * 0.6}
          />

          {/* Origin (x=0) & Default Advance Width guides */}
          <line
            x1={0}
            y1={viewBox.y}
            x2={0}
            y2={viewBox.y + viewBox.h}
            stroke="#60A5FA"
            strokeOpacity={0.28}
            strokeWidth={strokeWidth * 0.7}
          />
          {defaultLayer && (
            <line
              x1={defaultLayer.advanceWidth}
              y1={viewBox.y}
              x2={defaultLayer.advanceWidth}
              y2={viewBox.y + viewBox.h}
              stroke="#A8DC63"
              strokeOpacity={0.32}
              strokeWidth={strokeWidth * 0.7}
              strokeDasharray={`${strokeWidth * 3} ${strokeWidth * 3}`}
            />
          )}

          {/* Stacked Master Outlines (flipped Y to map font Y-up to SVG Y-down) */}
          <g transform="scale(1, -1)">
            {entry.layers.map((layer, idx) => {
              if (hiddenIds.has(layer.masterId)) return null;
              const color = MASTER_PALETTE[idx % MASTER_PALETTE.length];
              return (
                <ResolvedPathsLayer
                  key={layer.masterId}
                  paths={layer.pathData}
                  fillRule="nonzero"
                  fill={renderStyle === 'tint' ? color : 'none'}
                  fillOpacity={renderStyle === 'tint' ? (layer.isDefault ? 0.28 : 0.16) : 0}
                  stroke={color}
                  strokeOpacity={layer.isDefault ? 0.95 : 0.75}
                  strokeWidth={layer.isDefault ? strokeWidth * 1.25 : strokeWidth}
                  strokeLinejoin="round"
                />
              );
            })}
          </g>
        </svg>
      </div>

      {/* Master Visibility Chips & Seam Drift Summary */}
      <div className="px-3 py-2 bg-surface-base border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.layers.map((layer, idx) => {
            const color = MASTER_PALETTE[idx % MASTER_PALETTE.length];
            const visible = !hiddenIds.has(layer.masterId);
            return (
              <button
                key={layer.masterId}
                type="button"
                aria-pressed={visible}
                onClick={() => toggleMaster(layer.masterId)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none border text-[10px] cursor-pointer transition-colors ${
                  visible
                    ? 'bg-surface-panel border-white/[0.12] text-ink-primary'
                    : 'bg-transparent border-white/[0.05] text-[#6B7280] opacity-60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-none shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span>{locale === 'ar' ? layer.nameAr : layer.nameEn}</span>
                <span dir="ltr" className="font-mono text-[9.5px] text-ink-subtle">
                  {formatLocationShort(layer.location)}
                </span>
              </button>
            );
          })}
        </div>

        <span
          data-testid="vf-onion-seam-status"
          dir={entry.seamStable && locale === 'ar' ? 'rtl' : 'ltr'}
          className={`text-[10.5px] ${
            entry.seamStable && locale === 'ar' ? 'font-sans' : 'font-mono tabular-nums'
          } ${entry.seamStable ? 'text-accent-soft' : 'text-status-warn-soft'}`}
        >
          {entry.seamStable
            ? tr('Seams locked', 'الوصلات ثابتة')
            : locale === 'ar'
              ? `انزياح وصلة يسار ${entry.leftSeamDrift}u · يمين ${entry.rightSeamDrift}u`
              : `Seam drift L:${entry.leftSeamDrift}u R:${entry.rightSeamDrift}u`}
        </span>
      </div>
    </div>
  );
}

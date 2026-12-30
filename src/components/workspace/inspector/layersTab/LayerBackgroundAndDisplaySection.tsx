import {
  ArrowsLeftRight,
  CaretDown,
  CaretRight,
  Copy,
  Eye,
  EyeSlash,
  GridFour,
  Stack,
  Trash,
} from '@phosphor-icons/react';
import type { GlyphDefinition, TracingImageConfig } from '../../../../domain/types';
import { useUiLocale } from '../../../../i18n/uiLocale';
import { TracingImagePanel } from '../TracingImagePanel';

interface LayerBackgroundAndDisplaySectionProps {
  glyph: GlyphDefinition;
  openBackground: boolean;
  openHelpers: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showReferenceGhost: boolean;
  showContextPreview: boolean;
  showMarkCloud: boolean;
  onToggleOpenBackground: () => void;
  onToggleOpenHelpers: () => void;
  onCopyForegroundToBackground: () => void;
  onSwapForegroundAndBackground: () => void;
  onClearBackgroundLayer: () => void;
  onToggleBackgroundVisible: () => void;
  onSetBackgroundOpacity: (opacity: number) => void;
  onUploadTracingImage: (file: File) => Promise<void> | void;
  onUpdateTracingImage: (patch: Partial<TracingImageConfig>, immediate?: boolean) => void;
  onResetTracingImagePlacement: () => void;
  onClearTracingImage: () => void;
  onToggleGrid: () => void;
  onToggleDimensions: () => void;
  onToggleReferenceGhost: () => void;
  onToggleContextPreview: () => void;
  onToggleMarkCloud?: () => void;
}

export function LayerBackgroundAndDisplaySection({
  glyph,
  openBackground,
  openHelpers,
  showGrid,
  showDimensions,
  showReferenceGhost,
  showContextPreview,
  showMarkCloud,
  onToggleOpenBackground,
  onToggleOpenHelpers,
  onCopyForegroundToBackground,
  onSwapForegroundAndBackground,
  onClearBackgroundLayer,
  onToggleBackgroundVisible,
  onSetBackgroundOpacity,
  onUploadTracingImage,
  onUpdateTracingImage,
  onResetTracingImagePlacement,
  onClearTracingImage,
  onToggleGrid,
  onToggleDimensions,
  onToggleReferenceGhost,
  onToggleContextPreview,
  onToggleMarkCloud,
}: LayerBackgroundAndDisplaySectionProps) {
  const { tr } = useUiLocale();
  const bg = glyph.backgroundLayer;
  const hasBg = Boolean(bg && bg.pathData.length > 0);

  return (
    <>
      <section
        data-testid="layers-section-background"
        className="border border-line-default bg-surface-panel"
      >
        <div className="px-2 py-1.5 bg-surface-raised flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onToggleOpenBackground}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-primary cursor-pointer min-w-0"
          >
            {openBackground ? (
              <CaretDown weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-ink-muted shrink-0" />
            )}
            <Stack weight="fill" className="w-3.5 h-3.5 text-[#9AA2B0] shrink-0" />
            <span className="truncate">{tr('Background', 'الخلفية')}</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {hasBg ? (
              <button
                type="button"
                data-testid="layer-bg-toggle-visible"
                title={bg?.visible ? tr('Hide background', 'إخفاء الخلفية') : tr('Show background', 'إظهار الخلفية')}
                onClick={onToggleBackgroundVisible}
                className={`p-1 cursor-pointer ${
                  bg?.visible ? 'text-accent-primary' : 'text-ink-dim'
                }`}
              >
                {bg?.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeSlash className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <button
                type="button"
                data-testid="layer-bg-copy-fg"
                disabled={!glyph.asset}
                onClick={onCopyForegroundToBackground}
                className="px-1.5 py-0.5 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40"
              >
                {tr('Copy FG', 'نسخ للخلف')}
              </button>
            )}
          </div>
        </div>

        {openBackground && (
          <div className="p-2 space-y-2 border-t border-line-subtle">
            <TracingImagePanel
              tracingImage={bg?.tracingImage}
              onUploadTracingImage={onUploadTracingImage}
              onUpdateTracingImage={onUpdateTracingImage}
              onResetTracingImagePlacement={onResetTracingImagePlacement}
              onClearTracingImage={onClearTracingImage}
            />
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
                {tr('Vector Sketch', 'مسار الخلفية')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid={hasBg ? 'layer-bg-copy-fg' : undefined}
                  disabled={!glyph.asset}
                  onClick={onCopyForegroundToBackground}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>{tr('Copy', 'نسخ')}</span>
                </button>
                <button
                  type="button"
                  data-testid="layer-bg-swap"
                  disabled={!hasBg}
                  onClick={onSwapForegroundAndBackground}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1"
                >
                  <ArrowsLeftRight className="w-3 h-3" />
                  <span>{tr('Swap', 'تبديل')}</span>
                </button>
                <button
                  type="button"
                  data-testid="layer-bg-clear"
                  disabled={!hasBg}
                  onClick={onClearBackgroundLayer}
                  className="px-1.5 py-1 text-[10px] studio-btn rounded-none cursor-pointer disabled:opacity-40 hover:text-status-danger flex items-center justify-center gap-1"
                >
                  <Trash className="w-3 h-3" />
                  <span>{tr('Clear', 'مسح')}</span>
                </button>
              </div>
              {hasBg && bg && (
                <div className="flex items-center gap-2 text-[10px] text-ink-muted">
                  <span className="shrink-0">{tr('Opacity', 'الشفافية')}</span>
                  <input
                    type="range"
                    dir="ltr"
                    data-testid="layer-bg-opacity"
                    min={10}
                    max={85}
                    step={5}
                    value={Math.round(bg.opacity * 100)}
                    onChange={(e) => onSetBackgroundOpacity(Number(e.target.value) / 100)}
                    className="flex-1 accent-accent-primary cursor-pointer h-1.5"
                  />
                  <span dir="ltr" className="font-mono tabular-nums text-ink-primary shrink-0">
                    {Math.round(bg.opacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <section
        data-testid="layers-section-overlays"
        className="border border-line-default bg-surface-panel"
      >
        <button
          type="button"
          onClick={onToggleOpenHelpers}
          className="w-full px-2 py-1.5 bg-surface-raised flex items-center justify-between text-[11px] font-semibold text-ink-primary cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {openHelpers ? (
              <CaretDown weight="bold" className="w-3 h-3 text-ink-muted" />
            ) : (
              <CaretRight weight="bold" className="w-3 h-3 text-ink-muted" />
            )}
            <GridFour className="w-3.5 h-3.5 text-ink-muted" />
            <span>{tr('Canvas Display', 'عرض اللوحة')}</span>
          </span>
        </button>

        {openHelpers && (
          <div className="p-2 grid grid-cols-2 gap-1 border-t border-line-subtle">
            <button
              type="button"
              onClick={onToggleGrid}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showGrid ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Grid', 'الشبكة')}</span>
              {showGrid ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleDimensions}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showDimensions ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Dimensions', 'الأبعاد')}</span>
              {showDimensions ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleReferenceGhost}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showReferenceGhost ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Ghost', 'المرجع')}</span>
              {showReferenceGhost ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleContextPreview}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                showContextPreview ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <span>{tr('Context', 'السياق')}</span>
              {showContextPreview ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
            </button>
            {onToggleMarkCloud && (
              <button
                type="button"
                data-testid="layers-toggle-mark-cloud"
                onClick={onToggleMarkCloud}
                className={`col-span-2 px-2 py-1 text-[10px] rounded-none cursor-pointer flex items-center justify-between ${
                  showMarkCloud ? 'studio-btn-active' : 'studio-btn'
                }`}
              >
                <span>{tr('Mark Cloud', 'سحابة التشكيل')}</span>
                {showMarkCloud ? <Eye className="w-3 h-3" /> : <EyeSlash className="w-3 h-3" />}
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}

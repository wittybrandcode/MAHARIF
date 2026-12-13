import { useRef, useState } from 'react';
import {
  ArrowsOutCardinal,
  CircleHalf,
  Eye,
  EyeSlash,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import type { TracingImageConfig } from '../../../domain/types';
import { useUiLocale } from '../../../i18n/uiLocale';

interface TracingImagePanelProps {
  tracingImage?: TracingImageConfig;
  onUploadTracingImage: (file: File) => Promise<void> | void;
  onUpdateTracingImage: (patch: Partial<TracingImageConfig>, immediate?: boolean) => void;
  onResetTracingImagePlacement: () => void;
  onClearTracingImage: () => void;
}

export function TracingImagePanel({
  tracingImage,
  onUploadTracingImage,
  onUpdateTracingImage,
  onResetTracingImagePlacement,
  onClearTracingImage,
}: TracingImagePanelProps) {
  const { tr } = useUiLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      await onUploadTracingImage(file);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : tr('Could not load tracing image.', 'تعذّر تحميل صورة الشفّ.'),
      );
    }
  };

  return (
    <div
      data-testid="layer-tracing-image-panel"
      className="space-y-2 pb-2 border-b border-[#2E333D]"
    >
      <input
        ref={fileInputRef}
        type="file"
        data-testid="tracing-image-file-input"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#9BA2B0]">
          <ImageIcon weight="fill" className="w-3 h-3 text-[#38BDF8]" />
          <span>{tr('Tracing Image', 'صورة الشفّ')}</span>
        </span>
        {tracingImage ? (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="tracing-image-visible"
              aria-label={
                tracingImage.visible
                  ? tr('Hide tracing image', 'إخفاء صورة الشفّ')
                  : tr('Show tracing image', 'إظهار صورة الشفّ')
              }
              title={tracingImage.visible ? tr('Hide', 'إخفاء') : tr('Show', 'إظهار')}
              onClick={() => onUpdateTracingImage({ visible: !tracingImage.visible }, true)}
              className={`p-1 cursor-pointer ${
                tracingImage.visible ? 'text-[#8CC63F]' : 'text-[#6E7582]'
              }`}
            >
              {tracingImage.visible ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeSlash className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              data-testid="tracing-image-lock"
              aria-label={
                tracingImage.locked
                  ? tr('Unlock tracing image', 'فتح قفل صورة الشفّ')
                  : tr('Lock tracing image', 'قفل صورة الشفّ')
              }
              title={tracingImage.locked ? tr('Unlock', 'فتح القفل') : tr('Lock', 'قفل')}
              onClick={() => onUpdateTracingImage({ locked: !tracingImage.locked }, true)}
              className={`p-1 cursor-pointer ${
                tracingImage.locked ? 'text-[#FBBF24]' : 'text-[#6E7582] hover:text-[#DCE0E8]'
              }`}
            >
              {tracingImage.locked ? (
                <Lock weight="fill" className="w-3.5 h-3.5" />
              ) : (
                <LockOpen className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              data-testid="tracing-image-replace"
              aria-label={tr('Replace tracing image', 'استبدال صورة الشفّ')}
              title={tr('Replace image', 'استبدال الصورة')}
              onClick={() => fileInputRef.current?.click()}
              className="p-1 text-[#8E95A2] hover:text-[#DCE0E8] cursor-pointer"
            >
              <UploadSimple className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="tracing-image-clear"
              aria-label={tr('Remove tracing image', 'حذف صورة الشفّ')}
              title={tr('Remove image', 'حذف الصورة')}
              onClick={onClearTracingImage}
              className="p-1 text-[#8E95A2] hover:text-[#F87171] cursor-pointer"
            >
              <Trash className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="tracing-image-upload-btn"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-0.5 text-[10px] studio-btn-elevated rounded-none cursor-pointer inline-flex items-center gap-1"
          >
            <UploadSimple weight="bold" className="w-3 h-3 text-[#38BDF8]" />
            <span>{tr('Upload PNG/JPG', 'رفع صورة')}</span>
          </button>
        )}
      </div>

      {uploadError && (
        <div
          data-testid="tracing-image-error"
          className="px-2 py-1 text-[10px] text-[#FECACA] bg-[#2C181C] border border-[#7F2D36]"
        >
          {uploadError}
        </div>
      )}

      {!tracingImage ? (
        <p className="text-[10px] text-[#7C8391] leading-relaxed">
          {tr(
            'Upload or drop a sketch (PNG/JPG/WebP) to trace behind this glyph. Never exported.',
            'ارفع أو أسقط صورة سكتش (PNG/JPG/WebP) للشفّ خلف الحرف. لا تُصدّر مع الخط.',
          )}
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#8E95A2] bg-[#16181D] border border-[#2E333D] px-1.5 py-1">
            <span dir="ltr" className="font-mono truncate text-[#DCE0E8]">
              {tracingImage.filename}
            </span>
            <span dir="ltr" className="font-mono tabular-nums shrink-0 text-[#7C8391]">
              {tracingImage.naturalWidth}×{tracingImage.naturalHeight}
            </span>
          </div>

          {/* Opacity */}
          <label className="flex items-center gap-2 text-[10px] text-[#8E95A2]">
            <span className="w-12 shrink-0">{tr('Opacity', 'الشفافية')}</span>
            <input
              type="range"
              data-testid="tracing-image-opacity"
              aria-label={tr('Tracing image opacity', 'شفافية صورة الشفّ')}
              min={5}
              max={100}
              step={5}
              value={Math.round(tracingImage.opacity * 100)}
              onChange={(e) =>
                onUpdateTracingImage({ opacity: Number(e.target.value) / 100 }, false)
              }
              className="flex-1 accent-[#38BDF8] cursor-pointer h-1.5"
            />
            <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] w-8 text-end shrink-0">
              {Math.round(tracingImage.opacity * 100)}%
            </span>
          </label>

          {/* Scale */}
          <label className="flex items-center gap-2 text-[10px] text-[#8E95A2]">
            <span className="w-12 shrink-0">{tr('Scale', 'التحجيم')}</span>
            <input
              type="range"
              data-testid="tracing-image-scale"
              aria-label={tr('Tracing image scale', 'حجم صورة الشفّ')}
              min={15}
              max={300}
              step={5}
              value={Math.round(tracingImage.scale * 100)}
              onChange={(e) =>
                onUpdateTracingImage({ scale: Number(e.target.value) / 100 }, false)
              }
              className="flex-1 accent-[#38BDF8] cursor-pointer h-1.5"
            />
            <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] w-8 text-end shrink-0">
              {Math.round(tracingImage.scale * 100)}%
            </span>
          </label>

          {/* Position X / Y + Center Reset */}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-1 items-center">
            <label className="flex items-center gap-1 bg-[#14171C] border border-[#3A3E47] px-1.5 py-0.5 text-[10px]">
              <span className="font-mono text-[#7C8391]">X</span>
              <input
                type="number"
                data-testid="tracing-image-x"
                aria-label={tr('Tracing image X position', 'موضع X لصورة الشفّ')}
                step={5}
                value={Math.round(tracingImage.x)}
                disabled={tracingImage.locked}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) onUpdateTracingImage({ x: val }, true);
                }}
                className="w-full bg-transparent text-[#DCE0E8] font-mono tabular-nums outline-none disabled:opacity-50"
              />
            </label>
            <label className="flex items-center gap-1 bg-[#14171C] border border-[#3A3E47] px-1.5 py-0.5 text-[10px]">
              <span className="font-mono text-[#7C8391]">Y</span>
              <input
                type="number"
                data-testid="tracing-image-y"
                aria-label={tr('Tracing image Y position', 'موضع Y لصورة الشفّ')}
                step={5}
                value={Math.round(tracingImage.y)}
                disabled={tracingImage.locked}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) onUpdateTracingImage({ y: val }, true);
                }}
                className="w-full bg-transparent text-[#DCE0E8] font-mono tabular-nums outline-none disabled:opacity-50"
              />
            </label>
            <button
              type="button"
              data-testid="tracing-image-center"
              disabled={tracingImage.locked}
              title={tr('Reset & Center image', 'توسيط وإعادة ضبط الصورة')}
              aria-label={tr('Reset and center tracing image', 'توسيط وإعادة ضبط صورة الشفّ')}
              onClick={onResetTracingImagePlacement}
              className="p-1 studio-btn rounded-none cursor-pointer disabled:opacity-40"
            >
              <ArrowsOutCardinal className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Dark-mode Invert & Contrast */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="tracing-image-invert"
              aria-pressed={tracingImage.invert}
              onClick={() => onUpdateTracingImage({ invert: !tracingImage.invert }, true)}
              className={`px-2 py-1 text-[10px] rounded-none cursor-pointer inline-flex items-center gap-1 shrink-0 ${
                tracingImage.invert ? 'studio-btn-active' : 'studio-btn'
              }`}
            >
              <CircleHalf weight="fill" className="w-3 h-3" />
              <span>{tr('Invert', 'عكس')}</span>
            </button>
            <label className="flex items-center gap-1.5 flex-1 min-w-0 text-[10px] text-[#8E95A2]">
              <span className="shrink-0">{tr('Contrast', 'تباين')}</span>
              <input
                type="range"
                data-testid="tracing-image-contrast"
                aria-label={tr('Tracing image contrast', 'تباين صورة الشفّ')}
                min={50}
                max={250}
                step={10}
                value={Math.round(tracingImage.contrast * 100)}
                onChange={(e) =>
                  onUpdateTracingImage({ contrast: Number(e.target.value) / 100 }, false)
                }
                className="flex-1 min-w-0 accent-[#38BDF8] cursor-pointer h-1.5"
              />
              <span dir="ltr" className="font-mono tabular-nums text-[#DCE0E8] w-8 text-end shrink-0">
                {Math.round(tracingImage.contrast * 100)}%
              </span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
